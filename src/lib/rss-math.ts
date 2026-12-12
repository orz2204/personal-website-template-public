import { renderToString } from 'katex'

const mathPattern = /\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$\$([\s\S]+?)\$\$|\$([^$\n]+)\$/g
const subscripts: Record<string, string> = { '0':'₀','1':'₁','2':'₂','3':'₃','4':'₄','5':'₅','6':'₆','7':'₇','8':'₈','9':'₉' }
const symbols: Record<string, string> = { alpha:'α', beta:'β', gamma:'γ', delta:'δ', epsilon:'ε', theta:'θ', lambda:'λ', mu:'μ', pi:'π', sigma:'σ', omega:'ω', Omega:'Ω', times:'×', cdot:'·', infty:'∞' }

function formatPlainTitle(title: string) {
  return title
    .replace(/\\log_\{?(\d+)\}?/g, (_match, digits: string) => `log${Array.from(digits, (digit) => subscripts[digit] ?? digit).join('')}`)
    .replace(/\\([A-Za-z]+)/g, (_match, command: string) => symbols[command] ?? command)
    .replace(/_\{?(\d+)\}?/g, (_match, digits: string) => Array.from(digits, (digit) => subscripts[digit] ?? digit).join(''))
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}

function renderMath(expression: string, displayMode: boolean) {
  if (expression.length > 4_000) return `<span class="rss-math-fallback">${escapeHtml(formatPlainTitle(expression))}</span>`
  return renderToString(expression, {
    displayMode,
    output: 'htmlAndMathml',
    throwOnError: false,
    trust: false,
    maxExpand: 1_000,
    maxSize: 20,
  })
}

export function renderRssTitleMarkup(title: string) {
  let html = ''
  let cursor = 0
  for (const match of title.matchAll(new RegExp(mathPattern.source, 'g'))) {
    const index = match.index ?? 0
    html += escapeHtml(formatPlainTitle(title.slice(cursor, index)))
    const expression = match[1] ?? match[2] ?? match[3] ?? match[4] ?? ''
    html += renderMath(expression, match[1] !== undefined || match[3] !== undefined)
    cursor = index + match[0].length
  }
  html += escapeHtml(formatPlainTitle(title.slice(cursor)))
  return html
}

export function renderRssBodyMath(root: HTMLElement) {
  const walker = root.ownerDocument.createTreeWalker(root, root.ownerDocument.defaultView?.NodeFilter.SHOW_TEXT ?? 4)
  const textNodes: Text[] = []
  while (walker.nextNode()) {
    const node = walker.currentNode as Text
    if (!node.parentElement?.closest('pre,code') && new RegExp(mathPattern.source).test(node.data)) {
      textNodes.push(node)
    }
  }
  for (const node of textNodes) {
    const fragment = root.ownerDocument.createDocumentFragment()
    let cursor = 0
    for (const match of node.data.matchAll(new RegExp(mathPattern.source, 'g'))) {
      const index = match.index ?? 0
      if (index > cursor) fragment.append(node.data.slice(cursor, index))
      const expression = match[1] ?? match[2] ?? match[3] ?? match[4] ?? ''
      const displayMode = match[1] !== undefined || match[3] !== undefined
      const math = root.ownerDocument.createElement(displayMode ? 'div' : 'span')
      math.className = displayMode ? 'rss-math-display' : 'rss-math'
      math.innerHTML = renderMath(expression, displayMode)
      fragment.append(math)
      cursor = index + match[0].length
    }
    if (cursor < node.data.length) fragment.append(node.data.slice(cursor))
    node.replaceWith(fragment)
  }
}
