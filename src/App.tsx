import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import {
  Archive,
  Bell,
  BookOpen,
  CalendarDays,
  CheckSquare,
  ChevronRight,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  CircleUserRound,
  Disc3,
  Droplets,
  FileText,
  Folder,
  Goal,
  Home,
  Image as ImageIcon,
  LockKeyhole,
  MapPin,
  Menu,
  Minus,
  Newspaper,
  Pause,
  Play,
  Search,
  Settings,
  Shuffle,
  SkipBack,
  SkipForward,
  ShoppingBasket,
  Square,
  Sun,
  Trophy,
  X,
} from 'lucide-react'
import type { MarkdownMode } from './components/MarkdownDocument'
import { getMarkdownTaskLineIndexes, toggleMarkdownTask } from './lib/markdown-tasks'
import { renderRssBodyMath, renderRssTitleMarkup } from './lib/rss-math'
import './App.css'
import 'katex/dist/katex.min.css'

const MarkdownEditorView = lazy(() => import('./apps/markdown-editor/MarkdownEditorView'))
const MarkdownDocumentEditor = lazy(() => import('./components/MarkdownDocument').then((module) => ({ default: module.MarkdownDocumentEditor })))
const MarkdownDocumentPreview = lazy(() => import('./components/MarkdownDocument').then((module) => ({ default: module.MarkdownDocumentPreview })))
const musicTracks: { title: string; url: string }[] = []
const wallpaperAssets = import.meta.glob<string>('../*.mp4', { eager: true, query: '?url', import: 'default' })
const wallpaperTitleOverrides: Record<string, string> = {
  'blue-archive-arona-wallsflow-com.mp4': 'Arona',
  'honkai-star-rail-firefly-wallsflow-com.mp4': 'Firefly',
  'rin-kyndred-minecraft-snow-night-seamless-loop-wallsflow-com.mp4': 'Rin · Snow Night',
}
const desktopWallpapers = Object.entries(wallpaperAssets).map(([path, url]) => {
  const fileName = path.split('/').pop() ?? path
  const title = wallpaperTitleOverrides[fileName]
    ?? fileName.replace(/\.mp4$/i, '').replace(/-wallsflow-com$/i, '').replace(/-\d+x\d+$/i, '').replace(/[-_]+/g, ' ').replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
  return { title, url }
})
const maxFileUploadBytes = 1_900_000

const DesktopClockContext = createContext(new Date())

function DesktopClockProvider({ children }: { children: ReactNode }) {
  const [clock, setClock] = useState(() => new Date())

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 1_000)
    return () => window.clearInterval(timer)
  }, [])

  return <DesktopClockContext.Provider value={clock}>{children}</DesktopClockContext.Provider>
}

function useDesktopClock() {
  return useContext(DesktopClockContext)
}

function DesktopDateTime() {
  const clock = useDesktopClock()
  return <span className="date-time">{clock.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}<b>{clock.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</b></span>
}

function DesktopHomeClock() {
  const clock = useDesktopClock()
  return <>
    <p className="home-date">{clock.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
    <FlipClock date={clock} />
  </>
}

type AppId =
  | 'home'
  | 'blog'
  | 'rss'
  | 'todo'
  | 'tobuy'
  | 'tomit'
  | 'achievements'
  | 'notebook'
  | 'editor'
  | 'files'
  | 'settings'
  | 'about'
  | 'rssreader'

type OpenWindow = {
  id: AppId
  title: string
  icon: typeof Home
  minimized: boolean
  maximized: boolean
  z: number
}

type DesktopMenuId = 'application' | 'file' | 'edit' | 'view' | 'window' | 'help'

const dockApps: Array<{ id: AppId; title: string; icon: typeof Home }> = [
  { id: 'home', title: 'Home', icon: Home },
  { id: 'blog', title: 'Blog', icon: BookOpen },
  { id: 'rss', title: 'RSS', icon: Archive },
  { id: 'todo', title: 'To-do', icon: CheckSquare },
  { id: 'tobuy', title: 'To-buy', icon: ShoppingBasket },
  { id: 'tomit', title: 'To-MIT', icon: Goal },
  { id: 'achievements', title: 'Achievements', icon: Trophy },
  { id: 'notebook', title: 'Notebook', icon: FileText },
  { id: 'editor', title: 'Markdown Editor', icon: Square },
  { id: 'files', title: 'Files', icon: Folder },
  { id: 'settings', title: 'Settings', icon: Settings },
  { id: 'about', title: 'About Me', icon: CircleUserRound },
  { id: 'rssreader', title: 'RSS Reader', icon: Archive },
]

const moduleCopy: Record<AppId, { eyebrow: string; title: string; body: string }> = {
  home: { eyebrow: 'Workspace', title: 'Good evening', body: 'Your research, writing, goals, and next actions—kept in one quiet place.' },
  blog: { eyebrow: 'Writing', title: 'Personal Blog', body: 'Published essays and drafts will appear here.' },
  rss: { eyebrow: 'Publishing', title: 'RSS Feed', body: 'Public posts are prepared as a clean RSS 2.0 feed.' },
  todo: { eyebrow: 'Productivity', title: 'To-do', body: 'Create lists, nest tasks, and keep priorities visible.' },
  tobuy: { eyebrow: 'Planning', title: 'To-buy', body: 'A deliberate list for planned purchases and wishlists.' },
  tomit: { eyebrow: 'Direction', title: 'To-MIT', body: 'Track meaningful long-term goals and milestones.' },
  achievements: { eyebrow: 'Journal', title: 'Achievements', body: 'A private or public hierarchy of progress worth remembering.' },
  notebook: { eyebrow: 'Knowledge', title: 'Notebook', body: 'Organize notes, tags, folders, and connected ideas.' },
  editor: { eyebrow: 'Markdown', title: 'Markdown Editor', body: 'Edit plain text with a focused preview and file explorer.' },
  files: { eyebrow: 'Storage', title: 'File Manager', body: 'Manage documents and media in organized folders.' },
  settings: { eyebrow: 'System', title: 'Settings', body: 'Appearance, desktop preferences, and administrator access.' },
  about: { eyebrow: 'Identity', title: 'About Me', body: 'A personal introduction to interests, learning, and long-term direction.' },
  rssreader: { eyebrow: 'Research', title: 'RSS Reader', body: 'Personal technology news, security advisories, and research feeds.' },
}

function DesktopShell() {
  const [wallpaperIndex, setWallpaperIndex] = useState(0)
  const [open, setOpen] = useState<OpenWindow[]>([])
  const [compactViewport, setCompactViewport] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 700px)').matches)
  const [topZ, setTopZ] = useState(10)
  const [commandOpen, setCommandOpen] = useState(false)
  const [commandQuery, setCommandQuery] = useState('')
  const [mobileMenu, setMobileMenu] = useState(false)
  const [role, setRole] = useState<'guest' | 'admin'>('guest')
  const [loginOpen, setLoginOpen] = useState(false)
  const [pin, setPin] = useState('')
  const [loginError, setLoginError] = useState('')
  const [authBusy, setAuthBusy] = useState(false)
  const [activeDesktopMenu, setActiveDesktopMenu] = useState<DesktopMenuId | null>(null)
  const [activeTaskbarPanel, setActiveTaskbarPanel] = useState<'music' | 'rss' | 'weather' | null>(null)
  const [wallpaperError, setWallpaperError] = useState('')
  const [dockTooltip, setDockTooltip] = useState<{ title: string; left: number; top: number } | null>(null)
  const [helpOpen, setHelpOpen] = useState(false)
  const menuRootRef = useRef<HTMLDivElement>(null)
  const windowsRef = useRef(open)
  const wallpaperCount = desktopWallpapers.length
  const currentWallpaper = wallpaperCount ? desktopWallpapers[wallpaperIndex % wallpaperCount] : null
  const nextWallpaper = wallpaperCount ? desktopWallpapers[(wallpaperIndex + 1) % wallpaperCount] : null

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 700px)')
    const updateViewport = () => setCompactViewport(mediaQuery.matches)
    mediaQuery.addEventListener('change', updateViewport)
    return () => mediaQuery.removeEventListener('change', updateViewport)
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = 'dark'
  }, [])

  useEffect(() => { windowsRef.current = open }, [open])

  useEffect(() => {
    fetch('/api/me', { credentials: 'same-origin' })
      .then((response) => response.ok ? response.json() : null)
      .then((value: { role?: 'guest' | 'admin' } | null) => {
        if (value?.role) setRole(value.role)
      })
      .catch(() => setRole('guest'))
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setCommandOpen(true)
      }
      if (event.altKey && event.key === 'F4') {
        event.preventDefault()
        const focused = windowsRef.current.reduce<OpenWindow | null>((current, item) =>
          !item.minimized && (!current || item.z > current.z) ? item : current, null)
        if (focused) setOpen((windows) => windows.filter((item) => item.id !== focused.id))
      }
      if (event.key === 'Escape') {
        setCommandOpen(false)
        setMobileMenu(false)
        setActiveTaskbarPanel(null)
        setActiveDesktopMenu(null)
        setHelpOpen(false)
        setLoginOpen(false)
        setPin('')
        setLoginError('')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    if (!activeDesktopMenu) return
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!menuRootRef.current?.contains(event.target as Node)) setActiveDesktopMenu(null)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick)
  }, [activeDesktopMenu])

  const focusWindow = (id: AppId) => {
    setTopZ((value) => value + 1)
    setOpen((windows) => windows.map((item) => item.id === id ? { ...item, z: topZ + 1, minimized: false } : item))
  }

  const openApp = (app: (typeof dockApps)[number]) => {
    const existing = open.find((item) => item.id === app.id)
    if (existing) {
      focusWindow(app.id)
      return
    }
    const nextZ = topZ + 1
    setTopZ(nextZ)
    setOpen((windows) => [...windows, {
      id: app.id,
      title: app.title,
      icon: app.icon,
      minimized: false,
      maximized: false,
      z: nextZ,
    }])
  }

  const closeWindow = (id: AppId) => setOpen((windows) => windows.filter((item) => item.id !== id))

  const minimizeWindow = (id: AppId) => setOpen((windows) => windows.map((item) => item.id === id ? { ...item, minimized: true } : item))

  const toggleMaximize = (id: AppId) => setOpen((windows) => windows.map((item) => item.id === id ? { ...item, maximized: !item.maximized } : item))

  const login = async (event: FormEvent) => {
    event.preventDefault()
    setLoginError('')
    setAuthBusy(true)
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ pin }),
      })
      const value = await response.json() as { role?: 'admin'; error?: string }
      if (!response.ok) {
        setLoginError(value.error ?? 'Login failed')
        return
      }
      setRole('admin')
      setPin('')
      setLoginOpen(false)
    } catch {
      setLoginError('Unable to connect')
    } finally {
      setAuthBusy(false)
    }
  }

  const logout = async () => {
    setLoginError('')
    setAuthBusy(true)
    try {
      const csrf = document.cookie.split('; ').find((item) => item.startsWith('ros_csrf='))?.split('=')[1]
      const response = await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'x-csrf-token': csrf ?? '' },
      })
      if (!response.ok) throw new Error('Unable to sign out. Please try again.')
      setRole('guest')
      setLoginOpen(false)
    } catch (logoutError) {
      setLoginError(logoutError instanceof Error ? logoutError.message : 'Unable to sign out. Please try again.')
    } finally {
      setAuthBusy(false)
    }
  }

  const dismissAccountDialog = () => {
    setLoginOpen(false)
    setPin('')
    setLoginError('')
  }

  const focusedWindow = open.reduce<OpenWindow | null>((current, item) =>
    !item.minimized && (!current || item.z > current.z) ? item : current, null)
  const visibleWindows = open.filter((item) => !item.minimized)
  const tileColumns = compactViewport
    ? 1
    : visibleWindows.length === 3 ? 2 : Math.max(1, Math.ceil(Math.sqrt(visibleWindows.length)))
  const tileRows = Math.max(1, Math.ceil(visibleWindows.length / tileColumns))
  const toggleDesktopMenu = (menu: DesktopMenuId) => setActiveDesktopMenu((current) => current === menu ? null : menu)
  const runEditorCommand = (command: 'undo' | 'redo' | 'find' | 'select-all' | 'save') =>
    window.dispatchEvent(new CustomEvent('researcher:editor-command', { detail: command }))
  const showDockTooltip = (target: HTMLElement, title: string) => {
    const rect = target.getBoundingClientRect()
    setDockTooltip({ title, left: rect.left + rect.width / 2, top: Math.max(8, rect.top - 42) })
  }

  const visibleDockApps = new Set(open.filter((item) => !item.minimized).map((item) => item.id))
  const commandResults = dockApps.filter((app) => app.title.toLowerCase().includes(commandQuery.toLowerCase()))
  const openAppById = (id: AppId) => {
    const app = dockApps.find((candidate) => candidate.id === id)
    if (app) openApp(app)
  }
  const menuItem = (label: string, action: () => void, hint?: string, disabled = false) => (
    <button type="button" className="desktop-menu-item" key={label} disabled={disabled} onClick={() => {
      if (disabled) return
      action()
      setActiveDesktopMenu(null)
    }}>
      <span>{label}</span>{hint && <kbd>{hint}</kbd>}
    </button>
  )
  const menuDivider = <div className="desktop-menu-divider" />

  return (
    <main className="desktop">
      {currentWallpaper && <video
        key={currentWallpaper.url}
        className="desktop-wallpaper"
        src={currentWallpaper.url}
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        aria-label={`${currentWallpaper.title} live wallpaper`}
        onCanPlay={(event) => {
          const video = event.currentTarget
          void video.play().then(() => {
            if (video.isConnected) setWallpaperError('')
          }).catch(() => {
            if (video.isConnected) setWallpaperError(`Couldn't play ${currentWallpaper.title}. Try another wallpaper.`)
          })
        }}
        onError={() => setWallpaperError(`Couldn't load ${currentWallpaper.title}. Try another wallpaper.`)}
      />}
      <header className="menu-bar" aria-label="Menu bar">
        <div className="menu-left" ref={menuRootRef}>
          <button className="brand-button" aria-label="Open application menu" aria-expanded={activeDesktopMenu === 'application'} onClick={() => {
            if (window.matchMedia('(max-width: 700px)').matches) setMobileMenu((value) => !value)
            else toggleDesktopMenu('application')
          }}>
            <Menu size={16} />
            <span>Researcher OS</span>
          </button>
          <nav className="desktop-menu" aria-label="Desktop menus">
            {(['file', 'edit', 'view', 'window', 'help'] as const).map((menu) => (
              <button key={menu} aria-expanded={activeDesktopMenu === menu} onClick={() => toggleDesktopMenu(menu)}>
                {menu[0].toUpperCase() + menu.slice(1)}
              </button>
            ))}
          </nav>
          {activeDesktopMenu && <div className="desktop-dropdown" aria-label={`${activeDesktopMenu} commands`}>
            {activeDesktopMenu === 'application' && <>
              <p className="desktop-dropdown-heading">Researcher OS</p>
              {menuItem('Open Home', () => openAppById('home'))}
              {menuItem('Open Settings', () => openAppById('settings'))}
              {menuDivider}
              {menuItem(role === 'admin' ? 'Administrator account…' : 'Sign in…', () => { setLoginError(''); setLoginOpen(true) })}
            </>}
            {activeDesktopMenu === 'file' && <>
              <p className="desktop-dropdown-heading">Open workspace</p>
              {menuItem('Markdown Editor', () => openAppById('editor'))}
              {menuItem('To-do books', () => openAppById('todo'))}
              {menuItem('To-buy books', () => openAppById('tobuy'))}
              {menuItem('To-MIT roadmaps', () => openAppById('tomit'))}
              {menuDivider}
              {menuItem('Save focused document', () => runEditorCommand('save'), 'Ctrl S')}
              {menuItem('Close focused window', () => { if (focusedWindow) closeWindow(focusedWindow.id) }, 'Alt F4', !focusedWindow)}
            </>}
            {activeDesktopMenu === 'edit' && <>
              <p className="desktop-dropdown-heading">Markdown editing</p>
              {menuItem('Undo', () => runEditorCommand('undo'), 'Ctrl Z')}
              {menuItem('Redo', () => runEditorCommand('redo'), 'Ctrl Shift Z')}
              {menuItem('Find in document', () => runEditorCommand('find'), 'Ctrl F')}
              {menuItem('Select all', () => runEditorCommand('select-all'), 'Ctrl A')}
              <p className="desktop-dropdown-note">Applies to the last focused Markdown editor.</p>
            </>}
            {activeDesktopMenu === 'view' && <>
              <p className="desktop-dropdown-heading">Focus</p>
              {menuItem('Dark hacker appearance is active', () => {}, undefined, true)}
              {menuItem('Open command search', () => setCommandOpen(true), 'Ctrl K')}
              {menuItem(focusedWindow?.maximized ? 'Restore focused window' : 'Maximize focused window', () => {
                if (focusedWindow) toggleMaximize(focusedWindow.id)
              }, undefined, !focusedWindow)}
            </>}
            {activeDesktopMenu === 'window' && <>
              <p className="desktop-dropdown-heading">Open applications</p>
              {open.length > 0
                ? open.map((item) => menuItem(`${item.minimized ? 'Restore' : 'Focus'} ${item.title}`, () => openAppById(item.id), focusedWindow?.id === item.id ? 'Active' : undefined))
                : <p className="desktop-dropdown-note">No application windows are open.</p>}
              {menuDivider}
              {menuItem('Minimize all windows', () => setOpen((current) => current.map((item) => ({ ...item, minimized: true }))), undefined, open.length === 0)}
              {menuItem('Restore all windows', () => setOpen((current) => current.map((item) => ({ ...item, minimized: false }))), undefined, open.length === 0)}
              {menuItem('Close all windows', () => setOpen([]), undefined, open.length === 0)}
            </>}
            {activeDesktopMenu === 'help' && <>
              <p className="desktop-dropdown-heading">Guidance</p>
              {menuItem('Keyboard shortcuts', () => setHelpOpen(true))}
              {menuItem('About Me', () => openAppById('about'))}
              {menuItem('Open Home', () => openAppById('home'))}
            </>}
          </div>}
        </div>
        <div className="menu-right">
          <DesktopMusicPlayer
            open={activeTaskbarPanel === 'music'}
            onToggle={() => setActiveTaskbarPanel((panel) => panel === 'music' ? null : 'music')}
          />
          <LandingRssWidget
            role={role}
            open={activeTaskbarPanel === 'rss'}
            onToggle={() => setActiveTaskbarPanel((panel) => panel === 'rss' ? null : 'rss')}
            onOpen={() => { setActiveTaskbarPanel(null); openAppById('rssreader') }}
          />
          <WeatherWidget
            open={activeTaskbarPanel === 'weather'}
            onToggle={() => setActiveTaskbarPanel((panel) => panel === 'weather' ? null : 'weather')}
          />
          <button className="icon-button" aria-label="Search" onClick={() => setCommandOpen(true)}><Search size={16} /></button>
          <button className="icon-button" aria-label="Notifications"><Bell size={16} /></button>
          <DesktopDateTime />
          <button className="account-trigger" aria-label={role === 'admin' ? 'Administrator account' : 'Sign in as administrator'} onClick={() => { setLoginError(''); setLoginOpen(true) }}>
            <CircleUserRound size={16} /><span>{role === 'admin' ? 'Administrator' : 'Sign in'}</span>
          </button>
        </div>
      </header>

      {wallpaperError && <p className="wallpaper-status" role="status">{wallpaperError}</p>}

      {visibleWindows.length === 0 && (
        <section className="desktop-home" aria-label="Researcher OS home">
          <DesktopHomeClock />
        </section>
      )}

      <div
        className="window-stage"
        style={{
          gridTemplateColumns: `repeat(${tileColumns}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${tileRows}, minmax(0, 1fr))`,
        }}
      >
      {visibleWindows.map((item, index) => {
        const copy = moduleCopy[item.id]
        const gridArea = item.maximized
          ? '1 / 1 / -1 / -1'
          : visibleWindows.length === 3
            ? index === 0 ? '1 / 1 / 3 / 2' : index === 1 ? '1 / 2 / 2 / 3' : '2 / 2 / 3 / 3'
            : `${Math.floor(index / tileColumns) + 1} / ${index % tileColumns + 1}`
        return (
          <section
            key={item.id}
            className={`window ${item.maximized ? 'window-maximized' : ''}`}
            style={{ gridArea, zIndex: item.z }}
            onPointerDown={() => focusWindow(item.id)}
            aria-labelledby={`window-title-${item.id}`}
          >
            <header className="window-titlebar">
              <div className="window-controls" aria-label="Window controls">
                <button className="control close" aria-label="Close" onClick={(event) => { event.stopPropagation(); closeWindow(item.id) }}><X size={9} /></button>
                <button className="control minimize" aria-label="Minimize" onClick={(event) => { event.stopPropagation(); minimizeWindow(item.id) }}><Minus size={9} /></button>
                <button className="control maximize" aria-label={item.maximized ? 'Restore' : 'Maximize'} onClick={(event) => { event.stopPropagation(); toggleMaximize(item.id) }}><Square size={8} /></button>
              </div>
              <span id={`window-title-${item.id}`} title={item.title}>{item.title}</span>
            </header>
            <div className="window-body">
              {item.id === 'home' ? (
                <HomeView onOpen={openApp} />
              ) : item.id === 'todo' ? (
                <TodoView role={role} />
              ) : item.id === 'blog' ? (
                <BlogView role={role} />
              ) : item.id === 'editor' ? (
                <Suspense fallback={<div className="module-view"><p className="muted-copy">Loading editor…</p></div>}>
                  <MarkdownEditorView role={role} />
                </Suspense>
              ) : item.id === 'tobuy' ? (
                <BookShelfView role={role} feature="tobuy" title="To-buy" />
              ) : item.id === 'tomit' ? (
                <BookShelfView role={role} feature="tomit" title="To-MIT" />
              ) : item.id === 'achievements' ? (
                <SimpleDataView role={role} kind="achievements" title="Achievements" eyebrow="Journal" endpoint="/api/achievements" nameField="name" />
              ) : item.id === 'notebook' ? (
                <WorkspaceSectionsView role={role} feature="notebook" title="Notebook" itemEndpoint="/api/notebook/notes" sectionLabel="book" itemNameField="title" />
              ) : item.id === 'files' ? (
                <FileView role={role} />
              ) : item.id === 'rss' ? (
                <RssView />
              ) : item.id === 'settings' ? (
                <SettingsView role={role} />
              ) : item.id === 'about' ? (
                <AboutView role={role} />
              ) : item.id === 'rssreader' ? (
                <RssReaderView role={role} />
              ) : (
                <div className="module-view">
                  <div>
                    <p className="eyebrow">{copy.eyebrow}</p>
                    <h2>{copy.title}</h2>
                    <p className="module-description">{copy.body}</p>
                  </div>
                  <div className="empty-state">
                    <item.icon size={28} strokeWidth={1.5} />
                    <p>Ready for data</p>
                    <span>Backend integration will be added in the next phase.</span>
                  </div>
                </div>
              )}
            </div>
          </section>
        )
      })}
      </div>

      <button className="dock-sensor" type="button" aria-label="Reveal application dock" />
      <nav className="dock" aria-label="Applications">
        {dockApps.map((app) => (
          <button
            key={app.id}
            className={`dock-item dock-${app.id}${visibleDockApps.has(app.id) ? ' active' : ''}`}
            onClick={(event) => { showDockTooltip(event.currentTarget, app.title); openApp(app) }}
            aria-label={app.title}
            title={app.title}
            onPointerEnter={(event) => showDockTooltip(event.currentTarget, app.title)}
            onPointerLeave={() => setDockTooltip(null)}
            onFocus={(event) => showDockTooltip(event.currentTarget, app.title)}
            onBlur={() => setDockTooltip(null)}
            aria-describedby={dockTooltip?.title === app.title ? 'dock-active-tooltip' : undefined}
          >
            <app.icon size={21} strokeWidth={1.6} />
          </button>
        ))}
        <button
          className="dock-item dock-wallpaper"
          onClick={() => wallpaperCount && setWallpaperIndex((index) => (index + 1) % wallpaperCount)}
          aria-label={currentWallpaper ? `Change live wallpaper. Current: ${currentWallpaper.title}` : 'No live wallpaper available'}
          title={nextWallpaper ? `Wallpaper · Next: ${nextWallpaper.title}` : 'No live wallpaper available'}
          disabled={!nextWallpaper}
          onPointerEnter={(event) => showDockTooltip(event.currentTarget, `Wallpaper · Next: ${nextWallpaper?.title ?? 'none'}`)}
          onPointerLeave={() => setDockTooltip(null)}
          onFocus={(event) => showDockTooltip(event.currentTarget, `Wallpaper · Next: ${nextWallpaper?.title ?? 'none'}`)}
          onBlur={() => setDockTooltip(null)}
          aria-describedby={dockTooltip?.title.startsWith('Wallpaper') ? 'dock-active-tooltip' : undefined}
        >
          <ImageIcon size={21} strokeWidth={1.6} />
        </button>
      </nav>
      {dockTooltip && <span id="dock-active-tooltip" className="dock-tooltip" role="tooltip" style={{ left: dockTooltip.left, top: dockTooltip.top }}>{dockTooltip.title}</span>}

      <nav className="mobile-nav" aria-label="Mobile navigation">
        {dockApps.slice(0, 5).map((app) => (
          <button key={app.id} onClick={() => openApp(app)}><app.icon size={19} /><span>{app.title}</span></button>
        ))}
      </nav>

      {commandOpen && (
        <div className="overlay" role="presentation" onMouseDown={() => setCommandOpen(false)}>
          <div className="command-palette" role="dialog" aria-modal="true" aria-label="Command palette" onMouseDown={(event) => event.stopPropagation()}>
            <div className="command-input">
              <Search size={18} />
              <input autoFocus value={commandQuery} onChange={(event) => setCommandQuery(event.target.value)} placeholder="Search applications and commands…" />
              <kbd>Esc</kbd>
            </div>
            <div className="command-results">
              {commandResults.map((app) => (
                <button key={app.id} onClick={() => { openApp(app); setCommandOpen(false); setCommandQuery('') }}>
                  <app.icon size={17} /><span>{app.title}</span><small>Open</small>
                </button>
              ))}
              {commandResults.length === 0 && <p className="no-results">No results for “{commandQuery}”</p>}
            </div>
          </div>
        </div>
      )}

      {loginOpen && (
        <div className="overlay account-overlay" role="presentation" onMouseDown={dismissAccountDialog}>
          <form className="login-dialog" role="dialog" aria-modal="true" aria-labelledby="account-dialog-title" onSubmit={login} onMouseDown={(event) => event.stopPropagation()}>
            <div className="account-dialog-top">
              <div className="login-icon"><LockKeyhole size={19} /></div>
              <button type="button" className="dialog-close" aria-label="Close account dialog" onClick={dismissAccountDialog}><X size={16} /></button>
            </div>
            <p className="eyebrow">{role === 'admin' ? 'Secure session' : 'Private workspace'}</p>
            <h2 id="account-dialog-title">{role === 'admin' ? 'Administrator account' : 'Administrator access'}</h2>
            {role === 'admin' ? (
              <>
                <p>Your private books and editing tools are available in this browser session.</p>
                <div className="account-session-status"><span className="account-status-dot" /> Signed in as administrator</div>
                {loginError && <div className="login-error" role="alert">{loginError}</div>}
                <div className="account-dialog-actions">
                  <button type="button" className="small-control" onClick={dismissAccountDialog}>Close</button>
                  <button type="button" className="primary-button" disabled={authBusy} onClick={() => void logout()}>{authBusy ? 'Signing out…' : 'Sign out'}</button>
                </div>
              </>
            ) : (
              <>
                <p>Sign in to manage private books and workspace content.</p>
                <label className="account-pin-label" htmlFor="administrator-pin">Administrator PIN</label>
                <input id="administrator-pin" autoFocus type="password" inputMode="text" value={pin} onChange={(event) => setPin(event.target.value)} placeholder="Enter your PIN" aria-label="Administrator PIN" />
                {loginError && <div className="login-error" role="alert">{loginError}</div>}
                <div className="account-dialog-actions">
                  <button type="button" className="small-control" onClick={dismissAccountDialog}>Cancel</button>
                  <button type="submit" className="primary-button" disabled={pin.length < 4 || authBusy}>{authBusy ? 'Signing in…' : 'Sign in securely'}</button>
                </div>
              </>
            )}
          </form>
        </div>
      )}

      {helpOpen && (
        <div className="overlay help-overlay" role="presentation" onMouseDown={() => setHelpOpen(false)}>
          <section className="help-dialog" role="dialog" aria-modal="true" aria-labelledby="help-dialog-title" onMouseDown={(event) => event.stopPropagation()}>
            <header><div><p className="eyebrow">Researcher OS</p><h2 id="help-dialog-title">Keyboard shortcuts</h2></div><button type="button" className="dialog-close" aria-label="Close keyboard shortcuts" onClick={() => setHelpOpen(false)}><X size={16} /></button></header>
            <div className="shortcut-list">
              <div><span>Open application search</span><kbd>Ctrl / Cmd + K</kbd></div>
              <div><span>Find in the focused Markdown document</span><kbd>Ctrl / Cmd + F</kbd></div>
              <div><span>Save the focused Markdown document</span><kbd>Ctrl / Cmd + S</kbd></div>
              <div><span>Undo / redo in the Markdown editor</span><kbd>Ctrl / Cmd + Z / Shift + Z</kbd></div>
              <div><span>Close the focused application window</span><kbd>Alt + F4</kbd></div>
              <div><span>Close an open menu or dialog</span><kbd>Esc</kbd></div>
            </div>
            <p className="help-note">Some browser and operating-system shortcuts may take precedence.</p>
            <div className="account-dialog-actions"><button type="button" className="primary-button" onClick={() => setHelpOpen(false)}>Done</button></div>
          </section>
        </div>
      )}

      {mobileMenu && (
        <div className="mobile-menu">
          <div className="mobile-menu-head"><strong>Researcher OS</strong><button onClick={() => setMobileMenu(false)} aria-label="Close menu"><X size={18} /></button></div>
          {dockApps.map((app) => <button key={app.id} onClick={() => { openApp(app); setMobileMenu(false) }}><app.icon size={17} /><span>{app.title}</span></button>)}
        </div>
      )}

    </main>
  )
}

function HomeView({ onOpen }: { onOpen: (app: (typeof dockApps)[number]) => void }) {
  return (
    <div className="home-view">
      <div className="welcome">
        <p className="eyebrow">Today</p>
        <h2>Good evening</h2>
        <p>Keep the important work in view.</p>
      </div>
      <div className="dashboard-grid">
        <button className="dashboard-card wide" onClick={() => onOpen(dockApps[1])}>
          <span className="card-label">Latest</span>
          <strong>Welcome to Researcher OS</strong>
          <p>A personal operating environment for work and ideas.</p>
        </button>
        <button className="dashboard-card" onClick={() => onOpen(dockApps[3])}>
          <CalendarDays size={18} /><span className="card-label">To-do</span><strong>0 tasks</strong>
        </button>
        <button className="dashboard-card" onClick={() => onOpen(dockApps[5])}>
          <Goal size={18} /><span className="card-label">To-MIT</span><strong>0 goals</strong>
        </button>
      </div>
    </div>
  )
}

function TodoView({ role }: { role: 'guest' | 'admin' }) {
  return <BookShelfView role={role} feature="todo" title="To-do" />
}

type BookFeature = 'todo' | 'tobuy' | 'tomit'
type WorkspaceBook = {
  id: string
  feature_type: BookFeature
  title: string
  description: string
  icon: string | null
  content_markdown: string
  is_pinned: number
  is_archived: number
  position: number
  created_at: number
  updated_at: number
}

type BookForm = { title: string; description: string; icon: string }

const getTaskEditorActions = (feature: BookFeature) => [
  { label: '+ Task', insert: '- [ ] ', title: 'Insert a new Markdown task' },
  { label: '+ Subtask', insert: '  - [ ] ', title: 'Insert a nested task' },
  { label: '+ Section', insert: '\n## New section\n\n', title: 'Insert a section heading' },
  feature === 'tobuy'
    ? { label: '+ Compare', insert: '\n| Component / Item | Requirements | Candidate | Price | Status |\n| --- | --- | --- | ---: | --- |\n|  |  |  |  |  |\n', title: 'Insert a component comparison table' }
    : feature === 'tomit'
      ? { label: '+ Roadmap', insert: '\n## Academic objectives\n\n- [ ] Define measurable outcomes\n\n## Foundations\n\n- [ ] Identify prerequisite concepts\n\n## Coursework and projects\n\n- [ ] Plan an implementation or research project\n\n## Review and evidence\n\n- [ ] Define how progress will be evaluated\n\n## References\n\n', title: 'Insert an academic roadmap outline' }
      : { label: '+ Study plan', insert: '\n## Learning objectives\n\n- [ ] Define what to understand\n\n## Core concepts and reading\n\n- [ ] Review foundational material\n\n## Implementation and experiments\n\n- [ ] Build or test a small system\n\n## Evaluation and references\n\n- [ ] Record results and sources\n\n', title: 'Insert a computer science study plan outline' },
]

function BookShelfView({ role, feature, title }: { role: 'guest' | 'admin'; feature: BookFeature; title: string }) {
  const [books, setBooks] = useState<WorkspaceBook[]>([])
  const [openedBook, setOpenedBook] = useState<WorkspaceBook | null>(null)
  const [content, setContent] = useState('')
  const [savedContent, setSavedContent] = useState('')
  const [mode, setMode] = useState<MarkdownMode>('split')
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<'pinned' | 'updated' | 'name'>('pinned')
  const [showArchived, setShowArchived] = useState(false)
  const [bookDialog, setBookDialog] = useState(false)
  const [editingBookId, setEditingBookId] = useState('')
  const [bookForm, setBookForm] = useState<BookForm>({ title: '', description: '', icon: '' })
  const [saving, setSaving] = useState(false)
  const [savedAt, setSavedAt] = useState('')
  const [error, setError] = useState('')
  const savingRef = useRef(false)
  const saveContentRef = useRef<(bookId: string, value: string) => Promise<boolean>>(async () => false)
  const latestRef = useRef<{ bookId: string; content: string }>({ bookId: '', content: '' })
  const endpoint = `/api/workspaces/${feature}/books`

  useEffect(() => { latestRef.current = { bookId: openedBook?.id ?? '', content } }, [openedBook?.id, content])

  const refreshBooks = useCallback(async () => {
    const response = await fetch(endpoint, { credentials: 'same-origin' })
    if (!response.ok) throw new Error('Unable to load books')
    const value = await response.json() as { books?: WorkspaceBook[] }
    setBooks(value.books ?? [])
  }, [endpoint])

  useEffect(() => {
    if (role !== 'admin') return
    refreshBooks().catch((loadError) => setError(loadError instanceof Error ? loadError.message : 'Unable to load books'))
  }, [refreshBooks, role])

  const saveContent = useCallback(async (bookId: string, value: string): Promise<boolean> => {
    if (savingRef.current) return false
    savingRef.current = true
    setSaving(true)
    setError('')
    let succeeded = false
    const csrf = document.cookie.split('; ').find((item) => item.startsWith('ros_csrf='))?.split('=')[1] ?? ''
    try {
      const response = await fetch(`${endpoint}/${bookId}`, {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', 'x-csrf-token': csrf },
        body: JSON.stringify({ contentMarkdown: value }),
      })
      const result = await response.json() as { error?: string }
      if (!response.ok) throw new Error(result.error ?? 'Unable to save this book')
      succeeded = true
      const updatedAt = Math.floor(Date.now() / 1000)
      setSavedContent(value)
      setBooks((current) => current.map((book) => book.id === bookId ? { ...book, content_markdown: value, updated_at: updatedAt } : book))
      setOpenedBook((current) => current?.id === bookId ? { ...current, content_markdown: value, updated_at: updatedAt } : current)
      setSavedAt(new Date().toLocaleTimeString())
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to save this book')
    } finally {
      savingRef.current = false
      setSaving(false)
      const latest = latestRef.current
      if (latest.bookId === bookId && latest.content !== value) {
        window.setTimeout(() => {
          const current = latestRef.current
          if (current.bookId === bookId && current.content !== value) void saveContentRef.current(bookId, current.content)
        }, 100)
      }
    }
    return succeeded
  }, [endpoint])
  useEffect(() => { saveContentRef.current = saveContent }, [saveContent])

  useEffect(() => {
    if (!openedBook || content === savedContent) return
    const timer = window.setTimeout(() => { void saveContentRef.current(openedBook.id, content) }, 1200)
    return () => window.clearTimeout(timer)
  }, [content, openedBook, savedContent])

  const csrf = () => document.cookie.split('; ').find((item) => item.startsWith('ros_csrf='))?.split('=')[1] ?? ''
  const openBook = (book: WorkspaceBook) => {
    setOpenedBook(book)
    setContent(book.content_markdown ?? `# ${book.title}\n\n`)
    setSavedContent(book.content_markdown ?? `# ${book.title}\n\n`)
    setMode('split')
    setSavedAt('')
    setError('')
  }

  const showBookDialog = (book?: WorkspaceBook) => {
    setEditingBookId(book?.id ?? '')
    setBookForm(book
      ? { title: book.title, description: book.description, icon: book.icon ?? '' }
      : { title: '', description: '', icon: '' })
    setBookDialog(true)
    setError('')
  }

  const saveBookDetails = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    const isEditing = Boolean(editingBookId)
    const body = { title: bookForm.title, description: bookForm.description, icon: bookForm.icon }
    const response = await fetch(isEditing ? `${endpoint}/${editingBookId}` : endpoint, {
      method: isEditing ? 'PUT' : 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrf() },
      body: JSON.stringify(body),
    })
    const result = await response.json() as { id?: string; error?: string }
    if (!response.ok) { setError(result.error ?? 'Unable to save book details'); return }
    if (isEditing) {
      setBooks((current) => current.map((book) => book.id === editingBookId ? {
        ...book, title: bookForm.title.trim(), description: bookForm.description, icon: bookForm.icon || null, updated_at: Math.floor(Date.now() / 1000),
      } : book))
      setOpenedBook((current) => current?.id === editingBookId ? {
        ...current, title: bookForm.title.trim(), description: bookForm.description, icon: bookForm.icon || null, updated_at: Math.floor(Date.now() / 1000),
      } : current)
    } else {
      const now = Math.floor(Date.now() / 1000)
      const created: WorkspaceBook = {
        id: result.id ?? '',
        feature_type: feature,
        title: bookForm.title.trim(),
        description: bookForm.description,
        icon: bookForm.icon.trim() || null,
        content_markdown: `# ${bookForm.title.trim()}\n\n`,
        is_pinned: 0,
        is_archived: 0,
        position: books.length,
        created_at: now,
        updated_at: now,
      }
      setBooks((current) => [...current, created])
    }
    setBookDialog(false)
  }

  const updateBookFlag = async (book: WorkspaceBook, patch: { isPinned?: boolean; isArchived?: boolean }) => {
    const response = await fetch(`${endpoint}/${book.id}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrf() },
      body: JSON.stringify(patch),
    })
    const result = await response.json() as { error?: string }
    if (!response.ok) { setError(result.error ?? 'Unable to update book'); return }
    const updated = {
      ...book,
      ...(patch.isPinned !== undefined ? { is_pinned: Number(patch.isPinned) } : {}),
      ...(patch.isArchived !== undefined ? { is_archived: Number(patch.isArchived) } : {}),
      updated_at: Math.floor(Date.now() / 1000),
    }
    setBooks((current) => current.map((item) => item.id === book.id ? updated : item))
    setOpenedBook((current) => current?.id === book.id ? updated : current)
  }

  const deleteBook = async (book: WorkspaceBook) => {
    if (!window.confirm(`Delete “${book.title}” and its Markdown content?`)) return
    const response = await fetch(`${endpoint}/${book.id}`, { method: 'DELETE', credentials: 'same-origin', headers: { 'x-csrf-token': csrf() } })
    const result = await response.json() as { error?: string }
    if (!response.ok) { setError(result.error ?? 'Unable to delete book'); return }
    setBooks((current) => current.filter((item) => item.id !== book.id))
    if (openedBook?.id === book.id) {
      setOpenedBook(null)
      setContent('')
      setSavedContent('')
    }
  }

  const taskLines = useMemo(() => getMarkdownTaskLineIndexes(content), [content])
  const markdownLines = content.split(/\r?\n/)
  const completedTasks = taskLines.filter((lineIndex) => /^\s*(?:[-+*]|\d+[.)])\s+\[[xX]\]/.test(markdownLines[lineIndex] ?? '')).length
  const nestedTasks = taskLines.filter((lineIndex) => /^\s{2,}/.test(markdownLines[lineIndex] ?? '')).length
  const sectionCount = markdownLines.filter((line) => /^#{2,6}\s+/.test(line)).length
  const shelfSummary = useMemo(() => books.reduce((summary, book) => {
    const indexes = getMarkdownTaskLineIndexes(book.content_markdown)
    const lines = book.content_markdown.split(/\r?\n/)
    const completed = indexes.filter((lineIndex) => /^\s*(?:[-+*]|\d+[.)])\s+\[[xX]\]/.test(lines[lineIndex] ?? '')).length
    return { tasks: summary.tasks + indexes.length, completed: summary.completed + completed }
  }, { tasks: 0, completed: 0 }), [books])
  const bookshelfDescription = feature === 'todo'
    ? 'Study plans, systems labs, algorithms, kernel work, and research checklists.'
    : feature === 'tobuy'
      ? 'Track hardware requirements, interface compatibility, candidate parts, prices, and sourcing.'
      : 'Academic milestones for systems, computer science, and computer engineering.'
  const toggleTask = useCallback((taskIndex: number) => setContent((current) => toggleMarkdownTask(current, taskIndex)), [])
  const unsaved = content !== savedContent
  const backToBookshelf = async () => {
    if (!openedBook) return
    if (unsaved && !(await saveContent(openedBook.id, content))) return
    setOpenedBook(null)
    setError('')
  }
  const filteredBooks = books
    .filter((book) => (showArchived || !book.is_archived) && `${book.title} ${book.description}`.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => sort === 'name'
      ? a.title.localeCompare(b.title)
      : sort === 'updated'
        ? b.updated_at - a.updated_at
        : Number(b.is_pinned) - Number(a.is_pinned) || a.position - b.position)

  if (role !== 'admin') {
    return (
      <div className="module-view">
        <p className="eyebrow">{title}</p><h2>{title} Bookshelf</h2>
        <div className="empty-state"><LockKeyhole size={28} /><p>Admin view</p><span>Sign in to manage your private books.</span></div>
      </div>
    )
  }

  return (
    <div className="module-view bookshelf-view">
      {openedBook ? (
        <>
          <header className="book-workspace-header">
            <button type="button" className="small-control" disabled={saving} onClick={() => void backToBookshelf()}>← Back to Bookshelf</button>
            <div className="book-workspace-title">
              <span className="book-icon-large">{openedBook.icon || <BookOpen size={23} />}</span>
              <div><p className="eyebrow">{title} / Book</p><h2>{openedBook.title}</h2><p>{openedBook.description || 'No description'}</p></div>
            </div>
            <div className="book-task-stats">
              <span><strong>{taskLines.length}</strong>Tasks</span>
              <span><strong>{completedTasks}</strong>Completed</span>
              <span><strong>{taskLines.length ? Math.round((completedTasks / taskLines.length) * 100) : 0}%</strong>Progress</span>
              <div className="book-progress"><span style={{ width: `${taskLines.length ? (completedTasks / taskLines.length) * 100 : 0}%` }} /></div>
            </div>
          </header>
          {error && <p className="inline-error" role="alert">{error}</p>}
          <div className="task-authoring-context">
            <div><p className="eyebrow">Technical planning workspace</p><strong>Keep the Markdown document as your source of truth</strong><span>Use headings for topics, <code>- [ ]</code> for work items, nested checkboxes for decomposition, and tables for comparisons or milestones.</span></div>
            <div className="task-authoring-metrics"><span>{sectionCount} sections</span><span>{taskLines.length - nestedTasks} main tasks</span><span>{nestedTasks} subtasks</span><span>{completedTasks} complete</span></div>
          </div>
          <p className="markdown-save-state">{saving ? 'Saving…' : unsaved ? 'Unsaved changes · autosave enabled' : savedAt ? `Saved ${savedAt}` : 'All changes saved · autosave enabled'}</p>
          <MarkdownDocumentEditor
            value={content}
            onChange={setContent}
            mode={mode}
            onModeChange={setMode}
            onSave={() => void saveContent(openedBook.id, content)}
            onTaskToggle={toggleTask}
            actions={getTaskEditorActions(feature)}
          />
          <div className="markdown-form-actions">
            <button type="button" className="primary-button" disabled={!unsaved || saving} onClick={() => void saveContent(openedBook.id, content)}>Save now</button>
            <button type="button" className="small-control" onClick={() => showBookDialog(openedBook)}>Edit book details</button>
          </div>
        </>
      ) : (
        <>
          <header className="bookshelf-header">
            <div><p className="eyebrow">{feature === 'todo' ? 'Productivity / Planning' : feature === 'tobuy' ? 'Resources / Planning' : 'Academic / Direction'}</p><h2>{title} Bookshelf</h2><p className="module-description">{bookshelfDescription}</p></div>
            <button type="button" className="primary-button bookshelf-create-button" onClick={() => showBookDialog()}>+ Create Book</button>
          </header>
          {error && <p className="inline-error" role="alert">{error}</p>}
          <section className="bookshelf-overview" aria-label={`${title} overview`}>
            <div><span>Collections</span><strong>{books.length}</strong></div>
            <div><span>Checklist items</span><strong>{shelfSummary.tasks}</strong></div>
            <div><span>Completed</span><strong>{shelfSummary.completed} <small>of {shelfSummary.tasks}</small></strong></div>
            <div className="bookshelf-overview-progress" aria-label={`${shelfSummary.tasks ? Math.round((shelfSummary.completed / shelfSummary.tasks) * 100) : 0}% complete`}>
              <span>Overall progress</span><strong>{shelfSummary.tasks ? Math.round((shelfSummary.completed / shelfSummary.tasks) * 100) : 0}%</strong>
              <div className="book-progress"><span style={{ width: `${shelfSummary.tasks ? (shelfSummary.completed / shelfSummary.tasks) * 100 : 0}%` }} /></div>
            </div>
          </section>
          <div className="bookshelf-tools">
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search books" aria-label={`Search ${title} books`} />
            <select value={sort} onChange={(event) => setSort(event.target.value as 'pinned' | 'updated' | 'name')} aria-label="Sort books">
              <option value="pinned">Pinned first</option><option value="updated">Recently updated</option><option value="name">Name</option>
            </select>
            <button type="button" className={`small-control ${showArchived ? 'selected' : ''}`} onClick={() => setShowArchived((current) => !current)}>{showArchived ? 'Hide archived' : 'Show archived'}</button>
          </div>
          <div className="bookshelf-grid">
            {filteredBooks.map((book) => {
              const indexes = getMarkdownTaskLineIndexes(book.content_markdown)
              const lines = book.content_markdown.split(/\r?\n/)
              const completed = indexes.filter((lineIndex) => /^\s*(?:[-+*]|\d+[.)])\s+\[[xX]\]/.test(lines[lineIndex] ?? '')).length
              return (
                <article className={`book-card ${book.is_pinned ? 'pinned' : ''}`} key={book.id}>
                  <button type="button" className="book-card-open" onClick={() => openBook(book)}>
                    <span className="book-card-icon">{book.icon || <BookOpen size={21} />}</span>
                    <span className="book-card-title">{book.title}{book.is_pinned ? <span className="book-pin-mark">Pinned</span> : null}</span>
                    <span className="book-card-description">{book.description || 'No description yet.'}</span>
                    <span className="book-card-stats">{indexes.length} tasks · {completed} completed</span>
                    <span className="book-card-progress" aria-label={`${indexes.length ? Math.round((completed / indexes.length) * 100) : 0}% complete`}><span style={{ width: `${indexes.length ? (completed / indexes.length) * 100 : 0}%` }} /></span>
                    <span className="book-card-date">Updated {new Date(book.updated_at * 1000).toLocaleDateString()}</span>
                    {book.is_archived ? <span className="book-archived-mark">Archived</span> : null}
                  </button>
                  <div className="book-card-actions">
                    <button type="button" aria-label={book.is_pinned ? 'Unpin book' : 'Pin book'} onClick={() => void updateBookFlag(book, { isPinned: !book.is_pinned })}>{book.is_pinned ? 'Unpin' : 'Pin'}</button>
                    <button type="button" onClick={() => showBookDialog(book)}>Rename</button>
                    <button type="button" onClick={() => void updateBookFlag(book, { isArchived: !book.is_archived })}>{book.is_archived ? 'Restore' : 'Archive'}</button>
                    <button type="button" className="row-delete" onClick={() => void deleteBook(book)}>Delete</button>
                  </div>
                </article>
              )
            })}
            {filteredBooks.length === 0 && <p className="muted-copy">{search ? 'No books match your search.' : 'No books yet. Create one to get started.'}</p>}
          </div>
        </>
      )}
      {bookDialog && (
        <div className="book-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setBookDialog(false) }}>
          <form className="book-dialog" role="dialog" aria-modal="true" aria-labelledby="book-dialog-title" onSubmit={(event) => void saveBookDetails(event)}>
            <p className="eyebrow">{editingBookId ? 'Book settings' : 'New book'}</p>
            <h3 id="book-dialog-title">{editingBookId ? 'Edit book details' : 'Create a book'}</h3>
            <label>Book name<input autoFocus required maxLength={160} value={bookForm.title} onChange={(event) => setBookForm((current) => ({ ...current, title: event.target.value }))} /></label>
            <label>Description (optional)<textarea rows={3} maxLength={3000} value={bookForm.description} onChange={(event) => setBookForm((current) => ({ ...current, description: event.target.value }))} /></label>
            <label>Icon (optional)<input maxLength={32} placeholder="Emoji or short symbol" value={bookForm.icon} onChange={(event) => setBookForm((current) => ({ ...current, icon: event.target.value }))} /></label>
            {error && <p className="inline-error" role="alert">{error}</p>}
            <div className="book-dialog-actions"><button type="button" className="small-control" onClick={() => setBookDialog(false)}>Cancel</button><button type="submit" className="primary-button" disabled={!bookForm.title.trim()}>{editingBookId ? 'Save changes' : 'Create Book'}</button></div>
          </form>
        </div>
      )}
    </div>
  )
}

type BlogPost = {
  id: string
  title: string
  excerpt: string
  slug: string
  markdown: string
  status: string
  visibility: string
  categories: string[]
  tags: string[]
  coverImage: string
}

type PostDraft = Omit<BlogPost, 'id'> & { id: string | null }

const emptyPostDraft: PostDraft = {
  id: null,
  title: '',
  excerpt: '',
  slug: '',
  markdown: '',
  status: 'draft',
  visibility: 'private',
  categories: [],
  tags: [],
  coverImage: '',
}

function readPost(value: Record<string, unknown>): BlogPost {
  const list = (input: unknown): string[] => {
    if (Array.isArray(input)) return input.filter((item): item is string => typeof item === 'string')
    if (typeof input !== 'string') return []
    try {
      const parsed: unknown = JSON.parse(input)
      return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : []
    } catch { return [] }
  }
  return {
    id: String(value.id ?? ''),
    title: String(value.title ?? ''),
    excerpt: String(value.excerpt ?? ''),
    slug: String(value.slug ?? ''),
    markdown: String(value.markdown ?? ''),
    status: String(value.status ?? 'draft'),
    visibility: String(value.visibility ?? 'private'),
    categories: list(value.categories),
    tags: list(value.tags),
    coverImage: String(value.coverImage ?? value.cover_image ?? ''),
  }
}

function BlogView({ role }: { role: 'guest' | 'admin' }) {
  const [posts, setPosts] = useState<BlogPost[]>([])
  const [draft, setDraft] = useState<PostDraft | null>(null)
  const [mode, setMode] = useState<MarkdownMode>('split')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [savedAt, setSavedAt] = useState('')
  const [loadingPost, setLoadingPost] = useState(false)
  const savedSnapshot = useRef('')
  const latestDraft = useRef<PostDraft | null>(null)
  const savingRef = useRef(false)
  const savePostRef = useRef<(value: PostDraft) => Promise<void>>(async () => {})

  useEffect(() => {
    fetch('/api/blog/posts', { credentials: 'same-origin' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Unable to load blog posts')
        return await response.json() as { posts?: Record<string, unknown>[] }
      })
      .then((value) => setPosts((value.posts ?? []).map(readPost)))
      .catch(() => setError('Unable to load blog posts. Please refresh to try again.'))
  }, [role])

  useEffect(() => { latestDraft.current = draft }, [draft])

  const savePost = useCallback(async (value: PostDraft) => {
    if (savingRef.current || !value.title.trim()) return
    savingRef.current = true
    setSaving(true)
    setError('')
    const csrf = document.cookie.split('; ').find((item) => item.startsWith('ros_csrf='))?.split('=')[1] ?? ''
    const body = {
      title: value.title,
      slug: value.slug,
      excerpt: value.excerpt,
      markdown: value.markdown,
      categories: value.categories,
      tags: value.tags,
      coverImage: value.coverImage,
      status: value.status,
      visibility: value.visibility,
    }
    try {
      const response = await fetch(value.id ? `/api/blog/posts/${value.id}` : '/api/blog/posts', {
        method: value.id ? 'PUT' : 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', 'x-csrf-token': csrf },
        body: JSON.stringify(body),
      })
      const result = await response.json() as { id?: string; slug?: string; error?: string }
      if (!response.ok) throw new Error(result.error ?? 'Unable to save post')
      const saved = { ...value, id: value.id ?? result.id ?? null, slug: result.slug ?? value.slug }
      savedSnapshot.current = JSON.stringify(saved)
      setDraft((current) => current ? { ...current, id: saved.id, slug: saved.slug } : current)
      setPosts((current) => {
        const post = { ...saved, id: saved.id ?? '', categories: saved.categories, tags: saved.tags, coverImage: saved.coverImage }
        return [post, ...current.filter((item) => item.id !== post.id)]
      })
      setSavedAt(new Date().toLocaleTimeString())
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to save post')
    } finally {
      savingRef.current = false
      setSaving(false)
      const current = latestDraft.current
      if (current && JSON.stringify(current) !== savedSnapshot.current) {
        window.setTimeout(() => { if (latestDraft.current) void savePostRef.current(latestDraft.current) }, 100)
      }
    }
  }, [])
  useEffect(() => { savePostRef.current = savePost }, [savePost])

  useEffect(() => {
    if (role !== 'admin' || !draft || !draft.title.trim() || JSON.stringify(draft) === savedSnapshot.current) return
    const timer = window.setTimeout(() => { void savePostRef.current(draft) }, 1600)
    return () => window.clearTimeout(timer)
  }, [draft, role])

  const openPost = async (post: BlogPost, edit: boolean) => {
    setLoadingPost(true)
    setError('')
    try {
      const response = await fetch(`/api/blog/posts/${encodeURIComponent(post.slug)}`, { credentials: 'same-origin' })
      const result = await response.json() as { post?: Record<string, unknown>; error?: string }
      if (!response.ok || !result.post) throw new Error(result.error ?? 'Unable to open post')
      const loaded = readPost(result.post)
      if (edit && role === 'admin') {
        const next: PostDraft = { ...loaded, id: loaded.id }
        savedSnapshot.current = JSON.stringify(next)
        setDraft(next)
      } else {
        const next: PostDraft = { ...loaded, id: loaded.id }
        savedSnapshot.current = JSON.stringify(next)
        setDraft(next)
        setMode('preview')
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to open post')
    } finally {
      setLoadingPost(false)
    }
  }

  const discardDraft = async () => {
    if (draft?.id && role === 'admin') {
      const csrf = document.cookie.split('; ').find((item) => item.startsWith('ros_csrf='))?.split('=')[1] ?? ''
      const response = await fetch(`/api/blog/posts/${draft.id}`, {
        method: 'DELETE', credentials: 'same-origin', headers: { 'x-csrf-token': csrf },
      })
      if (!response.ok) { setError('Unable to delete post'); return }
      setPosts((current) => current.filter((post) => post.id !== draft.id))
    }
    setDraft(null)
    savedSnapshot.current = ''
    setError('')
  }

  const changeDraft = (changes: Partial<PostDraft>) => setDraft((current) => current ? { ...current, ...changes } : current)
  const saveAndSetStatus = (status: 'draft' | 'published') => {
    if (!draft) return
    const next = { ...draft, status }
    setDraft(next)
    void savePost(next)
  }

  return (
    <div className="module-view blog-view">
      <header className="blog-header">
        <div>
          <p className="eyebrow">Writing</p>
          <h2>Personal Blog</h2>
          <p className="module-description">{role === 'admin' ? 'Write and preview complete Markdown articles here.' : 'Published public posts.'}</p>
        </div>
        {role === 'admin' && !draft && <button className="primary-button blog-new-button" type="button" onClick={() => {
          savedSnapshot.current = JSON.stringify(emptyPostDraft)
          setDraft({ ...emptyPostDraft })
          setMode('split')
          setError('')
        }}>New post</button>}
      </header>
      {error && <p className="inline-error" role="alert">{error}</p>}
      {loadingPost && <p className="muted-copy">Opening post…</p>}
      {draft ? (
        <section className="blog-composer">
          {role === 'admin' ? (
            <>
              <div className="blog-metadata">
                <label>Post title<input value={draft.title} onChange={(event) => changeDraft({ title: event.target.value })} maxLength={180} placeholder="A title for this post" /></label>
                <label>URL slug<input value={draft.slug} onChange={(event) => changeDraft({ slug: event.target.value })} maxLength={180} placeholder="post-url" /></label>
                <label className="blog-wide-field">Short excerpt (optional)<textarea value={draft.excerpt} onChange={(event) => changeDraft({ excerpt: event.target.value })} maxLength={500} rows={2} /></label>
                <label>Categories<input value={draft.categories.join(', ')} onChange={(event) => changeDraft({ categories: event.target.value.split(',').map((item) => item.trim()).filter(Boolean) })} placeholder="Computer Science, Notes" /></label>
                <label>Tags<input value={draft.tags.join(', ')} onChange={(event) => changeDraft({ tags: event.target.value.split(',').map((item) => item.trim()).filter(Boolean) })} placeholder="rust, systems" /></label>
                <label className="blog-wide-field">Cover image URL (optional)<input value={draft.coverImage} onChange={(event) => changeDraft({ coverImage: event.target.value })} placeholder="https://…" /></label>
                <label>Publication status<select value={draft.status} onChange={(event) => changeDraft({ status: event.target.value })}><option value="draft">Draft</option><option value="published">Published</option></select></label>
                <label>Visibility<select value={draft.visibility} onChange={(event) => changeDraft({ visibility: event.target.value })}><option value="private">Private</option><option value="public">Public</option></select></label>
              </div>
              <p className="markdown-save-state">{saving ? 'Saving…' : savedAt ? `Saved ${savedAt}` : draft.title ? 'Unsaved changes · autosave enabled' : 'Start writing — drafts autosave after you add a title'}</p>
              <Suspense fallback={<p className="muted-copy">Loading Markdown editor…</p>}>
                <MarkdownDocumentEditor
                  value={draft.markdown}
                  onChange={(markdown) => changeDraft({ markdown })}
                  mode={mode}
                  onModeChange={setMode}
                  onSave={() => void savePost(draft)}
                />
              </Suspense>
              <div className="markdown-form-actions">
                <button type="button" className="primary-button" disabled={saving || !draft.title.trim()} onClick={() => void savePost(draft)}>Save now</button>
                {draft.status === 'published'
                  ? <button type="button" className="small-control" disabled={saving} onClick={() => saveAndSetStatus('draft')}>Unpublish</button>
                  : <button type="button" className="small-control" disabled={saving || !draft.title.trim()} onClick={() => saveAndSetStatus('published')}>Publish</button>}
                <button type="button" className="small-control" onClick={() => void discardDraft()}>{draft.id ? 'Delete post' : 'Close editor'}</button>
              </div>
            </>
          ) : (
            <article className="blog-article">
              <button type="button" className="small-control" onClick={() => setDraft(null)}>Back to posts</button>
              {draft.coverImage && <img className="blog-cover-image" src={draft.coverImage} alt="" />}
              <p className="eyebrow">{draft.categories.join(' · ')}</p>
              <h1>{draft.title}</h1>
              {draft.excerpt && <p className="blog-article-excerpt">{draft.excerpt}</p>}
              <Suspense fallback={<p className="muted-copy">Loading article…</p>}>
                <MarkdownDocumentPreview value={draft.markdown} />
              </Suspense>
              {draft.tags.length > 0 && <p className="blog-tags">{draft.tags.map((tag) => <span key={tag}>{tag}</span>)}</p>}
            </article>
          )}
        </section>
      ) : (
        <div className="data-panel blog-post-list">
          {posts.map((post) => (
            <article className="data-row blog-row" key={post.id}>
              <button className="blog-post-open" type="button" onClick={() => void openPost(post, role === 'admin')}>
                <strong>{post.title}</strong>
                <p>{post.excerpt || 'Open to read this post.'}</p>
                <small>{post.status} · {post.visibility}{post.categories.length ? ` · ${post.categories.join(', ')}` : ''}</small>
              </button>
              {role === 'admin' && <button className="small-control" type="button" onClick={() => void openPost(post, true)}>Edit</button>}
            </article>
          ))}
          {posts.length === 0 && <p className="muted-copy">{role === 'admin' ? 'No posts yet. Create a draft to start writing.' : 'No public posts yet.'}</p>}
        </div>
      )}
    </div>
  )
}

type WorkspaceFeature = 'shopping' | 'goals' | 'notebook'
type WorkspaceSection = { id: string; name: string; position: number }

function WorkspaceSectionsView({
  role,
  feature,
  title,
  itemEndpoint,
  sectionLabel,
  itemNameField,
}: {
  role: 'guest' | 'admin'
  feature: WorkspaceFeature
  title: string
  itemEndpoint: string
  sectionLabel: 'section' | 'book'
  itemNameField: 'name' | 'title'
}) {
  const [sections, setSections] = useState<WorkspaceSection[]>([])
  const [activeSection, setActiveSection] = useState('')
  const [items, setItems] = useState<Array<Record<string, unknown>>>([])
  const [sectionName, setSectionName] = useState('')
  const [itemName, setItemName] = useState('')
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<'custom' | 'name'>('custom')
  const [editingId, setEditingId] = useState('')
  const [editingName, setEditingName] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [error, setError] = useState('')

  const sectionUrl = `/api/workspaces/${feature}/sections`
  const csrf = () => document.cookie.split('; ').find((item) => item.startsWith('ros_csrf='))?.split('=')[1] ?? ''
  const responseKey = feature === 'shopping' ? 'items' : feature === 'goals' ? 'goals' : 'notes'
  const itemQueryKey = feature === 'notebook' ? 'notebookId' : 'sectionId'

  useEffect(() => {
    if (role !== 'admin') return
    fetch(sectionUrl, { credentials:'same-origin' })
      .then((response)=>response.ok?response.json():null)
      .then((value: {sections?:WorkspaceSection[]}|null)=>{
        const rows=value?.sections??[]
        setSections(rows)
        setActiveSection((current)=>rows.some((section)=>section.id===current)?current:rows[0]?.id??'')
      })
      .catch(()=>undefined)
  }, [role, feature, sectionUrl])

  useEffect(() => {
    if (role !== 'admin' || !activeSection) return
    const params=new URLSearchParams({[itemQueryKey]:activeSection})
    fetch(`${itemEndpoint}?${params}`,{credentials:'same-origin'})
      .then((response)=>response.ok?response.json():null)
      .then((value:Record<string,unknown>|null)=>setItems((value?.[responseKey] as Array<Record<string,unknown>>|undefined)??[]))
      .catch(()=>setItems([]))
  }, [role, activeSection, feature, itemQueryKey, responseKey, itemEndpoint])

  const createSection = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    const response = await fetch(sectionUrl, {
      method:'POST',credentials:'same-origin',headers:{'content-type':'application/json','x-csrf-token':csrf()},
      body:JSON.stringify({name:sectionName}),
    })
    const value = await response.json() as {id?:string;name?:string;error?:string}
    if (!response.ok) { setError(value.error ?? `Unable to create ${sectionLabel}`); return }
    const newSection = {id:value.id ?? '',name:value.name ?? sectionName,position:sections.length}
    setSections((current)=>[...current,newSection])
    setActiveSection(newSection.id)
    setItems([])
    setSectionName('')
    setShowCreate(false)
  }

  const renameSection = async (section: WorkspaceSection) => {
    const response = await fetch(`${sectionUrl}/${section.id}`, {
      method:'PUT',credentials:'same-origin',headers:{'content-type':'application/json','x-csrf-token':csrf()},
      body:JSON.stringify({name:editingName}),
    })
    if (response.ok) setSections((current)=>current.map((item)=>item.id===section.id?{...item,name:editingName.trim()}:item))
    else setError('Unable to rename this section')
    setEditingId('')
  }

  const deleteSection = async (section: WorkspaceSection) => {
    if (!window.confirm(`Delete "${section.name}" and its contents?`)) return
    const response = await fetch(`${sectionUrl}/${section.id}`,{method:'DELETE',credentials:'same-origin',headers:{'x-csrf-token':csrf()}})
    if (!response.ok) { setError('Unable to delete this section'); return }
    const remaining = sections.filter((item)=>item.id!==section.id)
    setSections(remaining)
    if (activeSection===section.id) { setActiveSection(remaining[0]?.id ?? ''); setItems([]) }
  }

  const createItem = async (event: FormEvent) => {
    event.preventDefault()
    if (!activeSection) return
    setError('')
    const field = feature === 'shopping' ? 'name' : 'title'
    const body = feature === 'notebook'
      ? { [field]:itemName, notebookId:activeSection, markdown:'' }
      : { [field]:itemName, sectionId:activeSection }
    const response = await fetch(itemEndpoint,{
      method:'POST',credentials:'same-origin',headers:{'content-type':'application/json','x-csrf-token':csrf()},
      body:JSON.stringify(body),
    })
    const value = await response.json() as {id?:string;error?:string}
    if (!response.ok) { setError(value.error ?? 'Unable to create item'); return }
    setItems((current)=>[{id:value.id,[field]:itemName,status:feature==='shopping'?'wishlist':'active'},...current])
    setItemName('')
  }

  const deleteItem = async (item: Record<string, unknown>) => {
    const response = await fetch(`${itemEndpoint}/${String(item.id)}`,{method:'DELETE',credentials:'same-origin',headers:{'x-csrf-token':csrf()}})
    if (response.ok) setItems((current)=>current.filter((entry)=>entry.id!==item.id))
  }

  const filteredSections = sections.filter((section)=>section.name.toLowerCase().includes(search.toLowerCase()))
    .sort(sort==='name'?(a,b)=>a.name.localeCompare(b.name):(a,b)=>a.position-b.position)
  const active = sections.find((section)=>section.id===activeSection)

  return (
    <div className="module-view">
      <div>
        <p className="eyebrow">{feature==='shopping'?'Planning':feature==='goals'?'Direction':'Knowledge'}</p>
        <h2>{title}</h2>
        <p className="module-description">Create named {sectionLabel}s and keep each one’s contents separate.</p>
      </div>
      {role!=='admin'?(
        <div className="empty-state"><LockKeyhole size={28}/><p>Admin view</p><span>Sign in to manage your {title}.</span></div>
      ):(
        <div className="workspace-sections">
          <div className="section-toolbar">
            <input value={search} onChange={(event)=>setSearch(event.target.value)} placeholder={`Search ${sectionLabel}s`} aria-label={`Search ${title} ${sectionLabel}s`} />
            <select value={sort} onChange={(event)=>setSort(event.target.value as 'custom'|'name')} aria-label={`Sort ${sectionLabel}s`}><option value="custom">Custom order</option><option value="name">Name</option></select>
            <button onClick={()=>setShowCreate((current)=>!current)}>+ Create New</button>
          </div>
          {showCreate&&<form className="inline-form" onSubmit={createSection}><input autoFocus value={sectionName} onChange={(event)=>setSectionName(event.target.value)} placeholder={`Name this ${sectionLabel}`} maxLength={120}/><button type="submit" disabled={!sectionName.trim()}>Create</button></form>}
          {error&&<p className="inline-error" role="alert">{error}</p>}
          <div className="workspace-section-list">
            {filteredSections.map((section)=>(
              <div className={`workspace-section-row ${activeSection===section.id?'active':''}`} key={section.id}>
                {editingId===section.id?<input className="inline-rename" value={editingName} onChange={(event)=>setEditingName(event.target.value)} onKeyDown={(event)=>{if(event.key==='Enter')void renameSection(section)}}/>:
                  <button className="workspace-section-open" onClick={()=>setActiveSection(section.id)}>{section.name}</button>}
                <div className="row-actions">
                  {editingId===section.id?<button onClick={()=>void renameSection(section)}>Save</button>:<button onClick={()=>{setEditingId(section.id);setEditingName(section.name)}}>Rename</button>}
                  <button className="row-delete" onClick={()=>void deleteSection(section)}>Delete</button>
                </div>
              </div>
            ))}
            {filteredSections.length===0&&<p className="muted-copy">No {sectionLabel}s yet. Create one to get started.</p>}
          </div>
          {active&&(
            <section className="workspace-content">
              <div className="workspace-content-title"><div><p className="eyebrow">{sectionLabel}</p><h3>{active.name}</h3></div><span>{items.length} {feature==='notebook'?'pages':'items'}</span></div>
              <form className="inline-form" onSubmit={createItem}>
                <input value={itemName} onChange={(event)=>setItemName(event.target.value)} placeholder={feature==='notebook'?'New page title':feature==='goals'?'New goal':'New item'} aria-label="New content title" maxLength={180}/>
                <button type="submit" disabled={!itemName.trim()}>{feature==='notebook'?'Add page':'Add item'}</button>
              </form>
              <div className="workspace-items">
                {items.map((item,index)=>(
                  <div className="data-row" key={String(item.id??index)}>
                    <span className="data-index">{String(index+1).padStart(2,'0')}</span>
                    <strong>{String(item[itemNameField]??'Untitled')}</strong>
                    {typeof item.id==='string'&&<button className="row-delete" onClick={()=>void deleteItem(item)}>Delete</button>}
                  </div>
                ))}
                {items.length===0&&<p className="muted-copy">This {sectionLabel} is empty.</p>}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  )
}

type SimpleDataViewProps = {
  role: 'guest' | 'admin'
  kind: 'shopping' | 'goals' | 'achievements' | 'notebook'
  title: string
  eyebrow: string
  endpoint: string
  nameField: 'name' | 'title'
}

function LegacySimpleDataView({ role, kind, title, eyebrow, endpoint, nameField }: SimpleDataViewProps) {
  const [items, setItems] = useState<Array<Record<string, unknown>>>([])
  const [name, setName] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (role !== 'admin' && kind !== 'achievements') {
      return
    }
    fetch(endpoint, { credentials: 'same-origin' })
      .then((response) => response.ok ? response.json() : null)
      .then((value: Record<string, unknown> | null) => {
        if (!value) return
        const rows = (value.items ?? value.goals ?? value.achievements ?? value.notes ?? []) as Array<Record<string, unknown>>
        setItems(rows)
      })
      .catch(() => setItems([]))
  }, [endpoint, kind, role])

  const addItem = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    const csrf = document.cookie.split('; ').find((item) => item.startsWith('ros_csrf='))?.split('=')[1]
    const body = nameField === 'name' ? { name, visibility: 'private' } : { title: name, visibility: 'private' }
    const response = await fetch(endpoint, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrf ?? '' },
      body: JSON.stringify(body),
    })
    const value = await response.json() as { id?: string; error?: string }
    if (!response.ok) { setError(value.error ?? 'Unable to add item'); return }
    setItems((current) => [{ id: value.id, [nameField]: name }, ...current])
    setName('')
  }

  const deleteItem = async (id: unknown) => {
    const csrf = document.cookie.split('; ').find((item) => item.startsWith('ros_csrf='))?.split('=')[1]
    const response = await fetch(`${endpoint}/${String(id)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: { 'x-csrf-token': csrf ?? '' },
    })
    if (response.ok) setItems((current) => current.filter((item) => item.id !== id))
  }

  const isAdminRequired = kind !== 'achievements'
  return (
    <div className="module-view">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h2>{title}</h2>
        <p className="module-description">{kind === 'achievements' ? 'Public progress and private milestones.' : 'Persistent personal workspace.'}</p>
      </div>
      {isAdminRequired && role !== 'admin' ? (
        <div className="empty-state"><LockKeyhole size={28} /><p>Admin view</p><span>Sign in to manage this workspace.</span></div>
      ) : (
        <div className="data-panel">
          {role === 'admin' && (
            <form className="inline-form" onSubmit={addItem}>
              <input value={name} onChange={(event) => setName(event.target.value)} placeholder={`New ${title.toLowerCase()}`} aria-label={`New ${title}`} maxLength={180} />
              <button type="submit" disabled={!name.trim()}>Add</button>
            </form>
          )}
          {error && <p className="inline-error" role="alert">{error}</p>}
          {items.map((item, index) => (
            <div className="data-row" key={String(item.id ?? index)}>
              <span className="data-index">{String(index + 1).padStart(2, '0')}</span>
              <strong>{String(item[nameField] ?? item.name ?? item.title ?? 'Untitled')}</strong>
              {role === 'admin' && item.id ? (
                <button className="row-delete" onClick={() => deleteItem(item.id)}>Delete</button>
              ) : (
                <span>{kind === 'achievements' ? String(item.visibility ?? 'private') : 'Saved'}</span>
              )}
            </div>
          ))}
          {items.length === 0 && <p className="muted-copy">Nothing here yet.</p>}
        </div>
      )}
    </div>
  )
}

function SimpleDataView(props: SimpleDataViewProps) {
  if (props.kind === 'achievements') return <AchievementBookshelfView role={props.role} />
  return <LegacySimpleDataView {...props} />
}

type AchievementBook = {
  id: string
  title: string
  description: string
  is_pinned: number
  is_archived: number
  position: number
  created_at: number
  updated_at: number
}

type AchievementEntry = {
  id: string
  book_id: string
  parent_id: string | null
  name: string
  description: string
  is_completed: number
  completed_at: number | null
  icon: string | null
  external_url: string | null
  visibility: string
  position: number
}

type AchievementForm = {
  name: string
  description: string
  isCompleted: boolean
  completedDate: string
  icon: string
  externalUrl: string
  visibility: 'private' | 'public'
}

const emptyAchievementForm: AchievementForm = {
  name: '',
  description: '',
  isCompleted: false,
  completedDate: '',
  icon: '',
  externalUrl: '',
  visibility: 'private',
}

function AchievementBookshelfView({ role }: { role: 'guest' | 'admin' }) {
  const [books, setBooks] = useState<AchievementBook[]>([])
  const [openedBook, setOpenedBook] = useState<AchievementBook | null>(null)
  const [entries, setEntries] = useState<AchievementEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<'pinned' | 'updated' | 'name'>('pinned')
  const [showArchived, setShowArchived] = useState(false)
  const [bookDialog, setBookDialog] = useState(false)
  const [editingBookId, setEditingBookId] = useState('')
  const [bookTitle, setBookTitle] = useState('')
  const [bookDescription, setBookDescription] = useState('')
  const [entryDialog, setEntryDialog] = useState(false)
  const [editingEntryId, setEditingEntryId] = useState('')
  const [entryParentId, setEntryParentId] = useState<string | null>(null)
  const [entryForm, setEntryForm] = useState<AchievementForm>(emptyAchievementForm)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const bookEndpoint = '/api/achievement-books'
  const csrf = () => document.cookie.split('; ').find((item) => item.startsWith('ros_csrf='))?.split('=')[1] ?? ''

  const refreshBooks = useCallback(async () => {
    const response = await fetch(bookEndpoint, { credentials: 'same-origin' })
    if (!response.ok) throw new Error('Unable to load achievement books')
    const value = await response.json() as { books?: AchievementBook[] }
    setBooks(value.books ?? [])
  }, [])

  useEffect(() => {
    refreshBooks().catch((loadError) => setError(loadError instanceof Error ? loadError.message : 'Unable to load achievement books'))
  }, [refreshBooks])

  const openBook = async (book: AchievementBook) => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch(`${bookEndpoint}/${book.id}/entries`, { credentials: 'same-origin' })
      const result = await response.json() as { achievements?: AchievementEntry[]; error?: string }
      if (!response.ok) throw new Error(result.error ?? 'Unable to load achievements')
      setEntries(result.achievements ?? [])
      setOpenedBook(book)
      setExpanded(new Set((result.achievements ?? []).map((entry) => entry.id)))
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load achievements')
    } finally {
      setLoading(false)
    }
  }

  const showBookDialog = (book?: AchievementBook) => {
    setEditingBookId(book?.id ?? '')
    setBookTitle(book?.title ?? '')
    setBookDescription(book?.description ?? '')
    setBookDialog(true)
    setError('')
  }

  const saveBook = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    const isEditing = Boolean(editingBookId)
    const response = await fetch(isEditing ? `${bookEndpoint}/${editingBookId}` : bookEndpoint, {
      method: isEditing ? 'PUT' : 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrf() },
      body: JSON.stringify({ title: bookTitle, description: bookDescription }),
    })
    const result = await response.json() as { id?: string; error?: string }
    if (!response.ok) { setError(result.error ?? 'Unable to save achievement book'); return }
    if (isEditing) {
      const updatedAt = Math.floor(Date.now() / 1000)
      setBooks((current) => current.map((book) => book.id === editingBookId ? { ...book, title: bookTitle.trim(), description: bookDescription, updated_at: updatedAt } : book))
      setOpenedBook((current) => current?.id === editingBookId ? { ...current, title: bookTitle.trim(), description: bookDescription, updated_at: updatedAt } : current)
    } else {
      const now = Math.floor(Date.now() / 1000)
      setBooks((current) => [...current, {
        id: result.id ?? '', title: bookTitle.trim(), description: bookDescription,
        is_pinned: 0, is_archived: 0, position: current.length, created_at: now, updated_at: now,
      }])
    }
    setBookDialog(false)
  }

  const updateBook = async (book: AchievementBook, patch: { isPinned?: boolean; isArchived?: boolean }) => {
    const response = await fetch(`${bookEndpoint}/${book.id}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrf() },
      body: JSON.stringify(patch),
    })
    const result = await response.json() as { error?: string }
    if (!response.ok) { setError(result.error ?? 'Unable to update achievement book'); return }
    const updated = {
      ...book,
      ...(patch.isPinned !== undefined ? { is_pinned: Number(patch.isPinned) } : {}),
      ...(patch.isArchived !== undefined ? { is_archived: Number(patch.isArchived) } : {}),
      updated_at: Math.floor(Date.now() / 1000),
    }
    setBooks((current) => current.map((item) => item.id === book.id ? updated : item))
    setOpenedBook((current) => current?.id === book.id ? updated : current)
  }

  const deleteBook = async (book: AchievementBook) => {
    if (!window.confirm(`Delete “${book.title}” and all achievements inside it?`)) return
    const response = await fetch(`${bookEndpoint}/${book.id}`, { method: 'DELETE', credentials: 'same-origin', headers: { 'x-csrf-token': csrf() } })
    const result = await response.json() as { error?: string }
    if (!response.ok) { setError(result.error ?? 'Unable to delete achievement book'); return }
    setBooks((current) => current.filter((item) => item.id !== book.id))
    if (openedBook?.id === book.id) { setOpenedBook(null); setEntries([]) }
  }

  const showEntryDialog = (entry?: AchievementEntry, parentId: string | null = null) => {
    setEditingEntryId(entry?.id ?? '')
    setEntryParentId(entry?.parent_id ?? parentId)
    setEntryForm(entry ? {
      name: entry.name,
      description: entry.description,
      isCompleted: Boolean(entry.is_completed),
      completedDate: entry.completed_at ? new Date(entry.completed_at * 1000).toISOString().slice(0, 10) : '',
      icon: entry.icon ?? '',
      externalUrl: entry.external_url ?? '',
      visibility: entry.visibility === 'public' ? 'public' : 'private',
    } : { ...emptyAchievementForm })
    setEntryDialog(true)
    setError('')
  }

  const saveEntry = async (event: FormEvent) => {
    event.preventDefault()
    if (!openedBook) return
    setError('')
    const isEditing = Boolean(editingEntryId)
    const body = {
      title: entryForm.name,
      description: entryForm.description,
      parentId: entryParentId,
      isCompleted: entryForm.isCompleted,
      completedAt: entryForm.completedDate || null,
      icon: entryForm.icon || null,
      externalUrl: entryForm.externalUrl || null,
      visibility: entryForm.visibility,
    }
    const response = await fetch(isEditing ? `/api/achievements/${editingEntryId}` : `${bookEndpoint}/${openedBook.id}/entries`, {
      method: isEditing ? 'PUT' : 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrf() },
      body: JSON.stringify(body),
    })
    const result = await response.json() as { error?: string }
    if (!response.ok) { setError(result.error ?? 'Unable to save achievement'); return }
    setEntryDialog(false)
    await openBook(openedBook)
  }

  const toggleAchievement = async (entry: AchievementEntry) => {
    const isCompleted = !entry.is_completed
    const completedAt = isCompleted ? entry.completed_at : null
    const response = await fetch(`/api/achievements/${entry.id}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrf() },
      body: JSON.stringify({ isCompleted, completedAt }),
    })
    const result = await response.json() as { error?: string }
    if (!response.ok) { setError(result.error ?? 'Unable to update completion status'); return }
    setEntries((current) => current.map((item) => item.id === entry.id
      ? { ...item, is_completed: Number(isCompleted), completed_at: completedAt }
      : item))
  }

  const deleteEntry = async (entry: AchievementEntry) => {
    if (!window.confirm(`Delete “${entry.name}” and all nested achievements?`)) return
    const response = await fetch(`/api/achievements/${entry.id}`, { method: 'DELETE', credentials: 'same-origin', headers: { 'x-csrf-token': csrf() } })
    const result = await response.json() as { error?: string }
    if (!response.ok) { setError(result.error ?? 'Unable to delete achievement'); return }
    setEntries((current) => current.filter((item) => item.id !== entry.id && !isDescendant(item, entry.id, current)))
  }

  const isDescendant = (entry: AchievementEntry, parentId: string, allEntries: AchievementEntry[]): boolean => {
    let current = entry
    const visited = new Set<string>()
    while (current.parent_id && !visited.has(current.parent_id)) {
      if (current.parent_id === parentId) return true
      visited.add(current.parent_id)
      const parent = allEntries.find((item) => item.id === current.parent_id)
      if (!parent) return false
      current = parent
    }
    return false
  }

  const toggleExpanded = (id: string) => setExpanded((current) => {
    const next = new Set(current)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })

  const getProgress = (parentId: string, seen = new Set<string>()): { total: number; completed: number } => {
    if (seen.has(parentId)) return { total: 0, completed: 0 }
    const nextSeen = new Set(seen).add(parentId)
    return entries.filter((entry) => entry.parent_id === parentId).reduce((total, child) => {
      const nested = getProgress(child.id, nextSeen)
      return {
        total: total.total + 1 + nested.total,
        completed: total.completed + Number(Boolean(child.is_completed)) + nested.completed,
      }
    }, { total: 0, completed: 0 })
  }

  const renderEntry = (entry: AchievementEntry, depth = 0, ancestors = new Set<string>()): ReactNode => {
    if (ancestors.has(entry.id)) return null
    const children = entries.filter((item) => item.parent_id === entry.id)
    const progress = getProgress(entry.id)
    const nextAncestors = new Set(ancestors).add(entry.id)
    return (
      <article className={`achievement-entry ${entry.is_completed ? 'completed' : ''}`} key={entry.id} style={{ marginLeft: `${Math.min(depth, 8) * 14}px` }}>
        <div className="achievement-entry-main">
          {children.length > 0 && <button type="button" className="achievement-expand" aria-label={expanded.has(entry.id) ? 'Collapse achievements' : 'Expand achievements'} onClick={() => toggleExpanded(entry.id)}><ChevronRight size={14} className={expanded.has(entry.id) ? 'expanded' : ''} /></button>}
          {role === 'admin' && <button type="button" className={`achievement-check ${entry.is_completed ? 'checked' : ''}`} aria-label={entry.is_completed ? 'Mark incomplete' : 'Mark completed'} onClick={() => void toggleAchievement(entry)}>{entry.is_completed ? '✓' : ''}</button>}
          {role !== 'admin' && <span className={`achievement-check readonly ${entry.is_completed ? 'checked' : ''}`}>{entry.is_completed ? '✓' : ''}</span>}
          {entry.icon && <span className="achievement-entry-icon">{entry.icon}</span>}
          <div className="achievement-entry-copy">
            <strong>{entry.name}</strong>
            <p>{entry.description || 'No specification provided.'}</p>
            {entry.completed_at && <small>Completed {new Date(entry.completed_at * 1000).toLocaleDateString()}</small>}
            {progress.total > 0 && <small>{progress.completed}/{progress.total} nested achievements complete</small>}
            {entry.external_url && <a href={entry.external_url} target="_blank" rel="noreferrer">Open link</a>}
          </div>
          {role === 'admin' && <div className="achievement-entry-actions">
            <button type="button" onClick={() => showEntryDialog(undefined, entry.id)}>Add child</button>
            <button type="button" onClick={() => showEntryDialog(entry)}>Edit</button>
            <button type="button" className="row-delete" onClick={() => void deleteEntry(entry)}>Delete</button>
          </div>}
        </div>
        {children.length > 0 && expanded.has(entry.id) && <div className="achievement-children">{children.map((child) => renderEntry(child, depth + 1, nextAncestors))}</div>}
      </article>
    )
  }

  const filteredBooks = books
    .filter((book) => (role === 'admin' && showArchived || !book.is_archived) && `${book.title} ${book.description}`.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => sort === 'name'
      ? a.title.localeCompare(b.title)
      : sort === 'updated'
        ? b.updated_at - a.updated_at
        : Number(b.is_pinned) - Number(a.is_pinned) || a.position - b.position)
  const roots = entries.filter((entry) => !entry.parent_id || !entries.some((parent) => parent.id === entry.parent_id))

  return (
    <div className="module-view bookshelf-view achievement-view">
      {openedBook ? (
        <>
          <header className="book-workspace-header">
            <button type="button" className="small-control" onClick={() => { setOpenedBook(null); setEntries([]); setError('') }}>← Back to Bookshelf</button>
            <div className="book-workspace-title"><span className="book-icon-large"><Trophy size={22} /></span><div><p className="eyebrow">Achievements / Book</p><h2>{openedBook.title}</h2><p>{openedBook.description || 'No description'}</p></div></div>
            {role === 'admin' && <button type="button" className="primary-button achievement-add-root" onClick={() => showEntryDialog()}>+ Add Achievement</button>}
          </header>
          {error && <p className="inline-error" role="alert">{error}</p>}
          {loading ? <p className="muted-copy">Loading achievements…</p> : <div className="achievement-tree">{roots.map((entry) => renderEntry(entry))}{roots.length === 0 && <p className="muted-copy">No achievements in this book yet.</p>}</div>}
        </>
      ) : (
        <>
          <header className="bookshelf-header">
            <div><p className="eyebrow">Journal</p><h2>Achievements</h2><p className="module-description">Books of milestones, specifications, and nested progress.</p></div>
            {role === 'admin' && <button type="button" className="primary-button bookshelf-create-button" onClick={() => showBookDialog()}>+ Create Book</button>}
          </header>
          {error && <p className="inline-error" role="alert">{error}</p>}
          <div className="bookshelf-tools">
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search achievement books" aria-label="Search achievement books" />
            <select value={sort} onChange={(event) => setSort(event.target.value as 'pinned' | 'updated' | 'name')} aria-label="Sort achievement books"><option value="pinned">Pinned first</option><option value="updated">Recently updated</option><option value="name">Name</option></select>
            {role === 'admin' && <button type="button" className={`small-control ${showArchived ? 'selected' : ''}`} onClick={() => setShowArchived((current) => !current)}>{showArchived ? 'Hide archived' : 'Show archived'}</button>}
          </div>
          <div className="bookshelf-grid">
            {filteredBooks.map((book) => (
              <article className={`book-card ${book.is_pinned ? 'pinned' : ''}`} key={book.id}>
                <button type="button" className="book-card-open" onClick={() => void openBook(book)}>
                  <span className="book-card-icon"><Trophy size={20} /></span><span className="book-card-title">{book.title}{book.is_pinned ? <span className="book-pin-mark">Pinned</span> : null}</span>
                  <span className="book-card-description">{book.description || 'No description yet.'}</span>
                  <span className="book-card-date">Updated {new Date(book.updated_at * 1000).toLocaleDateString()}</span>
                  {book.is_archived ? <span className="book-archived-mark">Archived</span> : null}
                </button>
                {role === 'admin' && <div className="book-card-actions">
                  <button type="button" onClick={() => void updateBook(book, { isPinned: !book.is_pinned })}>{book.is_pinned ? 'Unpin' : 'Pin'}</button>
                  <button type="button" onClick={() => showBookDialog(book)}>Rename</button>
                  <button type="button" onClick={() => void updateBook(book, { isArchived: !book.is_archived })}>{book.is_archived ? 'Restore' : 'Archive'}</button>
                  <button type="button" className="row-delete" onClick={() => void deleteBook(book)}>Delete</button>
                </div>}
              </article>
            ))}
            {filteredBooks.length === 0 && <p className="muted-copy">{role === 'admin' ? 'No books yet. Create one to start organizing achievements.' : 'No public achievement books yet.'}</p>}
          </div>
        </>
      )}
      {bookDialog && role === 'admin' && <div className="book-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setBookDialog(false) }}>
        <form className="book-dialog" role="dialog" aria-modal="true" aria-labelledby="achievement-book-dialog-title" onSubmit={(event) => void saveBook(event)}>
          <p className="eyebrow">{editingBookId ? 'Book settings' : 'New book'}</p><h3 id="achievement-book-dialog-title">{editingBookId ? 'Edit book details' : 'Create an achievement book'}</h3>
          <label>Book name<input required autoFocus maxLength={160} value={bookTitle} onChange={(event) => setBookTitle(event.target.value)} /></label>
          <label>Description (optional)<textarea rows={3} maxLength={3000} value={bookDescription} onChange={(event) => setBookDescription(event.target.value)} /></label>
          {error && <p className="inline-error" role="alert">{error}</p>}
          <div className="book-dialog-actions"><button type="button" className="small-control" onClick={() => setBookDialog(false)}>Cancel</button><button type="submit" className="primary-button" disabled={!bookTitle.trim()}>{editingBookId ? 'Save changes' : 'Create Book'}</button></div>
        </form>
      </div>}
      {entryDialog && role === 'admin' && <div className="book-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setEntryDialog(false) }}>
        <form className="book-dialog achievement-entry-dialog" role="dialog" aria-modal="true" aria-labelledby="achievement-entry-dialog-title" onSubmit={(event) => void saveEntry(event)}>
          <p className="eyebrow">{entryParentId ? 'Nested achievement' : 'Achievement'}</p><h3 id="achievement-entry-dialog-title">{editingEntryId ? 'Edit achievement' : entryParentId ? 'Add child achievement' : 'Add achievement'}</h3>
          <label>Achievement name<input required autoFocus maxLength={180} value={entryForm.name} onChange={(event) => setEntryForm((current) => ({ ...current, name: event.target.value }))} /></label>
          <label>Specification / Description<textarea rows={4} maxLength={5000} value={entryForm.description} onChange={(event) => setEntryForm((current) => ({ ...current, description: event.target.value }))} /></label>
          <label>Icon (optional)<input maxLength={32} value={entryForm.icon} onChange={(event) => setEntryForm((current) => ({ ...current, icon: event.target.value }))} /></label>
          <label>External link (optional)<input type="url" value={entryForm.externalUrl} onChange={(event) => setEntryForm((current) => ({ ...current, externalUrl: event.target.value }))} /></label>
          <label>Completion date (optional)<input type="date" value={entryForm.completedDate} onChange={(event) => setEntryForm((current) => ({ ...current, completedDate: event.target.value }))} /></label>
          <label className="achievement-complete-field"><input type="checkbox" checked={entryForm.isCompleted} onChange={(event) => setEntryForm((current) => ({ ...current, isCompleted: event.target.checked }))} /> Completed</label>
          <label>Visibility<select value={entryForm.visibility} onChange={(event) => setEntryForm((current) => ({ ...current, visibility: event.target.value as 'private' | 'public' }))}><option value="private">Private</option><option value="public">Public</option></select></label>
          {error && <p className="inline-error" role="alert">{error}</p>}
          <div className="book-dialog-actions"><button type="button" className="small-control" onClick={() => setEntryDialog(false)}>Cancel</button><button type="submit" className="primary-button" disabled={!entryForm.name.trim()}>{editingEntryId ? 'Save achievement' : 'Add achievement'}</button></div>
        </form>
      </div>}
    </div>
  )
}

function RssView() {
  return (
    <div className="module-view">
      <div><p className="eyebrow">Publishing</p><h2>RSS Feed</h2><p className="module-description">Public published posts are available as RSS 2.0.</p></div>
      <div className="empty-state">
        <Archive size={28} />
        <p>/rss.xml</p>
        <a className="rss-link" href="/rss.xml" target="_blank" rel="noreferrer">Open feed</a>
      </div>
    </div>
  )
}

function FileView({ role }: { role: 'guest' | 'admin' }) {
  const [status, setStatus] = useState('')
  const [files, setFiles] = useState<Array<Record<string, unknown>>>([])
  const csrf = () => document.cookie.split('; ').find((item) => item.startsWith('ros_csrf='))?.split('=')[1] ?? ''

  useEffect(() => {
    if (role !== 'admin') return
    fetch('/api/files', { credentials: 'same-origin' })
      .then((response) => response.ok ? response.json() : null)
      .then((value: { files?: Array<Record<string, unknown>> } | null) => setFiles(value?.files ?? []))
      .catch(() => setFiles([]))
  }, [role])

  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    if (file.size > maxFileUploadBytes) {
      setStatus('D1 storage limit: files must be 1.9 MB or smaller.')
      event.target.value = ''
      return
    }
    setStatus('Uploading…')
    const form = new FormData()
    form.set('file', file)
    const response = await fetch('/api/files/upload', { method: 'POST', credentials: 'same-origin', headers: { 'x-csrf-token': csrf() }, body: form })
    const value = await response.json() as { id?: string; name?: string; error?: string }
    if (response.ok) setFiles((current) => [{ id: value.id, name: value.name ?? file.name }, ...current])
    setStatus(response.ok ? `Uploaded ${value.name ?? file.name}` : value.error ?? 'Upload failed')
  }

  return (
    <div className="module-view">
      <div><p className="eyebrow">Storage</p><h2>Files</h2><p className="module-description">Private files stored in D1 (maximum 1.9 MB per file).</p></div>
      {role !== 'admin' ? (
        <div className="empty-state"><LockKeyhole size={28} /><p>Admin view</p><span>Sign in to upload files.</span></div>
      ) : (
        <div className="empty-state">
          <Folder size={28} />
          <p>Select a file</p>
          <input className="file-input" type="file" accept=".md,.txt,.pdf,.png,.jpg,.jpeg,.webp,.json,.csv" onChange={upload} />
          {status && <span>{status}</span>}
        </div>
      )}
      {role === 'admin' && files.length > 0 && (
        <div className="data-panel">
          {files.map((file, index) => (
            <div className="data-row" key={String(file.id ?? index)}>
              <Folder size={16} />
              <strong>{String(file.name ?? 'Untitled')}</strong>
              <span>{file.id ? <a className="file-download" href={`/api/files/${String(file.id)}`} target="_blank" rel="noreferrer">Download</a> : 'Uploaded'}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function SettingsView({ role }: { role: 'guest' | 'admin' }) {
  return (
    <div className="module-view">
      <div><p className="eyebrow">System</p><h2>Settings</h2><p className="module-description">Hacker-green dark appearance and administrator access.</p></div>
      <div className="data-panel">
        <div className="data-row"><Disc3 size={16} /><strong>Appearance</strong><span>Hacker · dark only</span></div>
        <div className="data-row"><CircleUserRound size={16} /><strong>Account</strong><span>{role}</span></div>
      </div>
    </div>
  )
}

type Profile = {
  displayName: string
  country: string
  field: string
  intro: string
  direction: string
}

const defaultProfile: Profile = {
  displayName: 'Trí Dũng',
  country: 'Vietnam',
  field: 'Computer Science',
  intro: "Hi, I'm Trí Dũng.\n\nI'm a student interested in Computer Science, particularly computer architecture, operating systems, computer networks, and systems programming.\n\nI'm fascinated by how computers work, from hardware architecture and processor design to operating systems, compilers, and low-level software.\n\nI enjoy learning through experimentation, programming, reading technical materials, and building projects.\n\nMy current learning journey includes C++, Rust, competitive programming, mathematics, and computer systems.\n\nResearcher OS is my personal digital space where I document what I learn, share technical notes, and keep track of projects and ideas.",
  direction: "I'm interested in pursuing Computer Science, particularly at the intersection of computer architecture, computer systems, and hardware design.\n\nOne of my long-term academic ambitions is to study Electrical Engineering and Computer Science at MIT.",
}

const defaultInterests = [
  ['Computer Architecture', 'CPU architecture, processor microarchitecture, out-of-order execution, cache hierarchies, RISC-V, OpenPOWER, x86, ARM, and hardware-software interaction.'],
  ['Operating Systems', 'Operating system architecture, kernel concepts, memory management, filesystems, security, Linux, OpenBSD, and NixOS.'],
  ['Systems Programming', 'C++, Rust, low-level programming, performance optimization, compilers, and programming language concepts.'],
  ['Computer Networks', 'IPv6, DNS, routing, network architecture, WireGuard, and network security.'],
  ['Algorithms & Mathematics', 'Competitive programming, data structures, algorithms, dynamic programming, graph theory, number theory, and discrete mathematics.'],
  ['Hardware Design', 'Digital logic, RISC-V processor exploration, FPGA, EDA tools, and computer hardware experimentation.'],
] as const

const learningDefaults = [
  ['C++', 'Systems and performance-focused programming'],
  ['Rust', 'Safe systems programming'],
  ['Data Structures & Algorithms', 'Core problem-solving foundations'],
  ['Competitive Programming', 'Practice and reasoning'],
  ['Mathematics', 'Discrete and technical foundations'],
  ['Computer Architecture', 'Processor and memory systems'],
  ['Operating Systems', 'Kernel and systems concepts'],
  ['Computer Networks', 'Protocols and network architecture'],
] as const

export function LegacyAboutView({ role }: { role: 'guest' | 'admin' }) {
  const [profile, setProfile] = useState<Profile>(defaultProfile)
  const [interests, setInterests] = useState<Array<{ name: string; description: string }>>(
    defaultInterests.map(([name, description]) => ({ name, description })),
  )
  const [learning, setLearning] = useState<Array<{ name: string; description: string }>>(
    learningDefaults.map(([name, description]) => ({ name, description })),
  )
  const [projects, setProjects] = useState<Array<{ name: string; description: string; status: string }>>([])
  const [editingProfile, setEditingProfile] = useState(false)
  const [draftProfile, setDraftProfile] = useState(defaultProfile)
  const [newLearning, setNewLearning] = useState('')
  const [newProject, setNewProject] = useState('')
  const [newInterest, setNewInterest] = useState('')

  useEffect(() => {
    fetch('/api/profile', { credentials: 'same-origin' })
      .then((response) => response.ok ? response.json() : null)
      .then((value: { profile?: Profile } | null) => {
        if (!value?.profile) return
        setProfile(value.profile)
        setDraftProfile(value.profile)
      })
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    Promise.all([
      fetch('/api/about/learning', { credentials: 'same-origin' }).then((response) => response.ok ? response.json() : null),
      fetch('/api/about/projects', { credentials: 'same-origin' }).then((response) => response.ok ? response.json() : null),
      fetch('/api/about/interests', { credentials: 'same-origin' }).then((response) => response.ok ? response.json() : null),
    ]).then(([learningValue, projectValue, interestValue]: [Record<string, unknown> | null, Record<string, unknown> | null, Record<string, unknown> | null]) => {
      const learningRows = learningValue?.learning as Array<Record<string, unknown>> | undefined
      const projectRows = projectValue?.projects as Array<Record<string, unknown>> | undefined
      const interestRows = interestValue?.interests as Array<Record<string, unknown>> | undefined
      if (learningRows?.length) setLearning(learningRows.map((item) => ({ name: String(item.name ?? ''), description: String(item.description ?? '') })))
      if (projectRows) setProjects(projectRows.map((item) => ({ name: String(item.name ?? ''), description: String(item.description ?? ''), status: String(item.status ?? 'Idea') })))
      if (interestRows?.length) setInterests(interestRows.map((item) => ({ name: String(item.name ?? ''), description: String(item.description ?? '') })))
    }).catch(() => undefined)
  }, [role])

  const csrf = () => document.cookie.split('; ').find((item) => item.startsWith('ros_csrf='))?.split('=')[1] ?? ''

  const saveProfile = async (event: FormEvent) => {
    event.preventDefault()
    const response = await fetch('/api/profile', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrf() },
      body: JSON.stringify(draftProfile),
    })
    if (!response.ok) return
    setProfile(draftProfile)
    setEditingProfile(false)
  }

  const addInterest = async (event: FormEvent) => {
    event.preventDefault()
    if (!newInterest.trim()) return
    const response = await fetch('/api/about/interests', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrf() },
      body: JSON.stringify({ name: newInterest.trim(), description: '', visibility: 'public' }),
    })
    if (!response.ok) return
    setInterests((current) => [...current, { name: newInterest.trim(), description: '' }])
    setNewInterest('')
  }

  const addLearning = async (event: FormEvent) => {
    event.preventDefault()
    if (!newLearning.trim()) return
    const response = await fetch('/api/about/learning', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrf() },
      body: JSON.stringify({ name: newLearning.trim(), description: '', category: 'Learning', status: 'Learning', visibility: 'public' }),
    })
    if (!response.ok) return
    setLearning((current) => [...current, { name: newLearning.trim(), description: '' }])
    setNewLearning('')
  }

  const addProject = async (event: FormEvent) => {
    event.preventDefault()
    if (!newProject.trim()) return
    const response = await fetch('/api/about/projects', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrf() },
      body: JSON.stringify({ name: newProject.trim(), description: '', category: 'Experiment', status: 'Idea', visibility: 'private' }),
    })
    if (!response.ok) return
    setProjects((current) => [...current, { name: newProject.trim(), description: '', status: 'Idea' }])
    setNewProject('')
  }

  return (
    <div className="about-view">
      <header className="about-identity">
        <div className="about-monogram">{profile.displayName.charAt(0).toUpperCase() || 'T'}</div>
        <div>
          <p className="eyebrow">{profile.field} · {profile.country}</p>
          <h2>{profile.displayName}</h2>
        </div>
        {role === 'admin' && <button className="small-control" onClick={() => setEditingProfile((value) => !value)}>Edit profile</button>}
      </header>

      {role === 'admin' && editingProfile && (
        <form className="profile-editor" onSubmit={saveProfile}>
          <label>Display name<input value={draftProfile.displayName} onChange={(event) => setDraftProfile({ ...draftProfile, displayName: event.target.value })} /></label>
          <label>Country<input value={draftProfile.country} onChange={(event) => setDraftProfile({ ...draftProfile, country: event.target.value })} /></label>
          <label>Primary field<input value={draftProfile.field} onChange={(event) => setDraftProfile({ ...draftProfile, field: event.target.value })} /></label>
          <label className="wide-field">Introduction<textarea rows={10} value={draftProfile.intro} onChange={(event) => setDraftProfile({ ...draftProfile, intro: event.target.value })} /></label>
          <label className="wide-field">Long-term direction<textarea rows={5} value={draftProfile.direction} onChange={(event) => setDraftProfile({ ...draftProfile, direction: event.target.value })} /></label>
          <button className="primary-button" type="submit">Save profile</button>
        </form>
      )}

      {!editingProfile && (
        <>
          <section className="about-section">
            <p className="eyebrow">Introduction</p>
            <div className="about-prose">{profile.intro.split('\n\n').map((paragraph) => <p key={paragraph}>{paragraph}</p>)}</div>
          </section>

          <section className="about-section">
            <p className="eyebrow">Areas of Interest</p>
            {role === 'admin' && (
              <form className="inline-form" onSubmit={addInterest}>
                <input value={newInterest} onChange={(event) => setNewInterest(event.target.value)} placeholder="Add interest category" maxLength={120} />
                <button type="submit">Add</button>
              </form>
            )}
            <div className="interest-grid">
              {interests.map((item) => <article className="interest-card" key={item.name}><h3>{item.name}</h3><p>{item.description}</p></article>)}
            </div>
          </section>

          <section className="about-section">
            <p className="eyebrow">Currently Learning</p>
            {role === 'admin' && (
              <form className="inline-form" onSubmit={addLearning}>
                <input value={newLearning} onChange={(event) => setNewLearning(event.target.value)} placeholder="Add learning entry" maxLength={120} />
                <button type="submit">Add</button>
              </form>
            )}
            <div className="learning-grid">
              {learning.map((item) => <article className="learning-card" key={item.name}><strong>{item.name}</strong><p>{item.description}</p></article>)}
            </div>
          </section>

          <section className="about-section">
            <p className="eyebrow">Projects & Experiments</p>
            {role === 'admin' && (
              <form className="inline-form" onSubmit={addProject}>
                <input value={newProject} onChange={(event) => setNewProject(event.target.value)} placeholder="Add project direction" maxLength={180} />
                <button type="submit">Add</button>
              </form>
            )}
            {projects.length ? (
              <div className="project-grid">
                {projects.map((project) => <article className="project-card" key={project.name}><span>{project.status}</span><h3>{project.name}</h3><p>{project.description || 'Project direction not yet documented.'}</p></article>)}
              </div>
            ) : <p className="muted-copy">Project directions will appear here when they are added.</p>}
          </section>

          <section className="about-section direction-section">
            <p className="eyebrow">Academic & Long-Term Direction</p>
            <div className="about-prose">{profile.direction.split('\n\n').map((paragraph) => <p key={paragraph}>{paragraph}</p>)}</div>
          </section>
        </>
      )}
    </div>
  )
}

type MarkdownProfile = {
  displayName: string
  country: string
  field: string
  profileMarkdown: string
  avatarUrl: string | null
}

const defaultMarkdownProfile: MarkdownProfile = {
  displayName: 'Trí Dũng',
  country: 'Vietnam',
  field: 'Computer Science',
  profileMarkdown: '',
  avatarUrl: null,
}

function AboutView({ role }: { role: 'guest' | 'admin' }) {
  const [profile, setProfile] = useState<MarkdownProfile>(defaultMarkdownProfile)
  const [draftProfile, setDraftProfile] = useState(defaultMarkdownProfile)
  const [editing, setEditing] = useState(false)
  const [mode, setMode] = useState<MarkdownMode>('split')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    fetch('/api/profile', { credentials: 'same-origin' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Unable to load profile')
        return await response.json() as { profile?: MarkdownProfile }
      })
      .then((value) => {
        if (!value.profile) return
        setProfile(value.profile)
        setDraftProfile(value.profile)
      })
      .catch(() => setError('Unable to load profile. Please refresh to try again.'))
  }, [])

  const saveProfile = async (event?: FormEvent) => {
    event?.preventDefault()
    setSaving(true)
    setError('')
    const csrf = document.cookie.split('; ').find((item) => item.startsWith('ros_csrf='))?.split('=')[1] ?? ''
    try {
      const response = await fetch('/api/profile', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', 'x-csrf-token': csrf },
        body: JSON.stringify(draftProfile),
      })
      const value = await response.json() as { error?: string }
      if (!response.ok) throw new Error(value.error ?? 'Unable to save profile')
      setProfile(draftProfile)
      setEditing(false)
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to save profile')
    } finally {
      setSaving(false)
    }
  }

  const unsaved = JSON.stringify(profile) !== JSON.stringify(draftProfile)
  return (
    <div className="about-view">
      <header className="about-identity">
        {profile.avatarUrl
          ? <img className="about-avatar" src={profile.avatarUrl} alt="" />
          : <div className="about-monogram">{profile.displayName.charAt(0).toUpperCase() || 'T'}</div>}
        <div>
          <p className="eyebrow">{profile.field} · {profile.country}</p>
          <h2>{profile.displayName}</h2>
        </div>
        {role === 'admin' && <button className="small-control" type="button" onClick={() => { setEditing((current) => !current); setError('') }}>{editing ? 'Close editor' : 'Edit profile'}</button>}
      </header>
      {error && <p className="inline-error" role="alert">{error}</p>}
      {role === 'admin' && editing ? (
        <div className="profile-writing">
          <div className="profile-metadata">
            <label>Display name<input value={draftProfile.displayName} onChange={(event) => setDraftProfile({ ...draftProfile, displayName: event.target.value })} /></label>
            <label>Country<input value={draftProfile.country} onChange={(event) => setDraftProfile({ ...draftProfile, country: event.target.value })} /></label>
            <label>Primary field<input value={draftProfile.field} onChange={(event) => setDraftProfile({ ...draftProfile, field: event.target.value })} /></label>
            <label>Avatar URL (optional)<input value={draftProfile.avatarUrl ?? ''} onChange={(event) => setDraftProfile({ ...draftProfile, avatarUrl: event.target.value || null })} /></label>
          </div>
          <p className="markdown-save-state">{unsaved ? 'Unsaved changes' : 'All changes saved'}</p>
          <Suspense fallback={<p className="muted-copy">Loading Markdown editor…</p>}>
            <MarkdownDocumentEditor
              value={draftProfile.profileMarkdown}
              onChange={(profileMarkdown) => setDraftProfile((current) => ({ ...current, profileMarkdown }))}
              mode={mode}
              onModeChange={setMode}
              onSave={() => void saveProfile()}
            />
          </Suspense>
          <div className="markdown-form-actions">
            <button type="button" className="primary-button" disabled={saving || !unsaved} onClick={() => void saveProfile()}>{saving ? 'Saving…' : 'Save profile'}</button>
          </div>
        </div>
      ) : (
        <section className="about-section profile-public-document">
          <Suspense fallback={<p className="muted-copy">Loading profile…</p>}>
            <MarkdownDocumentPreview value={profile.profileMarkdown} />
          </Suspense>
        </section>
      )}
    </div>
  )
}

type RssSource = {
  id: string
  title: string
  feed_url: string
  site_url?: string
  description?: string
  category_id?: string
  feed_type?: string
  enabled?: number
  last_fetched_at?: number
  last_successful_fetch_at?: number
  last_error?: string
  article_count?: number
}

function DesktopMusicPlayer({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const shuffleQueue = useRef<number[]>([])
  const trackHistory = useRef<number[]>([])
  const resumePlayback = useRef(false)
  const volumeRef = useRef(0.35)
  const [trackIndex, setTrackIndex] = useState(() => Math.floor(Math.random() * musicTracks.length))
  const [playing, setPlaying] = useState(false)
  const [shuffle, setShuffle] = useState(true)
  const [duration, setDuration] = useState(0)
  const [currentTime, setCurrentTime] = useState(0)
  const [volume, setVolume] = useState(0.35)
  const [error, setError] = useState('')
  const track = musicTracks[trackIndex]

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volumeRef.current
  }, [])

  useEffect(() => {
    if (!resumePlayback.current || !audioRef.current) return
    resumePlayback.current = false
    audioRef.current.play().catch((reason: unknown) => {
      setPlaying(false)
      setError(reason instanceof Error ? reason.message : 'Playback could not start')
    })
  }, [trackIndex])

  const nextTrack = (continuePlayback = playing) => {
    let nextIndex: number
    if (shuffle) {
      if (!shuffleQueue.current.length) {
        const nextTracks = musicTracks.map((_, index) => index).filter((index) => index !== trackIndex)
        for (let index = nextTracks.length - 1; index > 0; index -= 1) {
          const swapIndex = Math.floor(Math.random() * (index + 1))
          ;[nextTracks[index], nextTracks[swapIndex]] = [nextTracks[swapIndex], nextTracks[index]]
        }
        shuffleQueue.current = nextTracks
      }
      nextIndex = shuffleQueue.current.pop() ?? (trackIndex + 1) % musicTracks.length
    } else {
      nextIndex = (trackIndex + 1) % musicTracks.length
    }
    trackHistory.current.push(trackIndex)
    resumePlayback.current = continuePlayback
    setTrackIndex(nextIndex)
    setCurrentTime(0)
    setDuration(0)
  }

  const previousTrack = () => {
    const previousIndex = trackHistory.current.pop() ?? (trackIndex + musicTracks.length - 1) % musicTracks.length
    shuffleQueue.current = shuffleQueue.current.filter((index) => index !== previousIndex)
    trackHistory.current.push(trackIndex)
    resumePlayback.current = playing
    setTrackIndex(previousIndex)
    setCurrentTime(0)
    setDuration(0)
  }

  const toggleShuffle = () => {
    shuffleQueue.current = []
    setShuffle((enabled) => !enabled)
  }

  const togglePlayback = async () => {
    const audio = audioRef.current
    if (!audio) return
    setError('')
    if (!audio.paused) {
      audio.pause()
      setPlaying(false)
      return
    }
    try {
      await audio.play()
      setPlaying(true)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Playback could not start')
    }
  }

  const seek = (event: ChangeEvent<HTMLInputElement>) => {
    const time = Number(event.target.value)
    if (audioRef.current) audioRef.current.currentTime = time
    setCurrentTime(time)
  }

  const changeVolume = (event: ChangeEvent<HTMLInputElement>) => {
    const nextVolume = Number(event.target.value)
    volumeRef.current = nextVolume
    setVolume(nextVolume)
    if (audioRef.current) audioRef.current.volume = nextVolume
  }

  const formatTime = (time: number) => `${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, '0')}`

  if (!track) {
    return (
      <>
        <button className={`taskbar-control${open ? ' selected' : ''}`} aria-expanded={open} aria-label="Open music player" onClick={onToggle}>
          <Disc3 size={16} /><span>Music</span>
        </button>
        {open && <aside className="taskbar-popover music-popover" aria-label="Music player">
          <p>No audio tracks are bundled in this public copy.</p>
        </aside>}
      </>
    )
  }

  return (
    <>
      <audio
        ref={audioRef}
        src={track.url}
        preload="metadata"
        onLoadedMetadata={(event) => setDuration(event.currentTarget.duration || 0)}
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => nextTrack(true)}
        onError={() => setError(`Unable to load ${track.title}`)}
      />
      <button className={`taskbar-control${open ? ' selected' : ''}`} aria-expanded={open} aria-label="Open music player" onClick={onToggle}>
        <Disc3 size={16} className={playing ? 'taskbar-vinyl-spinning' : ''} /><span>Music</span>
        {playing && <i className="taskbar-playing-dot" />}
      </button>
      {open && <aside className="taskbar-popover music-popover" aria-label="Music player">
        <div className="music-popover-heading">
          <div className={`vinyl-record${playing ? ' playing' : ''}`} aria-hidden="true"><span /></div>
          <div className="music-popover-track">
            <span>NOW PLAYING</span><strong title={track.title}>{track.title}</strong><small>{playing ? 'Playing' : 'Paused'} · Shuffle {shuffle ? 'on' : 'off'}</small>
          </div>
        </div>
        <div className="music-popover-progress">
          <input type="range" min="0" max={duration || 1} step="1" value={Math.min(currentTime, duration || 1)} onChange={seek} aria-label="Seek music" />
          <div><span>{formatTime(currentTime)}</span><span>{formatTime(duration)}</span></div>
        </div>
        <div className="music-popover-controls">
          <button onClick={previousTrack} aria-label="Previous track"><SkipBack size={16} /></button>
          <button className="music-play-button" onClick={togglePlayback} aria-label={playing ? 'Pause music' : 'Play music'}>
            {playing ? <Pause size={17} /> : <Play size={17} />}
          </button>
          <button onClick={() => nextTrack()} aria-label="Next track"><SkipForward size={16} /></button>
          <button className={shuffle ? 'shuffle-active' : ''} onClick={toggleShuffle} aria-label="Toggle shuffle" aria-pressed={shuffle}><Shuffle size={15} /></button>
          <label aria-label="Music volume"><span>VOL</span><input type="range" min="0" max="1" step="0.05" value={volume} onChange={changeVolume} aria-label="Volume" /></label>
        </div>
        {(error) && <p className="player-status">{error}</p>}
      </aside>}
    </>
  )
}

type WeatherLocation = {
  name: string
  region?: string
  country: string
  latitude: number
  longitude: number
}

type WeatherDay = { date: string; code: number; high: number; low: number }
type WeatherSnapshot = {
  temperature: number
  feelsLike: number
  humidity: number
  wind: number
  code: number
  days: WeatherDay[]
}

type OpenMeteoForecast = {
  current?: {
    temperature_2m?: number
    apparent_temperature?: number
    relative_humidity_2m?: number
    wind_speed_10m?: number
    weather_code?: number
  }
  daily?: {
    time?: string[]
    weather_code?: number[]
    temperature_2m_max?: number[]
    temperature_2m_min?: number[]
  }
}

type OpenMeteoGeocoding = {
  results?: Array<{
    name?: string
    admin1?: string
    country?: string
    latitude?: number
    longitude?: number
  }>
}

function WeatherIcon({ code, size = 22 }: { code: number; size?: number }) {
  if (code === 0) return <Sun size={size} />
  if (code <= 2) return <CloudSun size={size} />
  if (code === 45 || code === 48) return <CloudFog size={size} />
  if (code >= 51 && code <= 57) return <CloudDrizzle size={size} />
  if (code >= 61 && code <= 67 || code >= 80 && code <= 82) return <CloudRain size={size} />
  if (code >= 71 && code <= 77 || code === 85 || code === 86) return <CloudSnow size={size} />
  if (code >= 95) return <CloudLightning size={size} />
  return <Cloud size={size} />
}

function describeWeather(code: number) {
  if (code === 0) return 'Clear sky'
  if (code === 1) return 'Mainly clear'
  if (code === 2) return 'Partly cloudy'
  if (code === 3) return 'Overcast'
  if (code === 45 || code === 48) return 'Fog'
  if (code >= 51 && code <= 57) return 'Drizzle'
  if (code >= 61 && code <= 67) return 'Rain'
  if (code >= 71 && code <= 77 || code === 85 || code === 86) return 'Snow'
  if (code >= 80 && code <= 82) return 'Rain showers'
  if (code >= 95) return 'Thunderstorm'
  return 'Conditions unavailable'
}

function WeatherWidget({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const [location, setLocation] = useState<WeatherLocation>({
    name: 'Ho Chi Minh City',
    region: 'Ho Chi Minh',
    country: 'Vietnam',
    latitude: 10.8231,
    longitude: 106.6297,
  })
  const [forecast, setForecast] = useState<WeatherSnapshot | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState('')
  const [cityQuery, setCityQuery] = useState('')
  const [searching, setSearching] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    const params = new URLSearchParams({
      latitude: String(location.latitude),
      longitude: String(location.longitude),
      current: 'temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min',
      timezone: 'auto',
      forecast_days: '3',
    })
    void fetch(`https://api.open-meteo.com/v1/forecast?${params}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Weather service returned ${response.status}`)
        return await response.json() as OpenMeteoForecast
      })
      .then((data) => {
        const current = data.current
        const daily = data.daily
        const temperature = current?.temperature_2m
        const feelsLike = current?.apparent_temperature
        const humidity = current?.relative_humidity_2m
        const wind = current?.wind_speed_10m
        const code = current?.weather_code
        if (
          !daily?.time?.length
          || !daily.weather_code
          || !daily.temperature_2m_max
          || !daily.temperature_2m_min
          || typeof temperature !== 'number' || !Number.isFinite(temperature)
          || typeof feelsLike !== 'number' || !Number.isFinite(feelsLike)
          || typeof humidity !== 'number' || !Number.isFinite(humidity)
          || typeof wind !== 'number' || !Number.isFinite(wind)
          || typeof code !== 'number' || !Number.isFinite(code)
        ) {
          throw new Error('Weather service returned incomplete data')
        }
        const days = daily.time.map((date, index) => ({
          date,
          code: daily.weather_code?.[index] ?? Number.NaN,
          high: daily.temperature_2m_max?.[index] ?? Number.NaN,
          low: daily.temperature_2m_min?.[index] ?? Number.NaN,
        })).filter((day) => Number.isFinite(day.code) && Number.isFinite(day.high) && Number.isFinite(day.low))
        if (!days.length) throw new Error('Weather service returned no forecast')
        setForecast({
          temperature,
          feelsLike,
          humidity,
          wind,
          code,
          days,
        })
        setStatus('ready')
        setError('')
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return
        setStatus('error')
        setError(reason instanceof Error ? reason.message : 'Unable to load weather')
      })
    return () => controller.abort()
  }, [location])

  const searchCity = async (event: FormEvent) => {
    event.preventDefault()
    const query = cityQuery.trim()
    if (!query) {
      setError('Enter a city name to search.')
      return
    }
    setSearching(true)
    setError('')
    try {
      const params = new URLSearchParams({ name: query, count: '1', language: 'en', format: 'json' })
      const response = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${params}`)
      if (!response.ok) throw new Error(`Location search returned ${response.status}`)
      const data = await response.json() as OpenMeteoGeocoding
      const result = data.results?.[0]
      if (
        !result?.name
        || !result.country
        || typeof result.latitude !== 'number' || !Number.isFinite(result.latitude)
        || typeof result.longitude !== 'number' || !Number.isFinite(result.longitude)
      ) {
        throw new Error(`No location found for “${query}”.`)
      }
      setLocation({
        name: result.name,
        region: result.admin1,
        country: result.country,
        latitude: result.latitude,
        longitude: result.longitude,
      })
      setForecast(null)
      setStatus('loading')
      setCityQuery('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to search for that city')
    } finally {
      setSearching(false)
    }
  }

  const place = [location.name, location.region && location.region !== location.name ? location.region : '', location.country]
    .filter(Boolean)
    .join(', ')

  return <>
    <button className={`taskbar-control weather-control${open ? ' selected' : ''}`} aria-expanded={open} aria-label="Open weather widget" onClick={onToggle}>
      <WeatherIcon code={forecast?.code ?? 2} size={16} />
      {status === 'ready' && forecast ? <span>{Math.round(forecast.temperature)}°</span> : <span>Weather</span>}
    </button>
    {open && <aside className="taskbar-popover weather-popover" aria-label="Weather widget">
      <form className="weather-search" onSubmit={(event) => void searchCity(event)}>
        <MapPin size={14} aria-hidden="true" />
        <input value={cityQuery} onChange={(event) => setCityQuery(event.target.value)} placeholder="Search a city" aria-label="Search a city for weather" />
        <button type="submit" disabled={searching} aria-label="Search city"><Search size={15} /></button>
      </form>
      {error && <p className="weather-error" role="alert">{error}</p>}
      {status === 'loading' && <p className="weather-message" role="status">Loading weather…</p>}
      {status === 'error' && !error && <p className="weather-message">Weather is unavailable right now.</p>}
      {forecast && <div className="weather-content">
        <div className="weather-current">
          <div className="weather-condition-icon"><WeatherIcon code={forecast.code} size={34} /></div>
          <div className="weather-current-copy">
            <p title={place}>{location.name}, {location.country}</p>
            <strong>{Math.round(forecast.temperature)}°</strong>
            <span>{describeWeather(forecast.code)}</span>
          </div>
        </div>
        <div className="weather-details">
          <span>Feels like <b>{Math.round(forecast.feelsLike)}°</b></span>
          <span><Droplets size={12} /> <b>{Math.round(forecast.humidity)}%</b></span>
          <span>Wind <b>{Math.round(forecast.wind)} km/h</b></span>
        </div>
        <div className="weather-days">
          {forecast.days.map((day, index) => (
            <div className="weather-day" key={day.date}>
              <span>{index === 0 ? 'Today' : new Date(`${day.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short' })}</span>
              <WeatherIcon code={day.code} size={17} />
              <b>{Math.round(day.high)}° <small>{Math.round(day.low)}°</small></b>
            </div>
          ))}
        </div>
      </div>}
      <a className="weather-attribution" href="https://open-meteo.com/" target="_blank" rel="noreferrer">Weather data by Open-Meteo</a>
    </aside>}
  </>
}

type RssArticle = {
  id: string
  title: string
  source_title: string
  source_url?: string
  author?: string
  description?: string
  content?: string
  media_json?: string
  url?: string
  published_at?: number
  is_read?: number
  is_starred?: number
  is_saved?: number
  category_id?: string
  doi?: string
  arxiv_id?: string
  keywords?: string
}

type RssValidationFailure = { title: string; feedUrl: string; reason: string }
type RssMedia = { kind: 'image' | 'video' | 'audio'; url: string; title?: string; mimeType?: string }

function highlightRssCode(root: HTMLElement) {
  const keywords = new Set(['alignas','alignof','auto','bool','break','case','catch','char','class','const','constexpr','continue','default','do','double','else','enum','explicit','extern','false','float','for','friend','if','inline','int','long','namespace','new','nullptr','operator','private','protected','public','return','short','signed','sizeof','static','struct','switch','template','this','throw','true','try','typedef','typename','union','unsigned','using','virtual','void','volatile','while','fn','let','mut','impl','trait','pub','async','await','def','import','from','as','pass','None','True','False'])
  const tokenPattern = /(\/\/[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_]\w*\b)/g
  for (const code of Array.from(root.querySelectorAll('pre code'))) {
    const source = code.textContent ?? ''
    if (!source || source.length > 40_000) continue
    const fragment = root.ownerDocument.createDocumentFragment()
    let cursor = 0
    for (const match of source.matchAll(tokenPattern)) {
      const token = match[0]
      const index = match.index ?? 0
      if (index > cursor) fragment.append(source.slice(cursor, index))
      const span = root.ownerDocument.createElement('span')
      span.className = token.startsWith('//') || token.startsWith('#') || token.startsWith('/*')
        ? 'tok-comment'
        : /^[("'`]/.test(token)
          ? 'tok-string'
          : /^\d/.test(token)
            ? 'tok-number'
            : keywords.has(token)
              ? 'tok-keyword'
              : 'tok-identifier'
      span.textContent = token
      fragment.append(span)
      cursor = index + token.length
    }
    if (cursor < source.length) fragment.append(source.slice(cursor))
    code.replaceChildren(fragment)
    if (code.className.startsWith('language-')) code.setAttribute('data-language', code.className.slice(9))
  }
}

function sanitizeRssHtml(markup: string, baseUrl: string) {
  if (typeof DOMParser === 'undefined') return ''
  const document = new DOMParser().parseFromString(markup, 'text/html')
  const allowedTags = new Set(['A','ABBR','ARTICLE','B','BLOCKQUOTE','BR','CITE','CODE','DD','DEL','DIV','DL','DT','EM','FIGCAPTION','FIGURE','H1','H2','H3','H4','H5','H6','HR','I','IMG','LI','MARK','OL','P','PRE','S','SECTION','SMALL','SOURCE','SPAN','STRONG','SUB','SUP','TABLE','TBODY','TD','TFOOT','TH','THEAD','TIME','TR','U','UL','VIDEO','AUDIO'])
  const blockedTags = new Set(['SCRIPT','STYLE','IFRAME','OBJECT','EMBED','FORM','INPUT','BUTTON','SVG','MATH'])
  const safeUrl = (value: string) => {
    try {
      const base = new URL(baseUrl || 'https://example.invalid/')
      const resolved = new URL(value, base)
      return ['http:', 'https:'].includes(resolved.protocol) ? resolved.toString() : null
    } catch {
      return null
    }
  }
  const allowedAttributes: Record<string, string[]> = {
    A: ['href','title','target','rel'],
    ABBR: ['title'],
    BLOCKQUOTE: ['cite'],
    CODE: ['class'],
    IMG: ['src','alt','title','width','height','loading'],
    LI: ['value'],
    OL: ['start','reversed'],
    SOURCE: ['src','type'],
    TD: ['colspan','rowspan'],
    TH: ['colspan','rowspan','scope'],
    TIME: ['datetime'],
    VIDEO: ['src','poster','controls','width','height','preload'],
    AUDIO: ['src','controls','preload'],
  }
  const sanitizeChildren = (parent: Element) => {
    for (const child of Array.from(parent.children)) {
      if (blockedTags.has(child.tagName)) {
        child.remove()
        continue
      }
      if (!allowedTags.has(child.tagName)) {
        sanitizeChildren(child)
        child.replaceWith(...Array.from(child.childNodes))
        continue
      }
      const allowed = new Set(allowedAttributes[child.tagName] ?? [])
      for (const attribute of Array.from(child.attributes)) {
        const name = attribute.name.toLowerCase()
        if (!allowed.has(name)) {
          child.removeAttribute(attribute.name)
          continue
        }
        if (['href','src','poster','cite'].includes(name)) {
          const resolved = safeUrl(attribute.value)
          if (resolved) child.setAttribute(name, resolved)
          else child.removeAttribute(attribute.name)
        }
        if (name === 'class' && !(child.tagName === 'CODE' && /^language-[\w+#.-]+$/.test(attribute.value))) {
          child.removeAttribute(attribute.name)
        }
      }
      if (child.tagName === 'CODE' && child.className && !/^language-[\w+#.-]+$/.test(child.className)) child.removeAttribute('class')
      if (child.tagName === 'A' && child.getAttribute('target') === '_blank') child.setAttribute('rel', 'noopener noreferrer')
      if (child.tagName === 'IMG') child.setAttribute('loading', 'lazy')
      sanitizeChildren(child)
    }
  }
  sanitizeChildren(document.body)
  renderRssBodyMath(document.body)
  highlightRssCode(document.body)
  return document.body.innerHTML
}

function RssMathTitle({ title }: { title: string }) {
  return <span dangerouslySetInnerHTML={{ __html: renderRssTitleMarkup(title) }} />
}

function RssArticleBody({ article, scale }: { article: RssArticle; scale: number }) {
  const markup = article.content || article.description || ''
  const safeHtml = useMemo(() => sanitizeRssHtml(markup, article.url || article.source_url || ''), [article.source_url, article.url, markup])
  let media: RssMedia[] = []
  try {
    const parsed: unknown = JSON.parse(article.media_json || '[]')
    if (Array.isArray(parsed)) {
      media = parsed.filter((item): item is RssMedia => Boolean(
        item && typeof item === 'object'
        && ['image','video','audio'].includes(String((item as RssMedia).kind))
        && typeof (item as RssMedia).url === 'string'
        && /^https?:\/\//i.test((item as RssMedia).url),
      ))
    }
  } catch {
    media = []
  }

  return (
    <div className="rss-book-body" style={{ fontSize: `${16 * scale}px` }}>
      {safeHtml
        ? <div className="rss-rich-content" dangerouslySetInnerHTML={{ __html: safeHtml }} />
        : <p>{article.description || 'No article text was provided by this source.'}</p>}
      {media.length > 0 && (
        <div className="rss-media-attachments">
          {media.map((item, index) => item.kind === 'image'
            ? <figure key={`${item.url}-${index}`}><img src={item.url} alt={item.title || 'Article illustration'} loading="lazy" /><figcaption>{item.title || 'Illustration'}</figcaption></figure>
            : item.kind === 'video'
              ? <video key={`${item.url}-${index}`} controls preload="metadata" src={item.url}>{item.title || 'Article video'}</video>
              : <audio key={`${item.url}-${index}`} controls preload="metadata" src={item.url}>{item.title || 'Article audio'}</audio>)}
        </div>
      )}
    </div>
  )
}

function FlipClock({ date }: { date: Date }) {
  const display = date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
  return (
    <time className="home-clock flip-clock" dateTime={date.toISOString()} aria-label={display}>
      {Array.from(display).map((character, index) => character === ':'
        ? <span className="flip-separator" key={`separator-${index}`} aria-hidden="true">:</span>
        : (
          <span className="flip-digit" key={`${index}-${character}`} aria-hidden="true">
            <span className="flip-half flip-upper"><span className="flip-glyph">{character}</span></span>
            <span className="flip-half flip-lower"><span className="flip-glyph">{character}</span></span>
            <span className="flip-flap flip-flap-upper"><span className="flip-glyph">{character}</span></span>
            <span className="flip-flap flip-flap-lower"><span className="flip-glyph">{character}</span></span>
          </span>
        ))}
    </time>
  )
}

function LandingRssWidget({ role, open, onToggle, onOpen }: { role: 'guest' | 'admin'; open: boolean; onToggle: () => void; onOpen: () => void }) {
  const [articles, setArticles] = useState<RssArticle[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    if (role !== 'admin') return
    fetch('/api/rss/articles?filter=all', { credentials: 'same-origin' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Unable to load private RSS updates')
        return await response.json() as { articles?: RssArticle[] }
      })
      .then((value) => setArticles((value.articles ?? []).slice(0, 5)))
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : 'Unable to load RSS updates'))
  }, [role])

  return <>
    <button className={`taskbar-control${open ? ' selected' : ''}`} aria-expanded={open} aria-label="Open RSS brief" onClick={onToggle}>
      <Newspaper size={15} /><span>Brief</span>
    </button>
    {open && <aside className="taskbar-popover rss-popover" aria-label="Research RSS updates">
      <div className="landing-rss-heading">
        <div><p className="eyebrow">RESEARCH DESK</p><h2>RSS brief</h2></div>
        <button onClick={onOpen}>Open reader <ChevronRight size={14} /></button>
      </div>
      {role !== 'admin' ? <p className="landing-rss-private">Sign in to view your private research feeds.</p>
        : error ? <p className="landing-rss-private">{error}</p>
          : articles.length ? articles.slice(0, 2).map((article) => (
            <button className="landing-rss-item" key={article.id} onClick={onOpen}>
              <strong><RssMathTitle title={article.title} /></strong>
              <span>{article.source_title}{article.published_at ? ` · ${new Date(article.published_at * 1000).toLocaleDateString()}` : ''}</span>
            </button>
          )) : <p className="landing-rss-private">No articles yet. Refresh your subscriptions in the RSS Reader.</p>}
    </aside>}
  </>
}

function RssReaderView({ role }: { role: 'guest' | 'admin' }) {
  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>([])
  const [sources, setSources] = useState<RssSource[]>([])
  const [validationFailures, setValidationFailures] = useState<RssValidationFailure[]>([])
  const [articles, setArticles] = useState<RssArticle[]>([])
  const [selected, setSelected] = useState<RssArticle | null>(null)
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [sourceFilter, setSourceFilter] = useState('')
  const [feedUrl, setFeedUrl] = useState('')
  const [sourceTitle, setSourceTitle] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [message, setMessage] = useState('')
  const [manageOpen, setManageOpen] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [readingScale, setReadingScale] = useState(1)
  const autoRefreshStarted = useRef(false)

  const csrf = () => document.cookie.split('; ').find((item) => item.startsWith('ros_csrf='))?.split('=')[1] ?? ''

  const loadSources = useCallback(() => {
    if (role !== 'admin') return
    Promise.all([
      fetch('/api/rss/categories', { credentials: 'same-origin' }).then((response) => response.ok ? response.json() : null),
      fetch('/api/rss/sources', { credentials: 'same-origin' }).then((response) => response.ok ? response.json() : null),
    ]).then(([categoryValue, sourceValue]: [Record<string, unknown> | null, Record<string, unknown> | null]) => {
      setCategories((categoryValue?.categories as Array<{ id: string; name: string }> | undefined) ?? [])
      setSources((sourceValue?.sources as RssSource[] | undefined) ?? [])
      setValidationFailures((sourceValue?.validationFailures as RssValidationFailure[] | undefined) ?? [])
    }).catch(() => undefined)
  }, [role])

  const loadArticles = useCallback(() => {
    if (role !== 'admin') return
    const params = new URLSearchParams({ filter })
    if (query.trim()) params.set('q', query.trim())
    if (categoryFilter) params.set('category', categoryFilter)
    if (sourceFilter) params.set('source', sourceFilter)
    fetch(`/api/rss/articles?${params.toString()}`, { credentials: 'same-origin' })
      .then((response) => response.ok ? response.json() : null)
      .then((value: { articles?: RssArticle[] } | null) => {
        setArticles(value?.articles ?? [])
        setSelected((current) => current ? (value?.articles ?? []).find((article) => article.id === current.id) ?? null : null)
      })
      .catch(() => setArticles([]))
  }, [categoryFilter, filter, query, role, sourceFilter])

  useEffect(() => {
    loadSources()
  }, [loadSources])

  useEffect(() => {
    loadArticles()
  }, [loadArticles])

  const addSource = async (event: FormEvent) => {
    event.preventDefault()
    setMessage('')
    const response = await fetch('/api/rss/sources', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrf() },
      body: JSON.stringify({ title: sourceTitle, feedUrl, categoryId, enabled: true }),
    })
    const value = await response.json() as { error?: string }
    if (!response.ok) { setMessage(value.error ?? 'Unable to add source'); return }
    setFeedUrl('')
    setSourceTitle('')
    setMessage('Source added')
    loadSources()
  }

  const refreshSource = async (source: RssSource) => {
    setMessage(`Refreshing ${source.title}…`)
    const response = await fetch(`/api/rss/sources/${source.id}/refresh`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'x-csrf-token': csrf() },
    })
    const value = await response.json() as { error?: string; imported?: number; feedType?: string }
    setMessage(response.ok ? `${value.imported ?? 0} articles refreshed (${value.feedType ?? source.feed_type})` : value.error ?? 'Refresh failed')
    loadSources()
    loadArticles()
  }

  const refreshAll = useCallback(async () => {
    const activeSources = sources.filter((source) => source.enabled !== 0)
    setRefreshing(true)
    setMessage('Refreshing all active sources…')
    let succeeded = 0
    const failures: string[] = []
    try {
      for (const source of activeSources) {
        try {
          const response = await fetch(`/api/rss/sources/${source.id}/refresh`, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'x-csrf-token': csrf() },
          })
          if (response.ok) succeeded += 1
          else {
            const value = await response.json() as { error?: string }
            failures.push(`${source.title}: ${value.error ?? 'refresh failed'}`)
          }
        } catch (reason) {
          failures.push(`${source.title}: ${reason instanceof Error ? reason.message : 'network error'}`)
        }
      }
    } finally {
      setRefreshing(false)
    }
    setMessage(failures.length ? `Refreshed ${succeeded}/${activeSources.length}. ${failures.join('; ')}` : `Refreshed ${succeeded} sources`)
    loadSources()
    loadArticles()
  }, [loadArticles, loadSources, sources])

  useEffect(() => {
    if (role !== 'admin' || autoRefreshStarted.current) return
    const activeSources = sources.filter((source) => source.enabled !== 0)
    if (!activeSources.length || activeSources.some((source) => source.last_successful_fetch_at)) return
    autoRefreshStarted.current = true
    const timer = window.setTimeout(() => { void refreshAll() }, 0)
    return () => window.clearTimeout(timer)
  }, [refreshAll, role, sources])

  const removeSource = async (source: RssSource) => {
    const response = await fetch(`/api/rss/sources/${source.id}`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: { 'x-csrf-token': csrf() },
    })
    if (response.ok) {
      setSources((current) => current.filter((item) => item.id !== source.id))
      loadArticles()
    }
  }

  const setArticleState = async (article: RssArticle, patch: { isRead?: boolean; isStarred?: boolean }) => {
    const response = await fetch(`/api/rss/articles/${article.id}/state`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrf() },
      body: JSON.stringify(patch),
    })
    if (!response.ok) {
      const value = await response.json() as { error?: string }
      setMessage(value.error ?? 'Unable to update article state')
      return
    }
    loadArticles()
  }

  const saveArticle = async (article: RssArticle) => {
    const response = article.is_saved
      ? await fetch(`/api/rss/saved/${article.id}`, {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: { 'x-csrf-token': csrf() },
      })
      : await fetch('/api/rss/saved', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', 'x-csrf-token': csrf() },
        body: JSON.stringify({ articleId: article.id }),
      })
    if (!response.ok) {
      const value = await response.json() as { error?: string }
      setMessage(value.error ?? 'Unable to update saved research')
      return
    }
    loadArticles()
  }

  const openArticle = (article: RssArticle) => {
    setSelected(article)
    if (!article.is_read) setArticleState(article, { isRead: true })
  }

  const unreadCount = articles.filter((article) => !article.is_read).length
  const plainDescription = (value = '') => value.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').slice(0, 420)

  if (role !== 'admin') {
    return (
      <div className="module-view">
        <div><p className="eyebrow">Private Research</p><h2>RSS Reader</h2><p className="module-description">Sign in to manage subscriptions and reading history.</p></div>
        <div className="empty-state"><LockKeyhole size={28} /><p>Admin view</p><span>RSS Reader is private by default.</span></div>
      </div>
    )
  }

  return (
    <div className="rss-reader">
      <aside className="rss-sidebar">
        <div className="rss-sidebar-head"><strong>RSS Reader</strong><button onClick={() => setManageOpen((value) => !value)} aria-label="Manage sources">Manage</button></div>
        <div className="rss-nav">
          {[
            ['all', 'All Feeds'],
            ['unread', `Unread · ${unreadCount}`],
            ['starred', 'Starred'],
            ['saved', 'Saved Research'],
            ['read', 'Recently Read'],
          ].map(([id, label]) => <button className={filter === id ? 'selected' : ''} key={id} onClick={() => setFilter(id)}>{label}</button>)}
        </div>
        <p className="rss-section-label">Categories</p>
        <div className="rss-nav">
          <button className={!categoryFilter ? 'selected' : ''} onClick={() => setCategoryFilter('')}>All categories</button>
          {categories.map((category) => <button className={categoryFilter === category.id ? 'selected' : ''} key={category.id} onClick={() => { setCategoryFilter(category.id); setSourceFilter('') }}>{category.name}</button>)}
        </div>
        <p className="rss-section-label">Sources</p>
        <div className="rss-sources">
          {sources.map((source) => (
            <button className={sourceFilter === source.id ? 'selected' : ''} key={source.id} onClick={() => { setSourceFilter(source.id); setCategoryFilter('') }}>
              <span>{source.title}</span>
              {source.last_error && <b title={source.last_error}>!</b>}
            </button>
          ))}
        </div>
      </aside>

      <section className="rss-list">
        <div className="rss-list-head">
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search articles…" aria-label="Search articles" />
          <button onClick={refreshAll} disabled={refreshing || sources.every((source) => source.enabled === 0)}>{refreshing ? 'Refreshing…' : 'Refresh all'}</button>
        </div>
        {message && <p className="rss-statusline" role="status">{message}</p>}
        <div className="rss-article-list">
          {articles.map((article) => (
            <button className={`rss-article-item ${selected?.id === article.id ? 'selected' : ''}`} key={article.id} onClick={() => openArticle(article)}>
              <span className="rss-read-dot">{article.is_read ? '' : '•'}</span>
              <span>
                <strong><RssMathTitle title={article.title} /></strong>
                <small>{article.source_title} · {article.published_at ? new Date(article.published_at * 1000).toLocaleDateString() : 'Date unavailable'}</small>
                <p>{plainDescription(article.description)}</p>
              </span>
              {article.is_starred ? <b>★</b> : null}
            </button>
          ))}
          {articles.length === 0 && <p className="muted-copy">No articles. Add and refresh a verified feed.</p>}
        </div>
      </section>

      <article className="rss-reader-pane">
        {selected ? (
          <div className="rss-paper">
            <div className="rss-reader-actions">
              <div className="rss-type-controls">
                <button onClick={() => setReadingScale((scale) => Math.max(.85, Number((scale - .1).toFixed(2))))} aria-label="Decrease reading text size">A−</button>
                <button onClick={() => setReadingScale((scale) => Math.min(1.3, Number((scale + .1).toFixed(2))))} aria-label="Increase reading text size">A+</button>
              </div>
              <div className="rss-article-actions">
                <button onClick={() => setArticleState(selected, { isRead: selected.is_read ? false : true })}>{selected.is_read ? 'Mark unread' : 'Mark read'}</button>
                <button onClick={() => setArticleState(selected, { isStarred: selected.is_starred ? false : true })}>{selected.is_starred ? 'Unstar' : 'Star'}</button>
                <button onClick={() => saveArticle(selected)}>{selected.is_saved ? 'Unsave' : 'Save research'}</button>
                {selected.url && <a href={selected.url} target="_blank" rel="noreferrer">Open original</a>}
              </div>
            </div>
            <header className="rss-paper-header">
              <p className="eyebrow">{selected.source_title}{selected.category_id ? ` · ${categories.find((category) => category.id === selected.category_id)?.name ?? ''}` : ''}</p>
              <h2><RssMathTitle title={selected.title} /></h2>
              <p className="rss-byline">{selected.author ? `${selected.author} · ` : ''}{selected.published_at ? new Date(selected.published_at * 1000).toLocaleString() : 'Publication date unavailable'}</p>
              {(selected.arxiv_id || selected.doi) && <div className="rss-citations">{selected.arxiv_id && <span>arXiv:{selected.arxiv_id}</span>}{selected.doi && <span>DOI: {selected.doi}</span>}</div>}
            </header>
            <RssArticleBody article={selected} scale={readingScale} />
          </div>
        ) : <div className="rss-empty"><Archive size={26} /><p>Select an article</p></div>}
      </article>

      {manageOpen && (
        <aside className="rss-manager">
          <div className="rss-manager-head"><strong>Manage Sources</strong><button onClick={() => setManageOpen(false)}>Close</button></div>
          <form className="rss-source-form" onSubmit={addSource}>
            <input value={sourceTitle} onChange={(event) => setSourceTitle(event.target.value)} placeholder="Source name" />
            <input value={feedUrl} onChange={(event) => setFeedUrl(event.target.value)} placeholder="https://example.com/feed.xml" />
            <select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
              <option value="">Category</option>
              {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
            <button type="submit" disabled={!feedUrl.trim()}>Add source</button>
          </form>
          {message && <p className="rss-message">{message}</p>}
          <div className="rss-manager-list">
            {sources.map((source) => (
              <div className="rss-source-row" key={source.id}>
                <div><strong>{source.title}</strong><span>{source.feed_type || 'unknown'} · {source.article_count ?? 0} articles</span>{source.last_error && <small>{source.last_error}</small>}</div>
                <div><button onClick={() => refreshSource(source)}>Refresh</button><button onClick={() => removeSource(source)}>Remove</button></div>
              </div>
            ))}
          </div>
          <section className="rss-validation-report" aria-label="Feed validation results">
            <strong>Feed validation</strong>
            <p>{sources.filter((source) => source.last_successful_fetch_at).length} active feeds imported successfully. Failed sources are kept inactive.</p>
            {validationFailures.length > 0 && (
              <details>
                <summary>Show {validationFailures.length} sources not activated</summary>
                <ul>
                  {validationFailures.map((failure) => <li key={failure.feedUrl}><strong>{failure.title}</strong><span>{failure.reason}</span><code>{failure.feedUrl}</code></li>)}
                </ul>
              </details>
            )}
          </section>
          <div className="rss-opml">
            <a href="/api/rss/opml/export" target="_blank" rel="noreferrer">Export OPML</a>
            <label>Import OPML<input type="file" accept=".opml,.xml" onChange={async (event) => {
              const file = event.target.files?.[0]
              if (!file) return
              const form = new FormData()
              form.set('file', file)
              const response = await fetch('/api/rss/opml/import', { method:'POST', credentials:'same-origin', headers:{ 'x-csrf-token':csrf() }, body:form })
              const value = await response.json() as { imported?:number; duplicates?:number; failures?:Array<{ source:string; error:string }>; error?:string }
              const failed = value.failures ?? []
              setMessage(response.ok ? `Imported ${value.imported ?? 0}; duplicates ${value.duplicates ?? 0}; failed validation ${failed.length}${failed.length ? ` — ${failed.map((item) => `${item.source}: ${item.error}`).join('; ')}` : ''}` : value.error ?? 'Import failed')
              loadSources()
            }} /></label>
          </div>
        </aside>
      )}
    </div>
  )
}

function App() {
  return <DesktopClockProvider><DesktopShell /></DesktopClockProvider>
}

export default App
