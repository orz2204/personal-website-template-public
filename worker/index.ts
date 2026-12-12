import { drizzle } from 'drizzle-orm/d1'
import { and, eq, gt } from 'drizzle-orm'
import { adminSessions, achievements, blogPosts, pinAttempts, todoLists, todoTasks } from './schema'
import { XMLParser } from 'fast-xml-parser'

type Env = {
  DB: D1Database
  ASSETS: Fetcher
  ADMIN_PIN_HASH: string
  PIN_SALT: string
  SESSION_TTL_SECONDS?: string
}

const encoder = new TextEncoder()
const maxD1FileBytes = 1_900_000

const json = (value: unknown, status = 200, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  })

const bytesToHex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('')

const secureHex = (length = 32) => {
  const bytes = crypto.getRandomValues(new Uint8Array(length))
  return bytesToHex(bytes.buffer)
}

const timingSafeEqual = (a: string, b: string) => {
  if (a.length !== b.length) return false
  let mismatch = 0
  for (let i = 0; i < a.length; i += 1) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return mismatch === 0
}

async function pinHash(pin: string, salt: string): Promise<string> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(salt),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign('HMAC', keyMaterial, encoder.encode(pin))
  return bytesToHex(signature)
}

function cookies(request: Request) {
  const source = request.headers.get('cookie') ?? ''
  return Object.fromEntries(source.split(';').map((part) => {
    const separator = part.indexOf('=')
    if (separator < 0) return ['', '']
    return [part.slice(0, separator).trim(), part.slice(separator + 1).trim()]
  }).filter(([key]) => key))
}

async function getAdmin(request: Request, env: Env) {
  const sessionId = cookies(request).ros_session
  if (!sessionId) return null
  const db = drizzle(env.DB)
  const now = Math.floor(Date.now() / 1000)
  const rows = await db.select().from(adminSessions).where(and(eq(adminSessions.id, sessionId), gt(adminSessions.expiresAt, now))).limit(1)
  return rows[0] ?? null
}

function requireSameOrigin(request: Request) {
  const origin = request.headers.get('origin')
  if (!origin) return true
  const requestUrl = new URL(request.url)
  return origin === requestUrl.origin
}

function requireCsrf(request: Request) {
  const parsed = cookies(request)
  const header = request.headers.get('x-csrf-token')
  return Boolean(parsed.ros_csrf && header && timingSafeEqual(parsed.ros_csrf, header))
}

function validateString(value: unknown, name: string, maxLength = 500) {
  if (typeof value !== 'string' || value.trim().length === 0) throw new Error(`${name} is required`)
  if (value.length > maxLength) throw new Error(`${name} is too long`)
  return value.trim()
}

function validateFeedUrl(value: unknown) {
  if (typeof value !== 'string') throw new Error('Feed URL is required')
  let url: URL
  try { url = new URL(value) } catch { throw new Error('Invalid feed URL') }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Only HTTP and HTTPS feeds are supported')
  const host = url.hostname.toLowerCase()
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.includes(':')) {
    throw new Error('Private and local network feeds are not allowed')
  }
  if (/^(10\.|127\.|169\.254\.|172\.(1[6-9]|2\d|3[0-1])\.|192\.168\.|0\.|::1|fc|fd)/i.test(host)) {
    throw new Error('Private and local network feeds are not allowed')
  }
  return url
}

function stripImportedHtml(value: unknown) {
  if (typeof value !== 'string') return ''
  return value
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(["']).*?\1/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object\b[^>]*>[\s\S]*?<\/object>/gi, '')
}

function xmlText(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number') return String(value)
  if (value && typeof value === 'object') {
    const object = value as Record<string, unknown>
    if ('#text' in object) return xmlText(object['#text'])
  }
  return ''
}

function xmlArray(value: unknown): unknown[] {
  if (value === undefined || value === null) return []
  return Array.isArray(value) ? value : [value]
}

function atomLink(value: unknown): string {
  for (const link of xmlArray(value)) {
    if (typeof link === 'string') return link
    if (link && typeof link === 'object') {
      const object = link as Record<string, unknown>
      const href = xmlText(object['@_href'])
      if (href) return href
    }
  }
  return ''
}

function extractFeedMedia(item: Record<string, unknown>) {
  const candidates: Array<{ value: unknown; fallbackKind?: 'image' | 'video' | 'audio' }> = []
  for (const value of xmlArray(item.enclosure)) candidates.push({ value })
  for (const key of ['media:content','media:thumbnail','thumbnail','content']) {
    for (const value of xmlArray(item[key])) candidates.push({ value, fallbackKind: key.includes('thumbnail') || key === 'thumbnail' ? 'image' : undefined })
  }
  for (const group of xmlArray(item['media:group'])) {
    if (!group || typeof group !== 'object') continue
    const object = group as Record<string, unknown>
    for (const key of ['media:content','media:thumbnail','content','thumbnail']) {
      for (const value of xmlArray(object[key])) candidates.push({ value, fallbackKind: key.includes('thumbnail') || key === 'thumbnail' ? 'image' : undefined })
    }
  }
  for (const link of xmlArray(item.link)) {
    if (!link || typeof link !== 'object') continue
    const object = link as Record<string, unknown>
    if (xmlText(object['@_rel']) === 'enclosure') candidates.push({ value: object })
  }

  const media: Array<{ kind: 'image' | 'video' | 'audio'; url: string; title?: string; mimeType?: string }> = []
  const seen = new Set<string>()
  for (const candidate of candidates) {
    if (!candidate.value || typeof candidate.value !== 'object') continue
    const value = candidate.value as Record<string, unknown>
    const rawUrl = xmlText(value['@_url'] ?? value['@_href'] ?? value.url ?? value.href)
    if (!rawUrl) continue
    let url: string
    try { url = validateFeedUrl(rawUrl).toString() } catch { continue }
    const mimeType = xmlText(value['@_type'] ?? value.type ?? value['@_medium']).toLowerCase()
    const medium = xmlText(value['@_medium'] ?? value.medium).toLowerCase()
    const extension = new URL(url).pathname.split('.').pop()?.toLowerCase() ?? ''
    const kind = candidate.fallbackKind
      ?? (mimeType.startsWith('image/') || medium === 'image' || ['png','jpg','jpeg','gif','webp','avif','svg'].includes(extension) ? 'image' : undefined)
      ?? (mimeType.startsWith('video/') || medium === 'video' || ['mp4','webm','mov','m4v','ogv'].includes(extension) ? 'video' : undefined)
      ?? (mimeType.startsWith('audio/') || medium === 'audio' || ['mp3','m4a','ogg','opus','wav','flac'].includes(extension) ? 'audio' : undefined)
    if (!kind || seen.has(url)) continue
    seen.add(url)
    media.push({
      kind,
      url,
      title: (xmlText(value['@_title'] ?? value.title).trim() || undefined),
      mimeType: mimeType.includes('/') ? mimeType : undefined,
    })
    if (media.length >= 20) break
  }
  return media
}

type ParsedFeed = {
  feedType: 'RSS 2.0' | 'RSS 1.0/RDF' | 'Atom 1.0'
  title: string
  siteUrl: string
  description: string
  entries: Record<string, unknown>[]
}

const defaultRssCategories = [
  ['security','Security & Vulnerabilities','Security advisories, CVEs, and vulnerability research.',1],
  ['cpu','CPU & Computer Architecture','Processor design, microarchitecture, and architecture research.',2],
  ['riscv','RISC-V & Open Hardware','RISC-V, open hardware, FPGA, RTL, and EDA.',3],
  ['os','Operating Systems','Kernels, filesystems, memory, virtualization, and operating-systems research.',4],
  ['network','Computer Networks','Protocols, routing, transport, distributed networking, and network architecture.',5],
  ['algorithms','Algorithms & Data Structures','Algorithm design, data structures, complexity, and formal analysis.',6],
  ['languages','Programming Languages','Language design, compilers, type systems, and programming language research.',7],
  ['ce','Computer Engineering','Digital logic, embedded systems, FPGA, VLSI, and hardware verification.',8],
  ['papers','Scientific Papers','Peer-reviewed and preprint research across computing and engineering.',9],
] as const

const defaultRssSources = [
  ['seed-rss-riscv','RISC-V International','https://riscv.org/feed/','https://riscv.org/','riscv'],
  ['seed-rss-linux-kernel','Linux Kernel Releases','https://www.kernel.org/feeds/kdist.xml','https://www.kernel.org/','os'],
  ['seed-rss-arxiv-cs','arXiv: Computer Science','https://rss.arxiv.org/rss/cs','https://arxiv.org/','papers'],
  ['seed-rss-arxiv-csar','arXiv: Hardware Architecture','https://rss.arxiv.org/rss/cs.AR','https://arxiv.org/','cpu'],
  ['seed-rss-arxiv-csos','arXiv: Operating Systems','https://rss.arxiv.org/rss/cs.OS','https://arxiv.org/','os'],
  ['seed-rss-arxiv-csni','arXiv: Computer Networks','https://rss.arxiv.org/rss/cs.NI','https://arxiv.org/','network'],
  ['seed-rss-arxiv-csds','arXiv: Algorithms & Data Structures','https://rss.arxiv.org/rss/cs.DS','https://arxiv.org/','algorithms'],
  ['seed-rss-arxiv-cspl','arXiv: Programming Languages','https://rss.arxiv.org/rss/cs.PL','https://arxiv.org/','languages'],
  ['seed-rss-arxiv-csse','arXiv: Software Engineering','https://rss.arxiv.org/rss/cs.SE','https://arxiv.org/','papers'],
  ['seed-rss-arxiv-csdc','arXiv: Distributed Systems','https://rss.arxiv.org/rss/cs.DC','https://arxiv.org/','network'],
  ['seed-rss-arxiv-cscr','arXiv: Cryptography & Security','https://rss.arxiv.org/rss/cs.CR','https://arxiv.org/','security'],
  ['seed-rss-arxiv-csce','arXiv: Computational Engineering','https://rss.arxiv.org/rss/cs.CE','https://arxiv.org/','ce'],
] as const

const failedDefaultRssSources = [
  { title: 'CISA All Advisories', feedUrl: 'https://www.cisa.gov/cybersecurity-advisories/all.xml', reason: 'HTTP 403 during feed validation; not activated.' },
  { title: 'CISA Alerts', feedUrl: 'https://www.cisa.gov/cybersecurity-advisories/alerts.xml', reason: 'HTTP 403 during feed validation; not activated.' },
  { title: 'CISA Security Advisories', feedUrl: 'https://www.cisa.gov/cybersecurity-advisories/cybersecurity-advisories.xml', reason: 'HTTP 403 during feed validation; not activated.' },
  { title: 'CISA Vulnerability Bulletins', feedUrl: 'https://www.cisa.gov/cybersecurity-advisories/bulletins.xml', reason: 'HTTP 403 during feed validation; not activated.' },
  { title: 'CVE Alert', feedUrl: 'https://cvealert.net/index.xml', reason: 'Valid RSS 2.0, but its 70 MB response exceeds the safe 5 MB import limit; not activated.' },
] as const

async function ensureRssMediaSchema(env: Env) {
  await env.DB.exec("CREATE TABLE IF NOT EXISTS feed_article_media (article_id TEXT PRIMARY KEY,media_json TEXT NOT NULL DEFAULT '[]',updated_at INTEGER NOT NULL)")
}

async function ensureFileContentSchema(env: Env) {
  await env.DB.exec('CREATE TABLE IF NOT EXISTS file_contents (file_id TEXT PRIMARY KEY REFERENCES files(id) ON DELETE CASCADE,content BLOB NOT NULL)')
}

async function fetchParsedFeed(feedUrl: URL): Promise<ParsedFeed> {
  const response = await fetch(feedUrl.toString(), {
    redirect: 'follow',
    headers: {
      accept: 'application/rss+xml, application/atom+xml, application/rdf+xml, application/xml, text/xml',
      'user-agent': 'Researcher-OS-RSS/1.0',
    },
    signal: AbortSignal.timeout(12_000),
  })
  if (response.url) validateFeedUrl(response.url)
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const contentType = response.headers.get('content-type') ?? ''
  if (!/(xml|rss|atom|text\/plain)/i.test(contentType)) throw new Error('Response is not an RSS, RDF, or Atom document')
  const contentLength = Number(response.headers.get('content-length') ?? 0)
  if (contentLength > 5_000_000) throw new Error('Feed exceeds the 5 MB response limit')
  const text = await response.text()
  if (new TextEncoder().encode(text).byteLength > 5_000_000) throw new Error('Feed exceeds the 5 MB response limit')
  const document = new XMLParser({
    ignoreAttributes: false,
    removeNSPrefix: true,
    processEntities: false,
    allowBooleanAttributes: true,
  }).parse(text) as Record<string, unknown>
  const atom = document.feed as Record<string, unknown> | undefined
  const rdf = document.RDF as Record<string, unknown> | undefined
  const rss = document.rss as Record<string, unknown> | undefined
  const channel = (rss?.channel ?? rdf?.channel) as Record<string, unknown> | undefined
  let feedType: ParsedFeed['feedType']
  let entries: unknown[]
  if (atom) {
    feedType = 'Atom 1.0'
    entries = xmlArray(atom.entry)
  } else if (rdf) {
    feedType = 'RSS 1.0/RDF'
    entries = xmlArray(rdf.item)
  } else if (rss && channel) {
    feedType = 'RSS 2.0'
    entries = xmlArray(channel.item)
  } else {
    throw new Error('Unsupported feed format; expected RSS 2.0, RSS 1.0/RDF, or Atom')
  }
  const title = xmlText(atom?.title ?? channel?.title).trim()
  if (!title) throw new Error('Feed document is missing its title')
  return {
    feedType,
    title,
    siteUrl: xmlText(channel?.link) || atomLink(atom?.link),
    description: xmlText(channel?.description ?? atom?.subtitle),
    entries: entries.filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object')),
  }
}

async function ensureWorkspaceSchema(env: Env, now: number) {
  await env.DB.exec(`CREATE TABLE IF NOT EXISTS workspace_sections (id TEXT PRIMARY KEY,feature TEXT NOT NULL,name TEXT NOT NULL,position INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL,UNIQUE(feature,id));CREATE TABLE IF NOT EXISTS todo_lists (id TEXT PRIMARY KEY,name TEXT NOT NULL,position INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL);CREATE TABLE IF NOT EXISTS todo_tasks (id TEXT PRIMARY KEY,list_id TEXT NOT NULL,parent_id TEXT,title TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',priority TEXT NOT NULL DEFAULT 'normal',due_at INTEGER,status TEXT NOT NULL DEFAULT 'pending',position INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL);CREATE TABLE IF NOT EXISTS shopping_items (id TEXT PRIMARY KEY,name TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',price INTEGER,currency TEXT NOT NULL DEFAULT 'USD',url TEXT,category TEXT NOT NULL DEFAULT '',priority TEXT NOT NULL DEFAULT 'normal',planned_at INTEGER,notes TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'wishlist',created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL);CREATE TABLE IF NOT EXISTS goals (id TEXT PRIMARY KEY,parent_id TEXT,title TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',category TEXT NOT NULL DEFAULT '',target_at INTEGER,progress INTEGER NOT NULL DEFAULT 0,status TEXT NOT NULL DEFAULT 'active',position INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL);CREATE TABLE IF NOT EXISTS notebooks (id TEXT PRIMARY KEY,name TEXT NOT NULL,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL);CREATE TABLE IF NOT EXISTS notebook_folders (id TEXT PRIMARY KEY,notebook_id TEXT NOT NULL,parent_id TEXT,name TEXT NOT NULL,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL);CREATE TABLE IF NOT EXISTS notebook_notes (id TEXT PRIMARY KEY,notebook_id TEXT NOT NULL,folder_id TEXT,title TEXT NOT NULL,markdown TEXT NOT NULL DEFAULT '',tags TEXT NOT NULL DEFAULT '[]',pinned INTEGER NOT NULL DEFAULT 0,archived INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL);`)

  const shoppingColumns = await env.DB.prepare('PRAGMA table_info(shopping_items)').all<{ name: string }>()
  if (!shoppingColumns.results.some((column) => column.name === 'section_id')) {
    await env.DB.exec('ALTER TABLE shopping_items ADD COLUMN section_id TEXT')
  }
  const goalColumns = await env.DB.prepare('PRAGMA table_info(goals)').all<{ name: string }>()
  if (!goalColumns.results.some((column) => column.name === 'section_id')) {
    await env.DB.exec('ALTER TABLE goals ADD COLUMN section_id TEXT')
  }

  await env.DB.exec("INSERT OR IGNORE INTO workspace_sections (id,feature,name,position,created_at,updated_at) SELECT id,'todo',name,position,created_at,updated_at FROM todo_lists;INSERT OR IGNORE INTO workspace_sections (id,feature,name,position,created_at,updated_at) SELECT id,'notebook',name,0,created_at,updated_at FROM notebooks;")
  await env.DB.prepare("INSERT OR IGNORE INTO workspace_sections (id,feature,name,position,created_at,updated_at) VALUES ('shopping-default','shopping','General',0,?,?)").bind(now,now).run()
  await env.DB.prepare("INSERT OR IGNORE INTO workspace_sections (id,feature,name,position,created_at,updated_at) VALUES ('goals-default','goals','General',0,?,?)").bind(now,now).run()
  await env.DB.prepare("INSERT OR IGNORE INTO notebooks (id,name,created_at,updated_at) VALUES ('notebook-default','Notebook',?,?)").bind(now,now).run()
  await env.DB.prepare("INSERT OR IGNORE INTO workspace_sections (id,feature,name,position,created_at,updated_at) VALUES ('notebook-default','notebook','Notebook',0,?,?)").bind(now,now).run()
  await env.DB.exec("UPDATE shopping_items SET section_id='shopping-default' WHERE section_id IS NULL; UPDATE goals SET section_id='goals-default' WHERE section_id IS NULL; UPDATE notebook_notes SET notebook_id='notebook-default' WHERE notebook_id='default';")
}

async function ensureWorkspaceBooksSchema(env: Env) {
  await env.DB.exec("CREATE TABLE IF NOT EXISTS workspace_books (id TEXT PRIMARY KEY,feature_type TEXT NOT NULL CHECK (feature_type IN ('todo','tobuy','tomit')),title TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',icon TEXT,content_markdown TEXT NOT NULL DEFAULT '',is_pinned INTEGER NOT NULL DEFAULT 0,is_archived INTEGER NOT NULL DEFAULT 0,position INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL)")
}

function secureHeaders(headers: HeadersInit = {}) {
  const result = new Headers(headers)
  result.set('x-content-type-options', 'nosniff')
  result.set('x-frame-options', 'DENY')
  result.set('referrer-policy', 'strict-origin-when-cross-origin')
  result.set('permissions-policy', 'camera=(), microphone=(), geolocation=()')
  result.set('content-security-policy', "default-src 'self'; img-src 'self' https: data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'")
  return result
}

function parseCompletionDate(value: unknown): number | null {
  if (value === null || value === '') return null
  if (typeof value !== 'string') throw new Error('Invalid completion date')
  const parsed = Date.parse(`${value}T00:00:00Z`)
  if (!Number.isFinite(parsed)) throw new Error('Invalid completion date')
  return Math.floor(parsed / 1000)
}

function validateExternalUrl(value: unknown): string | null {
  if (value === null || value === '') return null
  if (typeof value !== 'string') throw new Error('Invalid external link')
  const url = new URL(value)
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('External links must use HTTP or HTTPS')
  return url.toString().slice(0,2000)
}

async function ensureBlogEditorSchema(env: Env) {
  await env.DB.exec(`CREATE TABLE IF NOT EXISTS blog_posts (id TEXT PRIMARY KEY,title TEXT NOT NULL,slug TEXT NOT NULL UNIQUE,excerpt TEXT NOT NULL DEFAULT '',markdown TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'draft',visibility TEXT NOT NULL DEFAULT 'private',featured INTEGER NOT NULL DEFAULT 0,cover_image TEXT,published_at INTEGER,updated_at INTEGER NOT NULL,created_at INTEGER NOT NULL);`)
  const columns = await env.DB.prepare('PRAGMA table_info(blog_posts)').all<{ name: string }>()
  if (!columns.results.some((column) => column.name === 'categories')) await env.DB.exec("ALTER TABLE blog_posts ADD COLUMN categories TEXT NOT NULL DEFAULT '[]'")
  if (!columns.results.some((column) => column.name === 'tags')) await env.DB.exec("ALTER TABLE blog_posts ADD COLUMN tags TEXT NOT NULL DEFAULT '[]'")
}

async function handleApi(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url)
  const method = request.method
  const db = drizzle(env.DB)
  const now = Math.floor(Date.now() / 1000)

  if (url.pathname === '/api/me') {
    const admin = await getAdmin(request, env)
    return json({ role: admin ? 'admin' : 'guest' })
  }

  const booksMatch = url.pathname.match(/^\/api\/workspaces\/(todo|tobuy|tomit)\/books(?:\/([^/]+))?$/)
  if (booksMatch) {
    if (!await getAdmin(request, env)) return json({ error: 'Unauthorized' }, 401)
    await ensureWorkspaceBooksSchema(env)
    const feature = booksMatch[1]
    const bookId = booksMatch[2]
    if (method === 'GET' && !bookId) {
      const rows = await env.DB.prepare('SELECT * FROM workspace_books WHERE feature_type=? ORDER BY is_archived, is_pinned DESC, position, title COLLATE NOCASE').bind(feature).all()
      return json({ books: rows.results })
    }
    if (method === 'POST' && !bookId) {
      if (!requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
      let body: Record<string, unknown>
      try { body = await request.json() as Record<string, unknown> } catch { return json({ error: 'Invalid JSON' }, 400) }
      try {
        const title = validateString(body.title, 'Book name', 160)
        const description = typeof body.description === 'string' ? body.description.slice(0, 3000) : ''
        const icon = typeof body.icon === 'string' && body.icon.trim() ? body.icon.trim().slice(0, 32) : null
        const contentMarkdown = typeof body.contentMarkdown === 'string' ? body.contentMarkdown.slice(0, 500_000) : `# ${title}\n\n`
        const positionRow = await env.DB.prepare('SELECT COALESCE(MAX(position),0)+1 AS position FROM workspace_books WHERE feature_type=?').bind(feature).first<{ position: number }>()
        const id = crypto.randomUUID()
        const position = positionRow?.position ?? 1
        await env.DB.prepare('INSERT INTO workspace_books (id,feature_type,title,description,icon,content_markdown,is_pinned,is_archived,position,created_at,updated_at) VALUES (?,?,?,?,?,?,0,0,?,?,?)')
          .bind(id,feature,title,description,icon,contentMarkdown,position,now,now).run()
        return json({ id,featureType:feature,title,description,icon,contentMarkdown,isPinned:false,isArchived:false,position,createdAt:now,updatedAt:now },201)
      } catch (error) {
        return json({ error: error instanceof Error ? error.message : 'Invalid input' },400)
      }
    }
    if (method === 'GET' && bookId) {
      const book = await env.DB.prepare('SELECT * FROM workspace_books WHERE id=? AND feature_type=?').bind(bookId,feature).first()
      return book ? json({ book }) : json({ error:'Book not found' },404)
    }
    if (method === 'PUT' && bookId) {
      if (!requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' },403)
      let body: Record<string, unknown>
      try { body = await request.json() as Record<string, unknown> } catch { return json({ error: 'Invalid JSON' },400) }
      try {
        const title = typeof body.title === 'string' ? validateString(body.title,'Book name',160) : null
        const descriptionPresent = Object.hasOwn(body,'description')
        const description = typeof body.description === 'string' ? body.description.slice(0,3000) : ''
        const iconPresent = Object.hasOwn(body,'icon')
        const icon = typeof body.icon === 'string' && body.icon.trim() ? body.icon.trim().slice(0,32) : null
        const contentPresent = typeof body.contentMarkdown === 'string'
        const contentMarkdown = contentPresent ? String(body.contentMarkdown).slice(0,500_000) : ''
        const pinned = typeof body.isPinned === 'boolean' ? Number(body.isPinned) : null
        const archived = typeof body.isArchived === 'boolean' ? Number(body.isArchived) : null
        const result = await env.DB.prepare('UPDATE workspace_books SET title=COALESCE(?,title),description=CASE WHEN ?=1 THEN ? ELSE description END,icon=CASE WHEN ?=1 THEN ? ELSE icon END,content_markdown=CASE WHEN ?=1 THEN ? ELSE content_markdown END,is_pinned=COALESCE(?,is_pinned),is_archived=COALESCE(?,is_archived),updated_at=? WHERE id=? AND feature_type=?')
          .bind(title,Number(descriptionPresent),description,Number(iconPresent),icon,Number(contentPresent),contentMarkdown,pinned,archived,now,bookId,feature).run()
        if (!result.meta.changes) return json({ error:'Book not found' },404)
        return json({ updated:true })
      } catch (error) {
        return json({ error:error instanceof Error ? error.message : 'Invalid input' },400)
      }
    }
    if (method === 'DELETE' && bookId) {
      if (!requireSameOrigin(request) || !requireCsrf(request)) return json({ error:'Forbidden' },403)
      const result = await env.DB.prepare('DELETE FROM workspace_books WHERE id=? AND feature_type=?').bind(bookId,feature).run()
      return result.meta.changes ? json({ deleted:true }) : json({ error:'Book not found' },404)
    }
    return json({ error:'Method not allowed' },405)
  }

  const sectionMatch = url.pathname.match(/^\/api\/workspaces\/(todo|shopping|goals|notebook)\/sections(?:\/([^/]+))?$/)
  if (sectionMatch) {
    if (!await getAdmin(request, env)) return json({ error: 'Unauthorized' }, 401)
    await ensureWorkspaceSchema(env, now)
    const feature = sectionMatch[1]
    const sectionId = sectionMatch[2]

    if (method === 'GET' && !sectionId) {
      const rows = await env.DB.prepare('SELECT * FROM workspace_sections WHERE feature=? ORDER BY position,name COLLATE NOCASE').bind(feature).all()
      return json({ sections: rows.results })
    }

    if (method === 'POST' && !sectionId) {
      if (!requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
      let body: { name?: unknown }
      try { body = await request.json() as { name?: unknown } } catch { return json({ error: 'Invalid JSON' }, 400) }
      try {
        const name = validateString(body.name, 'Name', 120)
        const id = crypto.randomUUID()
        const positionRow = await env.DB.prepare('SELECT COALESCE(MAX(position),0)+1 AS position FROM workspace_sections WHERE feature=?').bind(feature).first<{ position: number }>()
        const position = positionRow?.position ?? 1
        await env.DB.prepare('INSERT INTO workspace_sections (id,feature,name,position,created_at,updated_at) VALUES (?,?,?,?,?,?)')
          .bind(id,feature,name,position,now,now).run()
        if (feature === 'todo') await env.DB.prepare('INSERT INTO todo_lists (id,name,position,created_at,updated_at) VALUES (?,?,?,?,?)').bind(id,name,position,now,now).run()
        if (feature === 'notebook') await env.DB.prepare('INSERT INTO notebooks (id,name,created_at,updated_at) VALUES (?,?,?,?)').bind(id,name,now,now).run()
        return json({ id,name,feature,position },201)
      } catch (error) {
        return json({ error: error instanceof Error ? error.message : 'Invalid input' },400)
      }
    }

    if (method === 'PUT' && sectionId) {
      if (!requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
      let body: { name?: unknown }
      try { body = await request.json() as { name?: unknown } } catch { return json({ error: 'Invalid JSON' }, 400) }
      try {
        const name = validateString(body.name, 'Name', 120)
        const result = await env.DB.prepare('UPDATE workspace_sections SET name=?,updated_at=? WHERE id=? AND feature=?').bind(name,now,sectionId,feature).run()
        if (!result.meta.changes) return json({ error: 'Section not found' },404)
        if (feature === 'todo') await env.DB.prepare('UPDATE todo_lists SET name=?,updated_at=? WHERE id=?').bind(name,now,sectionId).run()
        if (feature === 'notebook') await env.DB.prepare('UPDATE notebooks SET name=?,updated_at=? WHERE id=?').bind(name,now,sectionId).run()
        return json({ updated:true })
      } catch (error) {
        return json({ error: error instanceof Error ? error.message : 'Invalid input' },400)
      }
    }

    if (method === 'DELETE' && sectionId) {
      if (!requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' },403)
      const exists = await env.DB.prepare('SELECT id FROM workspace_sections WHERE id=? AND feature=?').bind(sectionId,feature).first()
      if (!exists) return json({ error:'Section not found' },404)
      if (feature === 'todo') {
        await env.DB.prepare('DELETE FROM todo_tasks WHERE list_id=?').bind(sectionId).run()
        await env.DB.prepare('DELETE FROM todo_lists WHERE id=?').bind(sectionId).run()
      }
      if (feature === 'shopping') await env.DB.prepare('DELETE FROM shopping_items WHERE section_id=?').bind(sectionId).run()
      if (feature === 'goals') await env.DB.prepare('DELETE FROM goals WHERE section_id=?').bind(sectionId).run()
      if (feature === 'notebook') {
        await env.DB.prepare('DELETE FROM notebook_notes WHERE notebook_id=?').bind(sectionId).run()
        await env.DB.prepare('DELETE FROM notebook_folders WHERE notebook_id=?').bind(sectionId).run()
        await env.DB.prepare('DELETE FROM notebooks WHERE id=?').bind(sectionId).run()
      }
      await env.DB.prepare('DELETE FROM workspace_sections WHERE id=? AND feature=?').bind(sectionId,feature).run()
      return json({ deleted:true })
    }
    return json({ error:'Method not allowed' },405)
  }

  if (url.pathname === '/api/rss/categories' && method === 'GET') {
    if (!await getAdmin(request, env)) return json({ error: 'Unauthorized' }, 401)
    await env.DB.exec(`CREATE TABLE IF NOT EXISTS feed_categories (id TEXT PRIMARY KEY,name TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',parent_id TEXT,sort_order INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL);`)
    for (const [id,name,description,position] of defaultRssCategories) {
      await env.DB.prepare('INSERT OR IGNORE INTO feed_categories (id,name,description,sort_order,created_at,updated_at) VALUES (?,?,?,?,?,?)')
        .bind(id,name,description,position,now,now).run()
      await env.DB.prepare('UPDATE feed_categories SET name=?,description=?,sort_order=?,updated_at=? WHERE id=?')
        .bind(name,description,position,now,id).run()
    }
    await env.DB.exec("UPDATE feed_sources SET category_id='papers' WHERE category_id='cs';UPDATE feed_sources SET category_id='languages' WHERE category_id='systems';DELETE FROM feed_categories WHERE id IN ('cs','systems');")
    const rows = await env.DB.prepare('SELECT * FROM feed_categories ORDER BY sort_order').all()
    return json({ categories: rows.results })
  }

  if (url.pathname === '/api/rss/categories' && method === 'POST') {
    if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
    let body: Record<string, unknown>
    try { body = await request.json() as Record<string, unknown> } catch { return json({ error: 'Invalid JSON' }, 400) }
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : ''
    if (!name) return json({ error: 'Name is required' }, 400)
    const id = crypto.randomUUID()
    await env.DB.prepare('INSERT INTO feed_categories (id,name,description,parent_id,sort_order,created_at,updated_at) VALUES (?,?,?,?,?,?,?)')
      .bind(id,name,typeof body.description === 'string' ? body.description.slice(0, 1000) : '',typeof body.parentId === 'string' ? body.parentId : null,0,now,now).run()
    return json({ id, name }, 201)
  }

  if (url.pathname === '/api/rss/sources' && method === 'GET') {
    if (!await getAdmin(request, env)) return json({ error: 'Unauthorized' }, 401)
    await env.DB.exec(`CREATE TABLE IF NOT EXISTS feed_sources (id TEXT PRIMARY KEY,title TEXT NOT NULL,feed_url TEXT NOT NULL UNIQUE,site_url TEXT,description TEXT NOT NULL DEFAULT '',category_id TEXT,feed_type TEXT NOT NULL DEFAULT 'unknown',enabled INTEGER NOT NULL DEFAULT 1,refresh_interval INTEGER NOT NULL DEFAULT 3600,last_fetched_at INTEGER,last_successful_fetch_at INTEGER,last_error TEXT,article_count INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL);`)
    const count = await env.DB.prepare('SELECT COUNT(*) AS count FROM feed_sources').first<{ count: number }>()
    if (!count?.count) {
      for (const [id,title,feedUrl,siteUrl,categoryId] of defaultRssSources) {
        await env.DB.prepare('INSERT OR IGNORE INTO feed_sources (id,title,feed_url,site_url,description,category_id,feed_type,enabled,refresh_interval,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
          .bind(id,title,feedUrl,siteUrl,'',categoryId,'RSS 2.0',1,3600,now,now).run()
      }
    }
    const rows = await env.DB.prepare('SELECT * FROM feed_sources ORDER BY title').all()
    return json({ sources: rows.results, validationFailures: failedDefaultRssSources })
  }

  if (url.pathname === '/api/rss/sources' && method === 'POST') {
    if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
    await env.DB.exec(`CREATE TABLE IF NOT EXISTS feed_sources (id TEXT PRIMARY KEY,title TEXT NOT NULL,feed_url TEXT NOT NULL UNIQUE,site_url TEXT,description TEXT NOT NULL DEFAULT '',category_id TEXT,feed_type TEXT NOT NULL DEFAULT 'unknown',enabled INTEGER NOT NULL DEFAULT 1,refresh_interval INTEGER NOT NULL DEFAULT 3600,last_fetched_at INTEGER,last_successful_fetch_at INTEGER,last_error TEXT,article_count INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL);`)
    let body: Record<string, unknown>
    try { body = await request.json() as Record<string, unknown> } catch { return json({ error: 'Invalid JSON' }, 400) }
    let feedUrl: URL
    try { feedUrl = validateFeedUrl(body.feedUrl) } catch (error) { return json({ error: error instanceof Error ? error.message : 'Invalid feed URL' }, 400) }
    const duplicate = await env.DB.prepare('SELECT id FROM feed_sources WHERE feed_url=?').bind(feedUrl.toString()).first<{ id: string }>()
    if (duplicate) return json({ error: 'This feed URL is already subscribed' }, 409)
    let verifiedFeed: ParsedFeed
    try { verifiedFeed = await fetchParsedFeed(feedUrl) } catch (error) {
      return json({ error: error instanceof Error ? error.message : 'Feed validation failed' }, 422)
    }
    if (typeof body.categoryId === 'string' && body.categoryId) {
      const category = await env.DB.prepare('SELECT id FROM feed_categories WHERE id=?').bind(body.categoryId).first<{ id: string }>()
      if (!category) return json({ error: 'Category not found' }, 400)
    }
    const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 180) : verifiedFeed.title.slice(0, 180)
    const id = crypto.randomUUID()
    await env.DB.prepare(
      'INSERT INTO feed_sources (id,title,feed_url,site_url,description,category_id,feed_type,enabled,refresh_interval,last_fetched_at,last_successful_fetch_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
    ).bind(id,title,feedUrl.toString(),typeof body.siteUrl === 'string' ? body.siteUrl.slice(0, 500) : verifiedFeed.siteUrl.slice(0, 500),typeof body.description === 'string' ? body.description.slice(0, 1000) : verifiedFeed.description.slice(0, 1000),typeof body.categoryId === 'string' ? body.categoryId : null,verifiedFeed.feedType,body.enabled === false ? 0 : 1,Math.max(900, typeof body.refreshInterval === 'number' ? body.refreshInterval : 3600),now,now,now,now).run()
    return json({ id, title, feedType: verifiedFeed.feedType, verified: true }, 201)
  }

  if (url.pathname.startsWith('/api/rss/sources/') && url.pathname.endsWith('/refresh') && method === 'POST') {
    if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
    await env.DB.exec(`CREATE TABLE IF NOT EXISTS feed_articles (id TEXT PRIMARY KEY,source_id TEXT NOT NULL,guid TEXT NOT NULL,title TEXT NOT NULL,url TEXT NOT NULL DEFAULT '',author TEXT NOT NULL DEFAULT '',description TEXT NOT NULL DEFAULT '',content TEXT NOT NULL DEFAULT '',published_at INTEGER,updated_at INTEGER,fetched_at INTEGER NOT NULL,content_hash TEXT NOT NULL DEFAULT '',cve_id TEXT,cvss_score TEXT,severity TEXT,cwe TEXT,doi TEXT,arxiv_id TEXT,conference TEXT,keywords TEXT NOT NULL DEFAULT '[]',UNIQUE(source_id,guid));CREATE INDEX IF NOT EXISTS feed_articles_published_idx ON feed_articles(published_at DESC);`)
    await ensureRssMediaSchema(env)
    const id = url.pathname.split('/')[4]
    const source = await env.DB.prepare('SELECT * FROM feed_sources WHERE id=?').bind(id).first<{ id: string; title: string; feed_url: string }>()
    if (!source) return json({ error: 'Source not found' }, 404)
    const started = now
    let feedUrl: URL
    try { feedUrl = validateFeedUrl(source.feed_url) } catch (error) {
      await env.DB.prepare('UPDATE feed_sources SET last_fetched_at=?,last_error=?,updated_at=? WHERE id=?').bind(started,error instanceof Error ? error.message : 'Invalid URL',started,id).run()
      return json({ error: error instanceof Error ? error.message : 'Invalid URL' }, 400)
    }
    try {
      const parsedFeed = await fetchParsedFeed(feedUrl)
      let imported = 0
      for (const item of parsedFeed.entries.slice(0, 500)) {
        const title = xmlText(item.title).trim()
        if (!title) continue
        const guid = xmlText(item.guid) || xmlText(item.id) || atomLink(item.link) || title
        const url = xmlText(item.link) || atomLink(item.link)
        const authorValue = item.author && typeof item.author === 'object' ? (item.author as Record<string, unknown>).name : item.author
        const author = xmlText(authorValue) || xmlText(item['dc:creator']) || ''
        const description = stripImportedHtml(xmlText(item.description) || xmlText(item.summary) || xmlText(item.content))
        const content = stripImportedHtml(xmlText(item['content:encoded']) || xmlText(item.content) || xmlText(item.description))
        const mediaJson = JSON.stringify(extractFeedMedia(item))
        const dateText = xmlText(item.pubDate) || xmlText(item.published) || xmlText(item.date)
        const updatedText = xmlText(item.updated) || xmlText(item['dcterms:modified'])
        const parsedPublished = dateText ? Date.parse(dateText) : Number.NaN
        const parsedUpdated = updatedText ? Date.parse(updatedText) : Number.NaN
        const published = Number.isFinite(parsedPublished) ? Math.floor(parsedPublished / 1000) : null
        const updated = Number.isFinite(parsedUpdated) ? Math.floor(parsedUpdated / 1000) : null
        const keywords = xmlArray(item.category).map((category) => {
          if (category && typeof category === 'object') {
            const value = category as Record<string, unknown>
            return xmlText(value['@_term'] ?? value['#text'])
          }
          return xmlText(category)
        }).filter(Boolean).slice(0, 50)
        const fullText = `${title} ${description} ${content}`
        const cveId = /\bCVE-\d{4}-\d{4,}\b/i.exec(fullText)?.[0] ?? null
        const doi = xmlText(item.doi) || /10\.\d{4,9}\/[^\s<>"]+/i.exec(fullText)?.[0] || null
        const arxivId = /(?:arXiv:)?(\d{4}\.\d{4,5})(?:v\d+)?/i.exec(`${xmlText(item.id)} ${url} ${title}`)?.[1] ?? null
        const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${title}|${url}|${description}`))
        const contentHash = Array.from(new Uint8Array(hash)).map((byte) => byte.toString(16).padStart(2, '0')).join('')
        await env.DB.prepare(
          'INSERT INTO feed_articles (id,source_id,guid,title,url,author,description,content,published_at,updated_at,fetched_at,content_hash,cve_id,doi,arxiv_id,keywords) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(source_id,guid) DO UPDATE SET title=excluded.title,url=excluded.url,author=excluded.author,description=excluded.description,content=excluded.content,published_at=excluded.published_at,updated_at=excluded.updated_at,fetched_at=excluded.fetched_at,content_hash=excluded.content_hash,cve_id=excluded.cve_id,doi=excluded.doi,arxiv_id=excluded.arxiv_id,keywords=excluded.keywords',
        ).bind(crypto.randomUUID(),id,guid.slice(0,500),title.slice(0,1000),url.slice(0,2000),author.slice(0,500),description.slice(0,100_000),content.slice(0,500_000),published,updated,started,contentHash,cveId,doi,arxivId,JSON.stringify(keywords)).run()
        await env.DB.prepare(
          'INSERT INTO feed_article_media (article_id,media_json,updated_at) SELECT id,?,? FROM feed_articles WHERE source_id=? AND guid=? ON CONFLICT(article_id) DO UPDATE SET media_json=excluded.media_json,updated_at=excluded.updated_at',
        ).bind(mediaJson,started,id,guid.slice(0,500)).run()
        imported += 1
      }
      const count = await env.DB.prepare('SELECT COUNT(*) AS count FROM feed_articles WHERE source_id=?').bind(id).first<{ count: number }>()
      await env.DB.prepare('UPDATE feed_sources SET last_fetched_at=?,last_successful_fetch_at=?,last_error=NULL,article_count=?,feed_type=?,updated_at=? WHERE id=?')
        .bind(started,started,count?.count ?? 0,parsedFeed.feedType,now,id).run()
      return json({ imported, articleCount: count?.count ?? 0, feedType: parsedFeed.feedType })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Feed refresh failed'
      await env.DB.prepare('UPDATE feed_sources SET last_fetched_at=?,last_error=?,updated_at=? WHERE id=?').bind(started,message.slice(0,2000),started,id).run()
      return json({ error: message }, 502)
    }
  }

  if (url.pathname.startsWith('/api/rss/sources/') && method === 'DELETE') {
    if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
    const id = url.pathname.split('/')[4]
    await env.DB.prepare('DELETE FROM feed_article_media WHERE article_id IN (SELECT id FROM feed_articles WHERE source_id=?)').bind(id).run()
    await env.DB.prepare('DELETE FROM feed_articles WHERE source_id=?').bind(id).run()
    await env.DB.prepare('DELETE FROM feed_sources WHERE id=?').bind(id).run()
    return json({ deleted: true })
  }

  if (url.pathname.startsWith('/api/rss/sources/') && method === 'PUT') {
    if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
    const id = url.pathname.split('/')[4]
    let body: Record<string, unknown>
    try { body = await request.json() as Record<string, unknown> } catch { return json({ error: 'Invalid JSON' }, 400) }
    const source = await env.DB.prepare('SELECT feed_url FROM feed_sources WHERE id=?').bind(id).first<{ feed_url: string }>()
    if (!source) return json({ error: 'Source not found' }, 404)
    let verifiedFeed: ParsedFeed | null = null
    if (typeof body.feedUrl === 'string' || body.enabled === true) {
      let feedUrl: URL
      try { feedUrl = validateFeedUrl(typeof body.feedUrl === 'string' ? body.feedUrl : source.feed_url) } catch (error) {
        return json({ error: error instanceof Error ? error.message : 'Invalid feed URL' }, 400)
      }
      if (typeof body.feedUrl === 'string') {
        const duplicate = await env.DB.prepare('SELECT id FROM feed_sources WHERE feed_url=? AND id<>?').bind(feedUrl.toString(),id).first<{ id: string }>()
        if (duplicate) return json({ error: 'This feed URL is already subscribed' }, 409)
        body.feedUrl = feedUrl.toString()
      }
      try { verifiedFeed = await fetchParsedFeed(feedUrl) } catch (error) {
        return json({ error: error instanceof Error ? error.message : 'Feed validation failed' }, 422)
      }
    }
    if (typeof body.categoryId === 'string' && body.categoryId) {
      const category = await env.DB.prepare('SELECT id FROM feed_categories WHERE id=?').bind(body.categoryId).first<{ id: string }>()
      if (!category) return json({ error: 'Category not found' }, 400)
    }
    await env.DB.prepare(
      'UPDATE feed_sources SET title=COALESCE(?,title),feed_url=COALESCE(?,feed_url),site_url=COALESCE(?,site_url),description=COALESCE(?,description),category_id=COALESCE(?,category_id),enabled=COALESCE(?,enabled),refresh_interval=COALESCE(?,refresh_interval),feed_type=COALESCE(?,feed_type),last_fetched_at=CASE WHEN ? IS NULL THEN last_fetched_at ELSE ? END,last_successful_fetch_at=CASE WHEN ? IS NULL THEN last_successful_fetch_at ELSE ? END,last_error=CASE WHEN ? IS NULL THEN last_error ELSE NULL END,updated_at=? WHERE id=?',
    ).bind(
      typeof body.title === 'string' ? body.title.slice(0, 180) : null,
      typeof body.feedUrl === 'string' ? body.feedUrl : null,
      typeof body.siteUrl === 'string' ? body.siteUrl.slice(0, 500) : verifiedFeed?.siteUrl || null,
      typeof body.description === 'string' ? body.description.slice(0, 1000) : verifiedFeed?.description || null,
      typeof body.categoryId === 'string' ? body.categoryId : null,
      typeof body.enabled === 'boolean' ? (body.enabled ? 1 : 0) : null,
      typeof body.refreshInterval === 'number' ? Math.max(900, body.refreshInterval) : null,
      verifiedFeed?.feedType ?? null,verifiedFeed ? now : null,now,verifiedFeed ? now : null,now,verifiedFeed ? now : null,
      now,id,
    ).run()
    return json({ updated: true, ...(verifiedFeed ? { feedType: verifiedFeed.feedType, verified: true } : {}) })
  }

  if (url.pathname === '/api/rss/articles' && method === 'GET') {
    if (!await getAdmin(request, env)) return json({ error: 'Unauthorized' }, 401)
    await env.DB.exec(`CREATE TABLE IF NOT EXISTS feed_articles (id TEXT PRIMARY KEY,source_id TEXT NOT NULL,guid TEXT NOT NULL,title TEXT NOT NULL,url TEXT NOT NULL DEFAULT '',author TEXT NOT NULL DEFAULT '',description TEXT NOT NULL DEFAULT '',content TEXT NOT NULL DEFAULT '',published_at INTEGER,updated_at INTEGER,fetched_at INTEGER NOT NULL,content_hash TEXT NOT NULL DEFAULT '',cve_id TEXT,cvss_score TEXT,severity TEXT,cwe TEXT,doi TEXT,arxiv_id TEXT,conference TEXT,keywords TEXT NOT NULL DEFAULT '[]',UNIQUE(source_id,guid));CREATE TABLE IF NOT EXISTS article_states (id TEXT PRIMARY KEY,article_id TEXT NOT NULL UNIQUE,is_read INTEGER NOT NULL DEFAULT 0,is_starred INTEGER NOT NULL DEFAULT 0,read_at INTEGER,starred_at INTEGER);CREATE TABLE IF NOT EXISTS saved_research (id TEXT PRIMARY KEY,article_id TEXT NOT NULL UNIQUE,collection_id TEXT,notes TEXT NOT NULL DEFAULT '',tags TEXT NOT NULL DEFAULT '[]',created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL);`)
    await ensureRssMediaSchema(env)
    const filter = url.searchParams.get('filter') ?? 'all'
    const search = url.searchParams.get('q')?.trim().toLowerCase()
    let sql = `SELECT a.*,COALESCE(am.media_json,'[]') AS media_json,s.title AS source_title,s.site_url AS source_url,s.category_id,COALESCE(st.is_read,0) AS is_read,COALESCE(st.is_starred,0) AS is_starred,CASE WHEN sv.id IS NULL THEN 0 ELSE 1 END AS is_saved FROM feed_articles a JOIN feed_sources s ON s.id=a.source_id LEFT JOIN feed_article_media am ON am.article_id=a.id LEFT JOIN article_states st ON st.article_id=a.id LEFT JOIN saved_research sv ON sv.article_id=a.id`
    const conditions: string[] = []
    const bindings: (string | number)[] = []
    if (filter === 'unread') conditions.push('COALESCE(st.is_read,0)=0')
    if (filter === 'read') conditions.push('COALESCE(st.is_read,0)=1')
    if (filter === 'starred') conditions.push('COALESCE(st.is_starred,0)=1')
    if (filter === 'saved') conditions.push('sv.id IS NOT NULL')
    const categoryId = url.searchParams.get('category')
    if (categoryId) {
      conditions.push('s.category_id=?')
      bindings.push(categoryId)
    }
    const sourceId = url.searchParams.get('source')
    if (sourceId) {
      conditions.push('s.id=?')
      bindings.push(sourceId)
    }
    if (search) {
      conditions.push('(lower(a.title) LIKE ? OR lower(a.description) LIKE ? OR lower(a.author) LIKE ? OR lower(s.title) LIKE ?)')
      bindings.push(`%${search}%`,`%${search}%`,`%${search}%`,`%${search}%`)
    }
    if (conditions.length) sql += ` WHERE ${conditions.join(' AND ')}`
    sql += ' ORDER BY COALESCE(a.published_at,a.fetched_at) DESC LIMIT 300'
    const statement = env.DB.prepare(sql)
    const rows = bindings.length ? await statement.bind(...bindings).all() : await statement.all()
    return json({ articles: rows.results })
  }

  if (url.pathname.startsWith('/api/rss/articles/') && url.pathname.endsWith('/state') && method === 'PUT') {
    if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
    const parts = url.pathname.split('/')
    const articleId = parts[4]
    let body: Record<string, unknown>
    try { body = await request.json() as Record<string, unknown> } catch { return json({ error: 'Invalid JSON' }, 400) }
    const id = crypto.randomUUID()
    const isRead = typeof body.isRead === 'boolean' ? (body.isRead ? 1 : 0) : null
    const isStarred = typeof body.isStarred === 'boolean' ? (body.isStarred ? 1 : 0) : null
    await env.DB.prepare(
      'INSERT INTO article_states (id,article_id,is_read,is_starred,read_at,starred_at) VALUES (?,?,?,?,?,?) ON CONFLICT(article_id) DO UPDATE SET is_read=COALESCE(?,is_read),is_starred=COALESCE(?,is_starred),read_at=CASE WHEN ?=1 THEN COALESCE(read_at,?) ELSE read_at END,starred_at=CASE WHEN ?=1 THEN COALESCE(starred_at,?) ELSE starred_at END',
    ).bind(id,articleId,isRead ?? 0,isStarred ?? 0,isRead === 1 ? now : null,isStarred === 1 ? now : null,isRead,isStarred,isRead,now,isStarred,now).run()
    return json({ updated: true })
  }

  if (url.pathname === '/api/rss/opml/export' && method === 'GET') {
    if (!await getAdmin(request, env)) return json({ error: 'Unauthorized' }, 401)
    const rows = await env.DB.prepare('SELECT s.title,s.feed_url,s.site_url,c.name AS category_name FROM feed_sources s LEFT JOIN feed_categories c ON c.id=s.category_id ORDER BY s.title').all()
    const escapeXml = (value: string) => value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
    const outlines = (rows.results as Array<{ title: string; feed_url: string; site_url: string | null; category_name: string | null }>).map((source) =>
      `<outline text="${escapeXml(source.title)}" title="${escapeXml(source.title)}" type="rss" xmlUrl="${escapeXml(source.feed_url)}"${source.site_url ? ` htmlUrl="${escapeXml(source.site_url)}"` : ''}${source.category_name ? ` category="${escapeXml(source.category_name)}"` : ''}/>`
    ).join('')
    const opml = `<?xml version="1.0" encoding="UTF-8"?><opml version="2.0"><head><title>Researcher OS Subscriptions</title></head><body>${outlines}</body></opml>`
    return new Response(opml, { headers: { 'content-type':'text/x-opml; charset=utf-8','content-disposition':'attachment; filename="researcher-os-opml.xml"' } })
  }

  if (url.pathname === '/api/rss/opml/import' && method === 'POST') {
    if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
    const form = await request.formData()
    const file = form.get('file')
    if (!(file instanceof File)) return json({ error: 'OPML file is required' }, 400)
    if (file.size > 2_000_000) return json({ error: 'OPML file exceeds the 2 MB limit' }, 400)
    const text = await file.text()
    if (!/<opml\b/i.test(text)) return json({ error: 'Invalid OPML document' }, 400)
    const parser = new XMLParser({ ignoreAttributes:false, removeNSPrefix:true, processEntities:false })
    const document = parser.parse(text)
    const outlines: unknown[] = []
    const collect = (value: unknown) => {
      for (const outline of xmlArray(value)) {
        if (!outline || typeof outline !== 'object') continue
        const object = outline as Record<string, unknown>
        collect(object.outline)
        if (xmlText(object['@_xmlUrl'])) outlines.push(object)
      }
    }
    collect(document.opml?.body?.outline)
    const imported: string[] = []
    const duplicates: string[] = []
    const failures: Array<{ source: string; error: string }> = []
    for (const outline of outlines) {
      const object = outline as Record<string, unknown>
      try {
        const feedUrl = validateFeedUrl(xmlText(object['@_xmlUrl']))
        const existing = await env.DB.prepare('SELECT id FROM feed_sources WHERE feed_url=?').bind(feedUrl.toString()).first<{ id: string }>()
        if (existing) { duplicates.push(feedUrl.toString()); continue }
        const verifiedFeed = await fetchParsedFeed(feedUrl)
        const title = xmlText(object['@_title']) || xmlText(object['@_text']) || verifiedFeed.title || feedUrl.hostname
        const siteUrl = xmlText(object['@_htmlUrl']) || verifiedFeed.siteUrl || null
        const id = crypto.randomUUID()
        await env.DB.prepare('INSERT INTO feed_sources (id,title,feed_url,site_url,description,feed_type,enabled,refresh_interval,last_fetched_at,last_successful_fetch_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
          .bind(id,title.slice(0,180),feedUrl.toString(),siteUrl,verifiedFeed.description.slice(0,1000),verifiedFeed.feedType,1,3600,now,now,now,now).run()
        imported.push(title)
      } catch (error) {
        failures.push({
          source: xmlText(object['@_title']) || xmlText(object['@_text']) || xmlText(object['@_xmlUrl']) || 'Unknown source',
          error: error instanceof Error ? error.message : 'Feed validation failed',
        })
      }
    }
    return json({ imported: imported.length, duplicates: duplicates.length, titles: imported, failures })
  }

  if (url.pathname === '/api/rss/collections' && method === 'GET') {
    if (!await getAdmin(request, env)) return json({ error: 'Unauthorized' }, 401)
    await env.DB.exec(`CREATE TABLE IF NOT EXISTS research_collections (id TEXT PRIMARY KEY,name TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL);`)
    const rows = await env.DB.prepare('SELECT * FROM research_collections ORDER BY name').all()
    return json({ collections: rows.results })
  }

  if (url.pathname === '/api/rss/collections' && method === 'POST') {
    if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
    let body: Record<string, unknown>
    try { body = await request.json() as Record<string, unknown> } catch { return json({ error: 'Invalid JSON' }, 400) }
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : ''
    if (!name) return json({ error: 'Name is required' }, 400)
    const id = crypto.randomUUID()
    await env.DB.prepare('INSERT INTO research_collections (id,name,description,created_at,updated_at) VALUES (?,?,?,?,?)')
      .bind(id,name,typeof body.description === 'string' ? body.description.slice(0, 1000) : '',now,now).run()
    return json({ id, name }, 201)
  }

  if (url.pathname === '/api/rss/saved' && method === 'GET') {
    if (!await getAdmin(request, env)) return json({ error: 'Unauthorized' }, 401)
    await env.DB.exec(`CREATE TABLE IF NOT EXISTS saved_research (id TEXT PRIMARY KEY,article_id TEXT NOT NULL UNIQUE,collection_id TEXT,notes TEXT NOT NULL DEFAULT '',tags TEXT NOT NULL DEFAULT '[]',created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL);`)
    const rows = await env.DB.prepare('SELECT sr.*,a.title,a.url,a.description FROM saved_research sr JOIN feed_articles a ON a.id=sr.article_id ORDER BY sr.created_at DESC').all()
    return json({ saved: rows.results })
  }

  if (url.pathname === '/api/rss/saved' && method === 'POST') {
    if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
    let body: Record<string, unknown>
    try { body = await request.json() as Record<string, unknown> } catch { return json({ error: 'Invalid JSON' }, 400) }
    if (typeof body.articleId !== 'string') return json({ error: 'Article is required' }, 400)
    const id = crypto.randomUUID()
    const tags = Array.isArray(body.tags) ? body.tags.filter((item) => typeof item === 'string').slice(0,30) : []
    await env.DB.prepare('INSERT INTO saved_research (id,article_id,collection_id,notes,tags,created_at,updated_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(article_id) DO UPDATE SET collection_id=excluded.collection_id,notes=excluded.notes,tags=excluded.tags,updated_at=excluded.updated_at')
      .bind(id,body.articleId,typeof body.collectionId === 'string' ? body.collectionId : null,typeof body.notes === 'string' ? body.notes.slice(0,20_000) : '',JSON.stringify(tags),now,now).run()
    return json({ saved: true })
  }

  if (url.pathname.startsWith('/api/rss/saved/') && method === 'DELETE') {
    if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
    const articleId = url.pathname.split('/')[4]
    await env.DB.prepare('DELETE FROM saved_research WHERE article_id=?').bind(articleId).run()
    return json({ saved: false })
  }

  if (url.pathname === '/api/profile' && method === 'GET') {
    await env.DB.exec(`CREATE TABLE IF NOT EXISTS owner_profile (id TEXT PRIMARY KEY,display_name TEXT NOT NULL,country TEXT NOT NULL DEFAULT 'Vietnam',primary_field TEXT NOT NULL DEFAULT 'Computer Science',introduction TEXT NOT NULL,long_term_direction TEXT NOT NULL DEFAULT '',updated_at INTEGER NOT NULL);`)
    const profileColumns = await env.DB.prepare('PRAGMA table_info(owner_profile)').all<{name:string}>()
    if (!profileColumns.results.some((column)=>column.name==='profile_markdown')) await env.DB.exec("ALTER TABLE owner_profile ADD COLUMN profile_markdown TEXT NOT NULL DEFAULT ''")
    if (!profileColumns.results.some((column)=>column.name==='avatar_url')) await env.DB.exec('ALTER TABLE owner_profile ADD COLUMN avatar_url TEXT')
    await env.DB.exec("UPDATE owner_profile SET profile_markdown='# Introduction' || char(10) || char(10) || introduction || CASE WHEN trim(long_term_direction)<>'' THEN char(10) || char(10) || '## Long-term Direction' || char(10) || char(10) || long_term_direction ELSE '' END WHERE trim(profile_markdown)='';")
    const row = await env.DB.prepare('SELECT * FROM owner_profile WHERE id=?').bind('owner').first<{
      display_name: string
      country: string
      primary_field: string
      introduction: string
      long_term_direction: string
      profile_markdown: string
      avatar_url: string | null
    }>()
    return json({
      profile: row ? {
        displayName: row.display_name,
        country: row.country,
        field: row.primary_field,
        profileMarkdown: row.profile_markdown,
        avatarUrl: row.avatar_url,
      } : {
        displayName: 'Trí Dũng',
        country: 'Vietnam',
        field: 'Computer Science',
        profileMarkdown: "# Hi, I'm Trí Dũng\n\nI'm a student from Vietnam interested in Computer Science.\n\n## About Me\n\nI'm fascinated by how computers work, from hardware architecture and processor design to operating systems, compilers, and low-level software.\n\nI enjoy learning through experimentation, programming, reading technical materials, and building projects.\n\nMy current learning journey includes C++, Rust, competitive programming, mathematics, and computer systems.\n\nResearcher OS is my personal digital space where I document what I learn, share technical notes, and keep track of projects and ideas.\n\n## Areas of Interest\n\n### Computer Architecture\n\n- CPU architecture\n- Processor microarchitecture\n- Out-of-order execution\n- Cache hierarchies\n- RISC-V\n- OpenPOWER\n- x86 and ARM\n- Hardware-software interaction\n\n### Operating Systems\n\n- Operating system architecture\n- Kernel development concepts\n- Memory management and filesystems\n- System security\n- Linux, OpenBSD, and NixOS\n\n### Systems Programming\n\n- C++ and Rust\n- Low-level programming\n- Performance optimization\n- Compilers and programming language concepts\n\n### Computer Networks\n\n- IPv6, DNS, and routing\n- Network architecture\n- WireGuard and network security\n\n### Algorithms & Mathematics\n\n- Competitive programming\n- Data structures and algorithms\n- Dynamic programming and graph theory\n- Number theory and discrete mathematics\n\n### Hardware Design\n\n- Digital logic\n- RISC-V processor exploration\n- FPGA and EDA tools\n- Computer hardware experimentation\n\n## Currently Learning\n\n- C++\n- Rust\n- Data Structures & Algorithms\n- Competitive Programming\n- Mathematics\n- Computer Architecture\n- Operating Systems\n- Computer Networks\n\n## Projects & Experiments\n\nThese are project directions and interests, not claims of completed work: RISC-V simulation, CPU architecture exploration, FPGA and digital logic experiments, homelab infrastructure, and systems programming projects.\n\n## Long-term Direction\n\nI'm interested in pursuing Computer Science, particularly at the intersection of computer architecture, computer systems, and hardware design.\n\nOne of my long-term academic ambitions is to study Electrical Engineering and Computer Science at MIT.",
        avatarUrl: null,
      },
    })
  }

  if (url.pathname === '/api/profile' && method === 'PUT') {
    if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
    await env.DB.exec(`CREATE TABLE IF NOT EXISTS owner_profile (id TEXT PRIMARY KEY,display_name TEXT NOT NULL,country TEXT NOT NULL DEFAULT 'Vietnam',primary_field TEXT NOT NULL DEFAULT 'Computer Science',introduction TEXT NOT NULL,long_term_direction TEXT NOT NULL DEFAULT '',updated_at INTEGER NOT NULL);`)
    const profileColumns = await env.DB.prepare('PRAGMA table_info(owner_profile)').all<{name:string}>()
    if (!profileColumns.results.some((column)=>column.name==='profile_markdown')) await env.DB.exec("ALTER TABLE owner_profile ADD COLUMN profile_markdown TEXT NOT NULL DEFAULT ''")
    if (!profileColumns.results.some((column)=>column.name==='avatar_url')) await env.DB.exec('ALTER TABLE owner_profile ADD COLUMN avatar_url TEXT')
    let body: Record<string, unknown>
    try { body = await request.json() as Record<string, unknown> } catch { return json({ error: 'Invalid JSON' }, 400) }
    const displayName = typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 80) : 'Trí Dũng'
    const country = typeof body.country === 'string' ? body.country.trim().slice(0, 80) : 'Vietnam'
    const field = typeof body.field === 'string' ? body.field.trim().slice(0, 120) : 'Computer Science'
    const profileMarkdown = typeof body.profileMarkdown === 'string' ? body.profileMarkdown.slice(0, 500_000) : ''
    const avatarUrl = typeof body.avatarUrl === 'string' && body.avatarUrl.trim() ? body.avatarUrl.trim().slice(0, 1000) : null
    if (!displayName) return json({ error: 'Display name is required' }, 400)
    await env.DB.prepare(
      'INSERT INTO owner_profile (id,display_name,country,primary_field,introduction,long_term_direction,profile_markdown,avatar_url,updated_at) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET display_name=excluded.display_name,country=excluded.country,primary_field=excluded.primary_field,profile_markdown=excluded.profile_markdown,avatar_url=excluded.avatar_url,updated_at=excluded.updated_at',
    ).bind('owner', displayName, country, field, '', '', profileMarkdown, avatarUrl, now).run()
    return json({ updated: true })
  }

  if (url.pathname === '/api/about/learning' && method === 'GET') {
    await env.DB.exec(`CREATE TABLE IF NOT EXISTS learning_entries (id TEXT PRIMARY KEY,name TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',category TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'Learning',progress INTEGER,visibility TEXT NOT NULL DEFAULT 'public',position INTEGER NOT NULL DEFAULT 0,updated_at INTEGER NOT NULL,created_at INTEGER NOT NULL);`)
    const count = await env.DB.prepare('SELECT COUNT(*) AS count FROM learning_entries').first<{ count: number }>()
    if (!count?.count) {
      const seed = [
        ['learn-cpp','C++','Systems and performance-focused programming','Systems Programming',1],
        ['learn-rust','Rust','Safe systems programming','Systems Programming',2],
        ['learn-dsa','Data Structures & Algorithms','Core problem-solving foundations','Algorithms',3],
        ['learn-cp','Competitive Programming','Practice and reasoning','Algorithms',4],
        ['learn-math','Mathematics','Discrete and technical foundations','Mathematics',5],
        ['learn-arch','Computer Architecture','Processor and memory systems','Hardware',6],
        ['learn-os','Operating Systems','Kernel and systems concepts','Systems',7],
        ['learn-net','Computer Networks','Protocols and network architecture','Networking',8],
      ] as const
      for (const [id,name,description,category,position] of seed) {
        await env.DB.prepare('INSERT OR IGNORE INTO learning_entries (id,name,description,category,status,visibility,position,updated_at,created_at) VALUES (?,?,?,?,?,?,?,?,?)')
          .bind(id,name,description,category,'Learning','public',position,now,now).run()
      }
    }
    const admin = await getAdmin(request, env)
    const rows = admin
      ? await env.DB.prepare('SELECT * FROM learning_entries ORDER BY position,created_at').all()
      : await env.DB.prepare("SELECT * FROM learning_entries WHERE visibility='public' ORDER BY position,created_at").all()
    return json({ learning: rows.results })
  }

  if (url.pathname === '/api/about/learning' && method === 'POST') {
    if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
    await env.DB.exec(`CREATE TABLE IF NOT EXISTS learning_entries (id TEXT PRIMARY KEY,name TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',category TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'Learning',progress INTEGER,visibility TEXT NOT NULL DEFAULT 'public',position INTEGER NOT NULL DEFAULT 0,updated_at INTEGER NOT NULL,created_at INTEGER NOT NULL);`)
    let body: Record<string, unknown>
    try { body = await request.json() as Record<string, unknown> } catch { return json({ error: 'Invalid JSON' }, 400) }
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : ''
    if (!name) return json({ error: 'Name is required' }, 400)
    const id = crypto.randomUUID()
    await env.DB.prepare(
      'INSERT INTO learning_entries (id,name,description,category,status,progress,visibility,position,updated_at,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
    ).bind(id, name, typeof body.description === 'string' ? body.description.slice(0, 500) : '', typeof body.category === 'string' ? body.category.slice(0, 80) : '', typeof body.status === 'string' ? body.status.slice(0, 40) : 'Learning', typeof body.progress === 'number' ? Math.max(0, Math.min(100, body.progress)) : null, body.visibility === 'private' ? 'private' : 'public', 0, now, now).run()
    return json({ id, name }, 201)
  }

  if (url.pathname.startsWith('/api/about/learning/') && method === 'DELETE') {
    if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
    const id = url.pathname.split('/').pop()
    await env.DB.prepare('DELETE FROM learning_entries WHERE id=?').bind(id).run()
    return json({ deleted: true })
  }

  if (url.pathname === '/api/about/interests' && method === 'GET') {
    await env.DB.exec(`CREATE TABLE IF NOT EXISTS interest_categories (id TEXT PRIMARY KEY,name TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',position INTEGER NOT NULL DEFAULT 0,visibility TEXT NOT NULL DEFAULT 'public',created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL);`)
    const count = await env.DB.prepare('SELECT COUNT(*) AS count FROM interest_categories').first<{ count: number }>()
    if (!count?.count) {
      const seed = [
        ['interest-arch','Computer Architecture','CPU architecture, processor microarchitecture, out-of-order execution, cache hierarchies, RISC-V, OpenPOWER, x86, ARM, and hardware-software interaction.',1],
        ['interest-os','Operating Systems','Operating system architecture, kernel concepts, memory management, filesystems, security, Linux, OpenBSD, and NixOS.',2],
        ['interest-sys','Systems Programming','C++, Rust, low-level programming, performance optimization, compilers, and programming language concepts.',3],
        ['interest-net','Computer Networks','IPv6, DNS, routing, network architecture, WireGuard, and network security.',4],
        ['interest-math','Algorithms & Mathematics','Competitive programming, data structures, algorithms, dynamic programming, graph theory, number theory, and discrete mathematics.',5],
        ['interest-hw','Hardware Design','Digital logic, RISC-V processor exploration, FPGA, EDA tools, and computer hardware experimentation.',6],
      ] as const
      for (const [id,name,description,position] of seed) {
        await env.DB.prepare('INSERT OR IGNORE INTO interest_categories (id,name,description,position,visibility,created_at,updated_at) VALUES (?,?,?,?,?,?,?)')
          .bind(id,name,description,position,'public',now,now).run()
      }
    }
    const admin = await getAdmin(request, env)
    const rows = admin
      ? await env.DB.prepare('SELECT * FROM interest_categories ORDER BY position').all()
      : await env.DB.prepare("SELECT * FROM interest_categories WHERE visibility='public' ORDER BY position").all()
    return json({ interests: rows.results })
  }

  if (url.pathname === '/api/about/interests' && method === 'POST') {
    if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
    await env.DB.exec(`CREATE TABLE IF NOT EXISTS interest_categories (id TEXT PRIMARY KEY,name TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',position INTEGER NOT NULL DEFAULT 0,visibility TEXT NOT NULL DEFAULT 'public',created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL);`)
    let body: Record<string, unknown>
    try { body = await request.json() as Record<string, unknown> } catch { return json({ error: 'Invalid JSON' }, 400) }
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : ''
    if (!name) return json({ error: 'Name is required' }, 400)
    const id = crypto.randomUUID()
    await env.DB.prepare(
      'INSERT INTO interest_categories (id,name,description,position,visibility,created_at,updated_at) VALUES (?,?,?,?,?,?,?)',
    ).bind(id, name, typeof body.description === 'string' ? body.description.slice(0, 5000) : '', 0, body.visibility === 'private' ? 'private' : 'public', now, now).run()
    return json({ id, name }, 201)
  }

  if (url.pathname === '/api/about/projects' && method === 'GET') {
    await env.DB.exec(`CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY,name TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',category TEXT NOT NULL DEFAULT '',technologies TEXT NOT NULL DEFAULT '[]',status TEXT NOT NULL DEFAULT 'Idea',start_at INTEGER,github_url TEXT,documentation_url TEXT,visibility TEXT NOT NULL DEFAULT 'private',position INTEGER NOT NULL DEFAULT 0,updated_at INTEGER NOT NULL,created_at INTEGER NOT NULL);`)
    const admin = await getAdmin(request, env)
    const rows = admin
      ? await env.DB.prepare('SELECT * FROM projects ORDER BY position,created_at').all()
      : await env.DB.prepare("SELECT * FROM projects WHERE visibility='public' ORDER BY position,created_at").all()
    return json({ projects: rows.results })
  }

  if (url.pathname === '/api/about/projects' && method === 'POST') {
    if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
    await env.DB.exec(`CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY,name TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',category TEXT NOT NULL DEFAULT '',technologies TEXT NOT NULL DEFAULT '[]',status TEXT NOT NULL DEFAULT 'Idea',start_at INTEGER,github_url TEXT,documentation_url TEXT,visibility TEXT NOT NULL DEFAULT 'private',position INTEGER NOT NULL DEFAULT 0,updated_at INTEGER NOT NULL,created_at INTEGER NOT NULL);`)
    let body: Record<string, unknown>
    try { body = await request.json() as Record<string, unknown> } catch { return json({ error: 'Invalid JSON' }, 400) }
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 180) : ''
    if (!name) return json({ error: 'Name is required' }, 400)
    const id = crypto.randomUUID()
    const technologies = Array.isArray(body.technologies) ? body.technologies.filter((item) => typeof item === 'string').slice(0, 30) : []
    await env.DB.prepare(
      'INSERT INTO projects (id,name,description,category,technologies,status,github_url,documentation_url,visibility,position,updated_at,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
    ).bind(id, name, typeof body.description === 'string' ? body.description.slice(0, 5000) : '', typeof body.category === 'string' ? body.category.slice(0, 80) : '', JSON.stringify(technologies), typeof body.status === 'string' ? body.status.slice(0, 40) : 'Idea', typeof body.githubUrl === 'string' ? body.githubUrl.slice(0, 500) : null, typeof body.documentationUrl === 'string' ? body.documentationUrl.slice(0, 500) : null, body.visibility === 'public' ? 'public' : 'private', 0, now, now).run()
    return json({ id, name }, 201)
  }

  if (url.pathname.startsWith('/api/about/projects/') && method === 'DELETE') {
    if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
    const id = url.pathname.split('/').pop()
    await env.DB.prepare('DELETE FROM projects WHERE id=?').bind(id).run()
    return json({ deleted: true })
  }

  if (url.pathname === '/api/auth/login' && method === 'POST') {
    if (!requireSameOrigin(request)) return json({ error: 'Invalid request origin' }, 403)
    await env.DB.exec(`CREATE TABLE IF NOT EXISTS pin_attempts (ip TEXT PRIMARY KEY,failed_count INTEGER NOT NULL DEFAULT 0,blocked_until INTEGER NOT NULL DEFAULT 0,updated_at INTEGER NOT NULL);CREATE TABLE IF NOT EXISTS admin_sessions (id TEXT PRIMARY KEY,expires_at INTEGER NOT NULL,created_at INTEGER NOT NULL);CREATE INDEX IF NOT EXISTS admin_sessions_expires_idx ON admin_sessions(expires_at);`)
    const ip = request.headers.get('cf-connecting-ip') ?? 'unknown'
    const attempt = await db.select().from(pinAttempts).where(eq(pinAttempts.ip, ip)).limit(1)
    if (attempt[0]?.blockedUntil && attempt[0].blockedUntil > now) {
      return json({ error: 'Too many attempts' }, 429)
    }
    let body: { pin?: unknown }
    try { body = await request.json() as { pin?: unknown } } catch { return json({ error: 'Invalid JSON' }, 400) }
    if (typeof body.pin !== 'string' || body.pin.length < 4 || body.pin.length > 128) {
      return json({ error: 'Invalid PIN' }, 400)
    }
    if (!env.ADMIN_PIN_HASH || !env.PIN_SALT) {
      return json({ error: 'Admin authentication is not configured' }, 503)
    }
    const candidate = await pinHash(body.pin, env.PIN_SALT)
    if (!timingSafeEqual(candidate, env.ADMIN_PIN_HASH.toLowerCase())) {
      const failedCount = (attempt[0]?.failedCount ?? 0) + 1
      await db.insert(pinAttempts).values({
        ip,
        failedCount,
        blockedUntil: failedCount >= 5 ? now + 900 : 0,
        updatedAt: now,
      }).onConflictDoUpdate({
        target: pinAttempts.ip,
        set: { failedCount, blockedUntil: failedCount >= 5 ? now + 900 : 0, updatedAt: now },
      })
      return json({ error: 'Incorrect PIN' }, 401)
    }
    await db.delete(pinAttempts).where(eq(pinAttempts.ip, ip))
    const ttl = Math.max(60, Number(env.SESSION_TTL_SECONDS ?? 28800))
    const sessionId = secureHex(32)
    const csrf = secureHex(32)
    await db.insert(adminSessions).values({ id: sessionId, expiresAt: now + ttl, createdAt: now })
    const response = json({ role: 'admin' })
    response.headers.append('set-cookie', `ros_session=${sessionId}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${ttl}`)
    response.headers.append('set-cookie', `ros_csrf=${csrf}; Secure; SameSite=Strict; Path=/; Max-Age=${ttl}`)
    return response
  }

  if (url.pathname === '/api/auth/logout' && method === 'POST') {
    if (!requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
    const sessionId = cookies(request).ros_session
    if (sessionId) await db.delete(adminSessions).where(eq(adminSessions.id, sessionId))
    return json({ role: 'guest' }, 200, {
      'set-cookie': 'ros_session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0',
    })
  }

  if (url.pathname === '/api/blog/posts' && method === 'GET') {
    await ensureBlogEditorSchema(env)
    const admin = await getAdmin(request, env)
    if (admin) {
      return json({ posts: await db.select().from(blogPosts).orderBy(blogPosts.updatedAt) })
    }
    const rows = await db.select().from(blogPosts).where(and(eq(blogPosts.status, 'published'), eq(blogPosts.visibility, 'public')))
    return json({ posts: rows })
  }

  if (url.pathname === '/api/blog/posts' && method === 'POST') {
    if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
    await ensureBlogEditorSchema(env)
    let body: Record<string, unknown>
    try { body = await request.json() as Record<string, unknown> } catch { return json({ error: 'Invalid JSON' }, 400) }
    try {
      const title = validateString(body.title, 'Title', 180)
      const markdown = typeof body.markdown === 'string' ? body.markdown.slice(0, 500_000) : ''
      const excerpt = typeof body.excerpt === 'string' ? body.excerpt.slice(0, 500) : ''
      const status = body.status === 'published' ? 'published' : 'draft'
      const visibility = body.visibility === 'public' ? 'public' : 'private'
      const featured = body.featured === true ? 1 : 0
      const slug = typeof body.slug === 'string' && body.slug.trim()
        ? body.slug.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 180)
        : title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 180)
      if (!slug) return json({ error: 'Invalid slug' }, 400)
      const categories = Array.isArray(body.categories) ? JSON.stringify(body.categories.filter((item): item is string => typeof item === 'string').map((item) => item.trim().slice(0, 80)).filter(Boolean).slice(0, 30)) : '[]'
      const tags = Array.isArray(body.tags) ? JSON.stringify(body.tags.filter((item): item is string => typeof item === 'string').map((item) => item.trim().slice(0, 80)).filter(Boolean).slice(0, 50)) : '[]'
      const coverImage = typeof body.coverImage === 'string' && body.coverImage.trim() ? body.coverImage.trim().slice(0, 2000) : null
      const id = crypto.randomUUID()
      const result = await db.insert(blogPosts).values({
        id, title, slug, excerpt, markdown, status, visibility, featured,
        categories, tags, coverImage,
        publishedAt: status === 'published' ? now : null,
        updatedAt: now, createdAt: now,
      }).onConflictDoNothing().run()
      if (!result.meta.changes) return json({ error: 'A post with this slug already exists' }, 409)
      return json({ id, slug }, 201)
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : 'Invalid input' }, 400)
    }
  }

  if (url.pathname.startsWith('/api/blog/posts/') && method === 'GET') {
    const slug = decodeURIComponent(url.pathname.split('/').pop() ?? '')
    if (!slug) return json({ error: 'Not found' }, 404)
    await ensureBlogEditorSchema(env)
    const admin = await getAdmin(request, env)
    const row = await env.DB.prepare(
      admin
        ? 'SELECT * FROM blog_posts WHERE slug=?'
        : "SELECT * FROM blog_posts WHERE slug=? AND status='published' AND visibility='public'",
    ).bind(slug).first<Record<string, unknown>>()
    return row ? json({ post: row }) : json({ error: 'Not found' }, 404)
  }

  if (url.pathname.startsWith('/api/blog/posts/') && ['PUT', 'DELETE'].includes(method)) {
    if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
    const id = url.pathname.split('/').pop()
    if (!id) return json({ error: 'Invalid post id' }, 400)
    await ensureBlogEditorSchema(env)
    if (method === 'DELETE') {
      await db.delete(blogPosts).where(eq(blogPosts.id, id))
      return json({ deleted: true })
    }
    let body: Record<string, unknown>
    try { body = await request.json() as Record<string, unknown> } catch { return json({ error: 'Invalid JSON' }, 400) }
    const status = body.status === 'published' ? 'published' : body.status === 'draft' ? 'draft' : undefined
    const visibility = body.visibility === 'public' ? 'public' : body.visibility === 'private' ? 'private' : undefined
    const slug = typeof body.slug === 'string'
      ? body.slug.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 180)
      : null
    if (slug === '') return json({ error: 'Invalid slug' }, 400)
    if (slug) {
      const collision = await env.DB.prepare('SELECT id FROM blog_posts WHERE slug=? AND id<>?').bind(slug, id).first()
      if (collision) return json({ error: 'A post with this slug already exists' }, 409)
    }
    const categories = Array.isArray(body.categories) ? JSON.stringify(body.categories.filter((item): item is string => typeof item === 'string').map((item) => item.trim().slice(0, 80)).filter(Boolean).slice(0, 30)) : null
    const tags = Array.isArray(body.tags) ? JSON.stringify(body.tags.filter((item): item is string => typeof item === 'string').map((item) => item.trim().slice(0, 80)).filter(Boolean).slice(0, 50)) : null
    await env.DB.prepare(
      "UPDATE blog_posts SET title=COALESCE(?,title),slug=COALESCE(?,slug),excerpt=COALESCE(?,excerpt),markdown=COALESCE(?,markdown),categories=COALESCE(?,categories),tags=COALESCE(?,tags),cover_image=COALESCE(?,cover_image),status=COALESCE(?,status),visibility=COALESCE(?,visibility),featured=COALESCE(?,featured),published_at=CASE WHEN ?='published' THEN COALESCE(published_at,?) WHEN ?='draft' THEN NULL ELSE published_at END,updated_at=? WHERE id=?",
    ).bind(
      typeof body.title === 'string' ? body.title.slice(0, 180) : null,
      slug,
      typeof body.excerpt === 'string' ? body.excerpt.slice(0, 500) : null,
      typeof body.markdown === 'string' ? body.markdown.slice(0, 500_000) : null,
      categories,
      tags,
      typeof body.coverImage === 'string' ? body.coverImage.trim().slice(0, 2000) : null,
      status ?? null,
      visibility ?? null,
      typeof body.featured === 'boolean' ? (body.featured ? 1 : 0) : null,
      status ?? null,
      now,
      status ?? null,
      now,
      id,
    ).run()
    return json({ updated: true, slug })
  }

  const achievementEntriesMatch = url.pathname.match(/^\/api\/achievement-books\/([^/]+)\/entries$/)
  if (achievementEntriesMatch) {
    const bookId = achievementEntriesMatch[1]
    if (method === 'GET') {
      const admin = await getAdmin(request, env)
      const rows = await env.DB.prepare(admin
        ? 'SELECT * FROM achievements WHERE book_id=? ORDER BY position,created_at'
        : "SELECT * FROM achievements WHERE book_id=? AND visibility='public' ORDER BY position,created_at")
        .bind(bookId).all()
      return json({ achievements: rows.results })
    }
    if (method === 'POST') {
      if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error:'Forbidden' },403)
      let body: Record<string, unknown>
      try { body = await request.json() as Record<string, unknown> } catch { return json({ error:'Invalid JSON' },400) }
      try {
        const title = validateString(body.title, 'Achievement name', 180)
        const description = typeof body.description === 'string' ? body.description.slice(0,5000) : ''
        const parentId = typeof body.parentId === 'string' && body.parentId ? body.parentId : null
        const book = await env.DB.prepare('SELECT id FROM achievement_books WHERE id=?').bind(bookId).first()
        if (!book) return json({ error:'Achievement book not found' },404)
        if (parentId) {
          const parent = await env.DB.prepare('SELECT id FROM achievements WHERE id=? AND book_id=?').bind(parentId,bookId).first()
          if (!parent) return json({ error:'Parent achievement not found in this book' },400)
        }
        const isCompleted = body.isCompleted === true
        const completedAt = parseCompletionDate(body.completedAt)
        const icon = typeof body.icon === 'string' && body.icon.trim() ? body.icon.trim().slice(0,32) : null
        const externalUrl = validateExternalUrl(body.externalUrl)
        const visibility = body.visibility === 'public' ? 'public' : 'private'
        const positionResult = await env.DB.prepare('SELECT COALESCE(MAX(position),0)+1 AS position FROM achievements WHERE book_id=? AND parent_id IS ?').bind(bookId,parentId).first<{position:number}>()
        const position = positionResult?.position ?? 1
        const id = crypto.randomUUID()
        await env.DB.prepare('INSERT INTO achievements (id,book_id,parent_id,name,description,achieved_at,is_completed,completed_at,icon,external_url,visibility,position,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
          .bind(id,bookId,parentId,title,description,completedAt,Number(isCompleted),completedAt,icon,externalUrl,visibility,position,now,now).run()
        return json({ id,bookId,parentId,title,description,isCompleted,completedAt,icon,externalUrl,visibility,position,createdAt:now,updatedAt:now },201)
      } catch (error) {
        return json({ error:error instanceof Error ? error.message : 'Invalid input' },400)
      }
    }
    return json({ error:'Method not allowed' },405)
  }

  const achievementBookMatch = url.pathname.match(/^\/api\/achievement-books(?:\/([^/]+))?$/)
  if (achievementBookMatch) {
    const bookId = achievementBookMatch[1]
    const admin = await getAdmin(request, env)
    if (method === 'GET' && !bookId) {
      const rows = await env.DB.prepare(admin
        ? 'SELECT * FROM achievement_books ORDER BY is_archived,is_pinned DESC,position,title COLLATE NOCASE'
        : "SELECT b.* FROM achievement_books b WHERE EXISTS (SELECT 1 FROM achievements a WHERE a.book_id=b.id AND a.visibility='public') ORDER BY b.is_archived,b.is_pinned DESC,b.position,b.title COLLATE NOCASE")
        .all()
      return json({ books:rows.results })
    }
    if (!admin) return json({ error:'Unauthorized' },401)
    if (method === 'POST' && !bookId) {
      if (!requireSameOrigin(request) || !requireCsrf(request)) return json({ error:'Forbidden' },403)
      let body: Record<string, unknown>
      try { body = await request.json() as Record<string, unknown> } catch { return json({ error:'Invalid JSON' },400) }
      try {
        const title = validateString(body.title,'Book name',160)
        const description = typeof body.description === 'string' ? body.description.slice(0,3000) : ''
        const count = await env.DB.prepare('SELECT COALESCE(MAX(position),0)+1 AS position FROM achievement_books').first<{position:number}>()
        const id = crypto.randomUUID()
        const position = count?.position ?? 1
        await env.DB.prepare('INSERT INTO achievement_books (id,title,description,is_pinned,is_archived,position,created_at,updated_at) VALUES (?,?,?,0,0,?,?,?)')
          .bind(id,title,description,position,now,now).run()
        return json({ id,title,description,isPinned:false,isArchived:false,position,createdAt:now,updatedAt:now },201)
      } catch (error) {
        return json({ error:error instanceof Error ? error.message : 'Invalid input' },400)
      }
    }
    if (method === 'GET' && bookId) {
      const book = await env.DB.prepare('SELECT * FROM achievement_books WHERE id=?').bind(bookId).first()
      return book ? json({ book }) : json({ error:'Achievement book not found' },404)
    }
    if (method === 'PUT' && bookId) {
      if (!requireSameOrigin(request) || !requireCsrf(request)) return json({ error:'Forbidden' },403)
      let body: Record<string, unknown>
      try { body = await request.json() as Record<string, unknown> } catch { return json({ error:'Invalid JSON' },400) }
      try {
        const title = typeof body.title === 'string' ? validateString(body.title,'Book name',160) : null
        const descriptionPresent = Object.hasOwn(body,'description')
        const description = typeof body.description === 'string' ? body.description.slice(0,3000) : ''
        const pinned = typeof body.isPinned === 'boolean' ? Number(body.isPinned) : null
        const archived = typeof body.isArchived === 'boolean' ? Number(body.isArchived) : null
        const result = await env.DB.prepare('UPDATE achievement_books SET title=COALESCE(?,title),description=CASE WHEN ?=1 THEN ? ELSE description END,is_pinned=COALESCE(?,is_pinned),is_archived=COALESCE(?,is_archived),updated_at=? WHERE id=?')
          .bind(title,Number(descriptionPresent),description,pinned,archived,now,bookId).run()
        return result.meta.changes ? json({ updated:true }) : json({ error:'Achievement book not found' },404)
      } catch (error) {
        return json({ error:error instanceof Error ? error.message : 'Invalid input' },400)
      }
    }
    if (method === 'DELETE' && bookId) {
      if (!requireSameOrigin(request) || !requireCsrf(request)) return json({ error:'Forbidden' },403)
      const result = await env.DB.prepare('DELETE FROM achievement_books WHERE id=?').bind(bookId).run()
      if (!result.meta.changes) return json({ error:'Achievement book not found' },404)
      await env.DB.prepare('DELETE FROM achievements WHERE book_id=?').bind(bookId).run()
      return json({ deleted:true })
    }
    return json({ error:'Method not allowed' },405)
  }

  const achievementMatch = url.pathname.match(/^\/api\/achievements\/([^/]+)$/)
  if (achievementMatch && ['PUT','DELETE'].includes(method)) {
    if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error:'Forbidden' },403)
    const id = achievementMatch[1]
    if (method === 'DELETE') {
      await env.DB.prepare('WITH RECURSIVE descendants(id) AS (SELECT id FROM achievements WHERE id=? UNION ALL SELECT child.id FROM achievements child JOIN descendants parent ON child.parent_id=parent.id) DELETE FROM achievements WHERE id IN (SELECT id FROM descendants)')
        .bind(id).run()
      return json({ deleted:true })
    }
    let body: Record<string, unknown>
    try { body = await request.json() as Record<string, unknown> } catch { return json({ error:'Invalid JSON' },400) }
    try {
      const title = typeof body.title === 'string' ? validateString(body.title,'Achievement name',180) : null
      const descriptionPresent = Object.hasOwn(body,'description')
      const description = typeof body.description === 'string' ? body.description.slice(0,5000) : ''
      const completedPresent = typeof body.isCompleted === 'boolean'
      const completed = completedPresent ? Number(body.isCompleted) : null
      const datePresent = Object.hasOwn(body,'completedAt')
      const completedAt = datePresent ? parseCompletionDate(body.completedAt) : null
      const iconPresent = Object.hasOwn(body,'icon')
      const icon = typeof body.icon === 'string' && body.icon.trim() ? body.icon.trim().slice(0,32) : null
      const externalUrlPresent = Object.hasOwn(body,'externalUrl')
      const externalUrl = externalUrlPresent ? validateExternalUrl(body.externalUrl) : null
      const visibility = body.visibility === 'public' ? 'public' : body.visibility === 'private' ? 'private' : null
      const result = await env.DB.prepare('UPDATE achievements SET name=COALESCE(?,name),description=CASE WHEN ?=1 THEN ? ELSE description END,is_completed=COALESCE(?,is_completed),completed_at=CASE WHEN ?=1 THEN ? ELSE completed_at END,achieved_at=CASE WHEN ?=1 THEN ? ELSE achieved_at END,icon=CASE WHEN ?=1 THEN ? ELSE icon END,external_url=CASE WHEN ?=1 THEN ? ELSE external_url END,visibility=COALESCE(?,visibility),updated_at=? WHERE id=?')
        .bind(title,Number(descriptionPresent),description,completed,Number(datePresent),completedAt,Number(datePresent),completedAt,Number(iconPresent),icon,Number(externalUrlPresent),externalUrl,visibility,now,id).run()
      return result.meta.changes ? json({ updated:true }) : json({ error:'Achievement not found' },404)
    } catch (error) {
      return json({ error:error instanceof Error ? error.message : 'Invalid input' },400)
    }
  }

  if (url.pathname === '/api/achievements' && method === 'GET') {
    await env.DB.exec(`CREATE TABLE IF NOT EXISTS achievements (id TEXT PRIMARY KEY,parent_id TEXT,name TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',achieved_at INTEGER,image_url TEXT,visibility TEXT NOT NULL DEFAULT 'private',position INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL);`)
    const admin = await getAdmin(request, env)
    if (admin) return json({ achievements: await db.select().from(achievements) })
    return json({ achievements: await db.select().from(achievements).where(eq(achievements.visibility, 'public')) })
  }

  if (url.pathname === '/api/achievements' && method === 'POST') {
    if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
    await env.DB.exec(`CREATE TABLE IF NOT EXISTS achievements (id TEXT PRIMARY KEY,parent_id TEXT,name TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',achieved_at INTEGER,image_url TEXT,visibility TEXT NOT NULL DEFAULT 'private',position INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL);`)
    let body: Record<string, unknown>
    try { body = await request.json() as Record<string, unknown> } catch { return json({ error: 'Invalid JSON' }, 400) }
    try {
      const name = validateString(body.name, 'Name', 180)
      let bookId = typeof body.bookId === 'string' ? body.bookId : ''
      if (bookId) {
        const book = await env.DB.prepare('SELECT id FROM achievement_books WHERE id=?').bind(bookId).first()
        if (!book) return json({ error:'Achievement book not found' },404)
      } else {
        const legacyBook = await env.DB.prepare('SELECT id FROM achievement_books ORDER BY position LIMIT 1').first<{ id:string }>()
        bookId = legacyBook?.id ?? 'achievements-default'
        if (!legacyBook) await env.DB.prepare('INSERT INTO achievement_books (id,title,description,created_at,updated_at) VALUES (?,?,?,?,?)').bind(bookId,'Achievements','',now,now).run()
      }
      const id = crypto.randomUUID()
      await env.DB.prepare(
        'INSERT INTO achievements (id,book_id,parent_id,name,description,visibility,position,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)',
      ).bind(id,bookId,typeof body.parentId === 'string' ? body.parentId : null,name,typeof body.description === 'string' ? body.description.slice(0,5000) : '',body.visibility === 'public' ? 'public' : 'private',0,now,now).run()
      return json({ id, name }, 201)
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : 'Invalid input' }, 400)
    }
  }

  if (url.pathname.startsWith('/api/achievements/') && method === 'DELETE') {
    if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
    const id = url.pathname.split('/').pop()
    await env.DB.prepare('DELETE FROM achievements WHERE id=? OR parent_id=?').bind(id, id).run()
    return json({ deleted: true })
  }

  if (url.pathname === '/api/shopping/items' && method === 'GET') {
    if (!await getAdmin(request, env)) return json({ error: 'Unauthorized' }, 401)
    await ensureWorkspaceSchema(env, now)
    const sectionId = url.searchParams.get('sectionId')
    const rows = sectionId
      ? await env.DB.prepare('SELECT * FROM shopping_items WHERE section_id=? ORDER BY created_at DESC').bind(sectionId).all()
      : await env.DB.prepare('SELECT * FROM shopping_items ORDER BY created_at DESC').all()
    return json({ items: rows.results })
  }

  if (url.pathname === '/api/shopping/items' && method === 'POST') {
    if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
    await ensureWorkspaceSchema(env, now)
    let body: Record<string, unknown>
    try { body = await request.json() as Record<string, unknown> } catch { return json({ error: 'Invalid JSON' }, 400) }
    try {
      const name = validateString(body.name, 'Name', 180)
      const sectionId = typeof body.sectionId === 'string' ? body.sectionId : 'shopping-default'
      const section = await env.DB.prepare("SELECT id FROM workspace_sections WHERE id=? AND feature='shopping'").bind(sectionId).first()
      if (!section) return json({ error:'Select a valid section' },400)
      const id = crypto.randomUUID()
      await env.DB.prepare(
        'INSERT INTO shopping_items (id,name,description,currency,category,priority,status,created_at,updated_at,section_id) VALUES (?,?,?,?,?,?,?,?,?,?)',
      ).bind(id, name, typeof body.description === 'string' ? body.description.slice(0, 3000) : '', typeof body.currency === 'string' ? body.currency.slice(0, 8) : 'USD', typeof body.category === 'string' ? body.category.slice(0, 80) : '', typeof body.priority === 'string' ? body.priority : 'normal', typeof body.status === 'string' ? body.status : 'wishlist', now, now,sectionId).run()
      return json({ id, name }, 201)
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : 'Invalid input' }, 400)
    }
  }

  if (url.pathname.startsWith('/api/shopping/items/') && method === 'DELETE') {
    if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
    const id = url.pathname.split('/').pop()
    await env.DB.prepare('DELETE FROM shopping_items WHERE id=?').bind(id).run()
    return json({ deleted: true })
  }

  if (url.pathname === '/api/goals' && method === 'GET') {
    if (!await getAdmin(request, env)) return json({ error: 'Unauthorized' }, 401)
    await ensureWorkspaceSchema(env, now)
    const sectionId = url.searchParams.get('sectionId')
    const rows = sectionId
      ? await env.DB.prepare('SELECT * FROM goals WHERE section_id=? ORDER BY position').bind(sectionId).all()
      : await env.DB.prepare('SELECT * FROM goals ORDER BY position').all()
    return json({ goals: rows.results })
  }

  if (url.pathname === '/api/goals' && method === 'POST') {
    if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
    await ensureWorkspaceSchema(env, now)
    let body: Record<string, unknown>
    try { body = await request.json() as Record<string, unknown> } catch { return json({ error: 'Invalid JSON' }, 400) }
    try {
      const title = validateString(body.title, 'Title', 180)
      const sectionId = typeof body.sectionId === 'string' ? body.sectionId : 'goals-default'
      const section = await env.DB.prepare("SELECT id FROM workspace_sections WHERE id=? AND feature='goals'").bind(sectionId).first()
      if (!section) return json({ error:'Select a valid section' },400)
      const id = crypto.randomUUID()
      await env.DB.prepare(
        'INSERT INTO goals (id,parent_id,title,description,category,status,position,created_at,updated_at,section_id) VALUES (?,?,?,?,?,?,?,?,?,?)',
      ).bind(id, typeof body.parentId === 'string' ? body.parentId : null, title, typeof body.description === 'string' ? body.description.slice(0, 5000) : '', typeof body.category === 'string' ? body.category.slice(0, 80) : '', typeof body.status === 'string' ? body.status : 'active', 0, now, now,sectionId).run()
      return json({ id, title }, 201)
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : 'Invalid input' }, 400)
    }
  }

  if (url.pathname.startsWith('/api/goals/') && method === 'DELETE') {
    if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
    const id = url.pathname.split('/').pop()
    await env.DB.prepare('DELETE FROM goals WHERE id=? OR parent_id=?').bind(id, id).run()
    return json({ deleted: true })
  }

  if (url.pathname === '/api/notebook/notes' && method === 'GET') {
    if (!await getAdmin(request, env)) return json({ error: 'Unauthorized' }, 401)
    await ensureWorkspaceSchema(env, now)
    const notebookId = url.searchParams.get('notebookId')
    const rows = notebookId
      ? await env.DB.prepare('SELECT * FROM notebook_notes WHERE archived=0 AND notebook_id=? ORDER BY updated_at DESC').bind(notebookId).all()
      : await env.DB.prepare('SELECT * FROM notebook_notes WHERE archived = 0 ORDER BY updated_at DESC').all()
    return json({ notes: rows.results })
  }

  if (url.pathname === '/api/notebook/notes' && method === 'POST') {
    if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
    await ensureWorkspaceSchema(env, now)
    let body: Record<string, unknown>
    try { body = await request.json() as Record<string, unknown> } catch { return json({ error: 'Invalid JSON' }, 400) }
    try {
      const title = validateString(body.title, 'Title', 180)
      const notebookId = typeof body.notebookId === 'string' ? body.notebookId : 'notebook-default'
      const notebook = await env.DB.prepare("SELECT id FROM workspace_sections WHERE id=? AND feature='notebook'").bind(notebookId).first()
      if (!notebook) return json({ error:'Select a valid notebook' },400)
      const id = crypto.randomUUID()
      await env.DB.prepare(
        'INSERT INTO notebook_notes (id,notebook_id,folder_id,title,markdown,tags,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)',
      ).bind(id, notebookId, typeof body.folderId === 'string' ? body.folderId : null, title, typeof body.markdown === 'string' ? body.markdown.slice(0, 500_000) : '', JSON.stringify(Array.isArray(body.tags) ? body.tags.slice(0, 30) : []), now, now).run()
      return json({ id, title }, 201)
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : 'Invalid input' }, 400)
    }
  }

  if (url.pathname.startsWith('/api/notebook/notes/') && method === 'DELETE') {
    if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
    const id = url.pathname.split('/').pop()
    await env.DB.prepare('DELETE FROM notebook_notes WHERE id=?').bind(id).run()
    return json({ deleted: true })
  }

  if (url.pathname === '/api/files/upload' && method === 'POST') {
    if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
    const allowed = new Map([
      ['.md', 'text/markdown'], ['.txt', 'text/plain'], ['.pdf', 'application/pdf'],
      ['.png', 'image/png'], ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'],
      ['.webp', 'image/webp'], ['.json', 'application/json'], ['.csv', 'text/csv'],
    ])
    const form = await request.formData()
    const file = form.get('file')
    if (!(file instanceof File)) return json({ error: 'File is required' }, 400)
    const dot = file.name.lastIndexOf('.')
    const extension = dot >= 0 ? file.name.slice(dot).toLowerCase() : ''
    const expectedType = allowed.get(extension)
    if (!expectedType) return json({ error: 'Unsupported file type' }, 400)
    if (file.size > maxD1FileBytes) return json({ error: 'Files stored in D1 must be 1.9 MB or smaller' }, 413)
    if (file.type && file.type !== 'application/octet-stream' && file.type !== expectedType) return json({ error: 'Invalid MIME type' }, 400)
    await env.DB.exec(`CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY,folder_id TEXT,name TEXT NOT NULL,object_key TEXT NOT NULL,mime_type TEXT NOT NULL,size INTEGER NOT NULL,visibility TEXT NOT NULL DEFAULT 'private',created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL);`)
    await ensureFileContentSchema(env)
    const id = crypto.randomUUID()
    const content = new Uint8Array(await file.arrayBuffer())
    await env.DB.batch([
      env.DB.prepare('INSERT INTO files (id,name,object_key,mime_type,size,visibility,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)')
        .bind(id,file.name.slice(0,255),'',expectedType,file.size,'private',now,now),
      env.DB.prepare('INSERT INTO file_contents (file_id,content) VALUES (?,?)').bind(id,content),
    ])
    return json({ id, name: file.name }, 201)
  }

  if (url.pathname === '/api/files' && method === 'GET') {
    if (!await getAdmin(request, env)) return json({ error: 'Unauthorized' }, 401)
    await env.DB.exec(`CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY,folder_id TEXT,name TEXT NOT NULL,object_key TEXT NOT NULL,mime_type TEXT NOT NULL,size INTEGER NOT NULL,visibility TEXT NOT NULL DEFAULT 'private',created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL);`)
    await ensureFileContentSchema(env)
    const rows = await env.DB.prepare('SELECT id,name,mime_type,size,visibility,created_at FROM files ORDER BY created_at DESC').all()
    return json({ files: rows.results })
  }

  if (url.pathname.startsWith('/api/files/') && method === 'GET') {
    if (!await getAdmin(request, env)) return json({ error: 'Unauthorized' }, 401)
    const id = url.pathname.split('/').pop()
    await ensureFileContentSchema(env)
    const row = await env.DB.prepare('SELECT f.name,f.mime_type,fc.content FROM files f JOIN file_contents fc ON fc.file_id=f.id WHERE f.id=?')
      .bind(id).first<{ name: string; mime_type: string; content: ArrayBuffer }>()
    if (!row) return json({ error: 'Not found' }, 404)
    return new Response(row.content, {
      headers: {
        'content-type': row.mime_type,
        'content-disposition': `attachment; filename="${row.name.replaceAll('"', '')}"`,
        'content-length': String(row.content.byteLength),
        'cache-control': 'private, no-store',
      },
    })
  }

  if (url.pathname.startsWith('/api/files/') && method === 'DELETE') {
    if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
    const id = url.pathname.split('/').pop()
    await env.DB.batch([
      env.DB.prepare('DELETE FROM file_contents WHERE file_id=?').bind(id),
      env.DB.prepare('DELETE FROM files WHERE id=?').bind(id),
    ])
    return json({ deleted: true })
  }

  if (url.pathname === '/api/todo/lists' && method === 'GET') {
    if (!await getAdmin(request, env)) return json({ error: 'Unauthorized' }, 401)
    await ensureWorkspaceSchema(env, now)
    return json({ lists: await db.select().from(todoLists).orderBy(todoLists.position) })
  }

  if (url.pathname === '/api/todo/lists' && method === 'POST') {
    if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
    await ensureWorkspaceSchema(env, now)
    const count = await env.DB.prepare('SELECT COUNT(*) AS count FROM todo_lists').first<{ count: number }>()
    let body: { name?: unknown }
    try { body = await request.json() as { name?: unknown } } catch { return json({ error: 'Invalid JSON' }, 400) }
    try {
      const name = validateString(body.name, 'Name', 120)
      const id = crypto.randomUUID()
      await db.insert(todoLists).values({ id, name, position: Number(count?.count ?? 0), createdAt: now, updatedAt: now })
      await env.DB.prepare("INSERT INTO workspace_sections (id,feature,name,position,created_at,updated_at) VALUES (?,'todo',?,?,?,?)").bind(id,name,Number(count?.count ?? 0),now,now).run()
      return json({ id, name }, 201)
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : 'Invalid input' }, 400)
    }
  }

  if (url.pathname.match(/^\/api\/todo\/lists\/[^/]+\/tasks$/) && method === 'GET') {
    if (!await getAdmin(request, env)) return json({ error: 'Unauthorized' }, 401)
    await env.DB.exec(`CREATE TABLE IF NOT EXISTS todo_tasks (id TEXT PRIMARY KEY,list_id TEXT NOT NULL,parent_id TEXT,title TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',priority TEXT NOT NULL DEFAULT 'normal',due_at INTEGER,status TEXT NOT NULL DEFAULT 'pending',position INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL);`)
    const listId = url.pathname.split('/')[4]
    const rows = await env.DB.prepare('SELECT * FROM todo_tasks WHERE list_id = ? ORDER BY position').bind(listId).all()
    return json({ tasks: rows.results })
  }

  if (url.pathname.match(/^\/api\/todo\/lists\/[^/]+\/tasks$/) && method === 'POST') {
    if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
    const listId = url.pathname.split('/')[4]
    let body: Record<string, unknown>
    try { body = await request.json() as Record<string, unknown> } catch { return json({ error: 'Invalid JSON' }, 400) }
    try {
      const title = validateString(body.title, 'Title', 240)
      const description = typeof body.description === 'string' ? body.description.slice(0, 5000) : ''
      const priority = ['low', 'normal', 'high', 'urgent'].includes(String(body.priority)) ? String(body.priority) : 'normal'
      const status = ['pending', 'in_progress', 'completed', 'archived'].includes(String(body.status)) ? String(body.status) : 'pending'
      const id = crypto.randomUUID()
      await env.DB.prepare(
        'INSERT INTO todo_tasks (id,list_id,parent_id,title,description,priority,status,position,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      ).bind(id, listId, typeof body.parentId === 'string' ? body.parentId : null, title, description, priority, status, 0, now, now).run()
      return json({ id, title }, 201)
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : 'Invalid input' }, 400)
    }
  }

  if (url.pathname.startsWith('/api/todo/lists/') && method === 'DELETE') {
    if (!await getAdmin(request, env) || !requireSameOrigin(request) || !requireCsrf(request)) return json({ error: 'Forbidden' }, 403)
    const id = url.pathname.split('/').pop()
    if (!id) return json({ error: 'Invalid list id' }, 400)
    await db.batch([
      db.delete(todoTasks).where(eq(todoTasks.listId, id)),
      db.delete(todoLists).where(eq(todoLists.id, id)),
    ])
    await env.DB.prepare("DELETE FROM workspace_sections WHERE id=? AND feature='todo'").bind(id).run()
    return json({ deleted: true })
  }

  if (url.pathname === '/api/health') return json({ ok: true })
  return json({ error: 'Not found' }, 404)
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname.startsWith('/api/')) {
      try {
        const response = await handleApi(request, env)
        return new Response(response.body, { status: response.status, headers: secureHeaders(response.headers) })
      } catch (error) {
        console.error(error)
        return json({ error: 'Internal server error' }, 500)
      }
    }
    if (url.pathname === '/rss.xml') {
      await env.DB.exec(`CREATE TABLE IF NOT EXISTS blog_posts (id TEXT PRIMARY KEY,title TEXT NOT NULL,slug TEXT NOT NULL UNIQUE,excerpt TEXT NOT NULL DEFAULT '',markdown TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'draft',visibility TEXT NOT NULL DEFAULT 'private',featured INTEGER NOT NULL DEFAULT 0,cover_image TEXT,published_at INTEGER,updated_at INTEGER NOT NULL,created_at INTEGER NOT NULL);`)
      await env.DB.exec(`CREATE TABLE IF NOT EXISTS owner_profile (id TEXT PRIMARY KEY,display_name TEXT NOT NULL,country TEXT NOT NULL DEFAULT 'Vietnam',primary_field TEXT NOT NULL DEFAULT 'Computer Science',introduction TEXT NOT NULL,long_term_direction TEXT NOT NULL DEFAULT '',updated_at INTEGER NOT NULL);`)
      const profile = await env.DB.prepare('SELECT display_name FROM owner_profile WHERE id=?').bind('owner').first<{ display_name: string }>()
      const db = drizzle(env.DB)
      const posts = await db.select().from(blogPosts).where(and(eq(blogPosts.status, 'published'), eq(blogPosts.visibility, 'public')))
      const escapeXml = (value: string) => value
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&apos;')
      const origin = url.origin
      const items = posts.map((post) => {
        const published = post.publishedAt ? new Date(post.publishedAt * 1000).toUTCString() : new Date(post.createdAt * 1000).toUTCString()
        const link = `${origin}/blog/${encodeURIComponent(post.slug)}`
        return `<item><title>${escapeXml(post.title)}</title><link>${escapeXml(link)}</link><guid isPermaLink="true">${escapeXml(link)}</guid><pubDate>${published}</pubDate><description>${escapeXml(post.excerpt)}</description></item>`
      }).join('')
      const ownerName = profile?.display_name ?? 'Trí Dũng'
      const rss = `<?xml version="1.0" encoding="UTF-8" ?><rss version="2.0"><channel><title>${escapeXml(ownerName)} — Researcher OS</title><link>${origin}</link><description>Personal notes and technical writing by ${escapeXml(ownerName)}.</description><language>en-us</language><lastBuildDate>${new Date().toUTCString()}</lastBuildDate>${items}</channel></rss>`
      return new Response(rss, {
        headers: { 'content-type': 'application/rss+xml; charset=utf-8', 'cache-control': 'public, max-age=300' },
      })
    }
    return env.ASSETS.fetch(request)
  },
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil((async () => {
      await env.DB.exec(`CREATE TABLE IF NOT EXISTS feed_sources (id TEXT PRIMARY KEY,title TEXT NOT NULL,feed_url TEXT NOT NULL UNIQUE,site_url TEXT,description TEXT NOT NULL DEFAULT '',category_id TEXT,feed_type TEXT NOT NULL DEFAULT 'unknown',enabled INTEGER NOT NULL DEFAULT 1,refresh_interval INTEGER NOT NULL DEFAULT 3600,last_fetched_at INTEGER,last_successful_fetch_at INTEGER,last_error TEXT,article_count INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL);CREATE TABLE IF NOT EXISTS feed_articles (id TEXT PRIMARY KEY,source_id TEXT NOT NULL,guid TEXT NOT NULL,title TEXT NOT NULL,url TEXT NOT NULL DEFAULT '',author TEXT NOT NULL DEFAULT '',description TEXT NOT NULL DEFAULT '',content TEXT NOT NULL DEFAULT '',published_at INTEGER,updated_at INTEGER,fetched_at INTEGER NOT NULL,content_hash TEXT NOT NULL DEFAULT '',cve_id TEXT,cvss_score TEXT,severity TEXT,cwe TEXT,doi TEXT,arxiv_id TEXT,conference TEXT,keywords TEXT NOT NULL DEFAULT '[]',UNIQUE(source_id,guid));`)
      await ensureRssMediaSchema(env)
      const now = Math.floor(Date.now()/1000)
      const rows = await env.DB.prepare('SELECT id,feed_url FROM feed_sources WHERE enabled=1 AND (last_fetched_at IS NULL OR last_fetched_at < ?) LIMIT 20').bind(now-900).all<{id:string;feed_url:string}>()
      for (const source of rows.results) {
        try {
          const feedUrl = validateFeedUrl(source.feed_url)
          const parsedFeed = await fetchParsedFeed(feedUrl)
          for (const item of parsedFeed.entries.slice(0,500)) {
            const title = xmlText(item.title).trim()
            if (!title) continue
            const guid = xmlText(item.guid) || xmlText(item.id) || atomLink(item.link) || title
            const url = xmlText(item.link) || atomLink(item.link)
            const description = stripImportedHtml(xmlText(item.description) || xmlText(item.summary) || xmlText(item.content))
            const content = stripImportedHtml(xmlText(item['content:encoded']) || xmlText(item.content) || xmlText(item.description))
            const mediaJson = JSON.stringify(extractFeedMedia(item))
            const dateText = xmlText(item.pubDate) || xmlText(item.published) || xmlText(item.date)
            const timestamp = dateText ? Date.parse(dateText) : Number.NaN
            const published = Number.isFinite(timestamp) ? Math.floor(timestamp / 1000) : null
            await env.DB.prepare('INSERT INTO feed_articles (id,source_id,guid,title,url,description,content,published_at,fetched_at,content_hash) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(source_id,guid) DO UPDATE SET title=excluded.title,url=excluded.url,description=excluded.description,content=excluded.content,published_at=excluded.published_at,fetched_at=excluded.fetched_at,content_hash=excluded.content_hash')
              .bind(crypto.randomUUID(),source.id,guid.slice(0,500),title.slice(0,1000),url.slice(0,2000),description.slice(0,100_000),content.slice(0,500_000),published,now,'').run()
            await env.DB.prepare('INSERT INTO feed_article_media (article_id,media_json,updated_at) SELECT id,?,? FROM feed_articles WHERE source_id=? AND guid=? ON CONFLICT(article_id) DO UPDATE SET media_json=excluded.media_json,updated_at=excluded.updated_at')
              .bind(mediaJson,now,source.id,guid.slice(0,500)).run()
          }
          const count = await env.DB.prepare('SELECT COUNT(*) AS count FROM feed_articles WHERE source_id=?').bind(source.id).first<{count:number}>()
          await env.DB.prepare('UPDATE feed_sources SET last_fetched_at=?,last_successful_fetch_at=?,last_error=NULL,article_count=?,feed_type=?,updated_at=? WHERE id=?').bind(now,now,count?.count ?? 0,parsedFeed.feedType,now,source.id).run()
        } catch (error) {
          await env.DB.prepare('UPDATE feed_sources SET last_fetched_at=?,last_error=?,updated_at=? WHERE id=?').bind(now,error instanceof Error ? error.message : 'Refresh failed',now,source.id).run()
        }
      }
    })())
  },
} satisfies ExportedHandler<Env>
