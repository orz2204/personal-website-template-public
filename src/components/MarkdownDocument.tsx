import { useEffect, useMemo, useRef, useState } from 'react'
import { Maximize2, Minimize2 } from 'lucide-react'
import { EditorSelection, EditorState } from '@codemirror/state'
import { EditorView, keymap, lineNumbers, highlightActiveLine } from '@codemirror/view'
import GithubSlugger from 'github-slugger'
import { markdown } from '@codemirror/lang-markdown'
import { defaultKeymap, history, historyKeymap, indentWithTab, insertNewlineAndIndent, redo, undo } from '@codemirror/commands'
import { openSearchPanel, searchKeymap } from '@codemirror/search'
import { bracketMatching, syntaxHighlighting, defaultHighlightStyle, HighlightStyle } from '@codemirror/language'
import { tags as t } from '@lezer/highlight'
import { remark } from 'remark'
import remarkGfm from 'remark-gfm'
import remarkRehype from 'remark-rehype'
import rehypeSanitize from 'rehype-sanitize'
import rehypeSlug from 'rehype-slug'
import rehypeHighlight from 'rehype-highlight'
import rehypeStringify from 'rehype-stringify'

export type MarkdownMode = 'edit' | 'preview' | 'split'
export type MarkdownEditorAction = { label: string; insert: string; title?: string }

let focusedMarkdownEditor: EditorView | null = null

const githubMarkdownHighlight = HighlightStyle.define([
  { tag: [t.heading, t.heading1, t.heading2, t.heading3, t.heading4, t.heading5, t.heading6], color: 'var(--syntax-heading)', fontWeight: '700' },
  { tag: t.strong, fontWeight: '700' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: [t.link, t.url], color: 'var(--syntax-link)' },
  { tag: t.monospace, color: 'var(--syntax-code)', backgroundColor: 'var(--syntax-code-bg)' },
  { tag: [t.keyword, t.controlKeyword], color: 'var(--syntax-keyword)' },
  { tag: [t.string, t.inserted], color: 'var(--syntax-string)' },
  { tag: [t.number, t.bool], color: 'var(--syntax-number)' },
  { tag: [t.operator, t.punctuation], color: 'var(--syntax-operator)' },
  { tag: [t.comment, t.meta], color: 'var(--syntax-muted)' },
])

type MarkdownNode = {
  type?: string
  tagName?: string
  properties?: Record<string, unknown>
  children?: MarkdownNode[]
}

function enableTaskCheckboxes() {
  return (tree: MarkdownNode) => {
    let index = 0
    const visit = (node: MarkdownNode) => {
      if (node.type === 'element' && node.tagName === 'input' && node.properties?.type === 'checkbox') {
        delete node.properties.disabled
        node.properties.dataTaskIndex = String(index++)
      }
      node.children?.forEach(visit)
    }
    visit(tree)
  }
}

export function MarkdownDocumentPreview({
  value,
  className = '',
  onTaskToggle,
}: {
  value: string
  className?: string
  onTaskToggle?: (index: number) => void
}) {
  const [html, setHtml] = useState('')
  const headings = useMemo(() => {
    const slugger = new GithubSlugger()
    return value.split(/\r?\n/)
      .map((line) => /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line))
      .filter((match): match is RegExpExecArray => Boolean(match))
      .map((match) => {
        const title = match[2].replace(/[*_`~]/g, '')
        return { level: match[1].length, title, id: slugger.slug(title) }
      })
  }, [value])

  useEffect(() => {
    let active = true
    const processor = remark()
      .use(remarkGfm)
      .use(remarkRehype)
      .use(rehypeSanitize)
      .use(rehypeSlug)
      .use(rehypeHighlight)
    if (onTaskToggle) processor.use(enableTaskCheckboxes)
    processor.use(rehypeStringify)
      .process(value)
      .then((file) => { if (active) setHtml(String(file)) })
      .catch(() => { if (active) setHtml('') })
    return () => { active = false }
  }, [value, onTaskToggle])

  return (
    <div className={`markdown-document-preview ${className}`}>
      {headings.length > 1 && (
        <nav className="markdown-toc" aria-label="Table of contents">
          <strong>Contents</strong>
          {headings.map((heading, index) => (
            <a key={`${heading.id}-${index}`} style={{ paddingLeft: `${(heading.level - 1) * 10}px` }} href={`#${heading.id}`}>{heading.title}</a>
          ))}
        </nav>
      )}
      <article
        className="markdown-rendered"
        onChange={(event) => {
          if (!onTaskToggle || !(event.target instanceof HTMLInputElement)) return
          const index = Number(event.target.dataset.taskIndex)
          if (Number.isInteger(index) && index >= 0) onTaskToggle(index)
        }}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  )
}

export function MarkdownDocumentEditor({
  value,
  onChange,
  mode,
  onModeChange,
  onSave,
  onTaskToggle,
  actions = [],
}: {
  value: string
  onChange: (value: string) => void
  mode: MarkdownMode
  onModeChange: (mode: MarkdownMode) => void
  onSave?: () => void
  onTaskToggle?: (index: number) => void
  actions?: MarkdownEditorAction[]
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView | null>(null)
  const initialValue = useRef(value)
  const onChangeRef = useRef(onChange)
  const onSaveRef = useRef(onSave)
  const [fullScreen, setFullScreen] = useState(false)

  useEffect(() => { onChangeRef.current = onChange }, [onChange])
  useEffect(() => { onSaveRef.current = onSave }, [onSave])

  useEffect(() => {
    if (!hostRef.current) return
    const view = new EditorView({
      state: EditorState.create({
        doc: initialValue.current,
        extensions: [
          lineNumbers(),
          EditorView.lineWrapping,
          history(),
          markdown(),
          bracketMatching(),
          highlightActiveLine(),
          syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
          syntaxHighlighting(githubMarkdownHighlight),
          keymap.of([
            { key: 'Mod-f', run: (editor) => { openSearchPanel(editor); return true } },
            { key: 'Mod-s', run: () => { onSaveRef.current?.(); return true } },
            { key: 'Enter', run: insertNewlineAndIndent },
            { key: 'Shift-Enter', run: insertNewlineAndIndent },
            ...defaultKeymap,
            ...historyKeymap,
            ...searchKeymap,
            indentWithTab,
          ]),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) onChangeRef.current(update.state.doc.toString())
          }),
          EditorView.domEventHandlers({
            focus: (_event, focusedView) => { focusedMarkdownEditor = focusedView; return false },
          }),
          EditorView.theme({
            '&': { height: '100%', backgroundColor: 'var(--surface)', color: 'var(--text)', fontSize: '14px' },
            '.cm-content': { minHeight: '100%', padding: '22px', fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace' },
            '.cm-gutters': { backgroundColor: 'var(--surface-secondary)', color: 'var(--text-secondary)', border: '0' },
            '.cm-activeLine': { backgroundColor: 'var(--surface-secondary)' },
            '.cm-activeLineGutter': { backgroundColor: 'var(--surface-secondary)' },
            '.cm-focused': { outline: 'none' },
            '.cm-scroller': { overflow: 'auto', fontFamily: 'inherit' },
          }),
        ],
      }),
      parent: hostRef.current,
    })
    viewRef.current = view
    const handleEditorCommand = (event: Event) => {
      if (focusedMarkdownEditor !== view) return
      const command = (event as CustomEvent<string>).detail
      if (command === 'undo') undo(view)
      else if (command === 'redo') redo(view)
      else if (command === 'find') openSearchPanel(view)
      else if (command === 'select-all') {
        view.dispatch({ selection: EditorSelection.range(0, view.state.doc.length) })
        view.focus()
      } else if (command === 'save') onSaveRef.current?.()
    }
    window.addEventListener('researcher:editor-command', handleEditorCommand)
    return () => {
      window.removeEventListener('researcher:editor-command', handleEditorCommand)
      if (focusedMarkdownEditor === view) focusedMarkdownEditor = null
      viewRef.current = null
      view.destroy()
    }
  }, [])

  useEffect(() => {
    const view = viewRef.current
    if (!view || view.state.doc.toString() === value) return
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } })
  }, [value])

  useEffect(() => {
    if (mode === 'preview') return
    const frame = window.requestAnimationFrame(() => viewRef.current?.requestMeasure())
    return () => window.cancelAnimationFrame(frame)
  }, [mode])

  const insertAtCursor = (insert: string) => {
    const view = viewRef.current
    if (!view) return
    const { from, to } = view.state.selection.main
    view.dispatch({
      changes: { from, to, insert },
      selection: EditorSelection.cursor(from + insert.length),
      scrollIntoView: true,
    })
    view.focus()
  }

  return (
    <div className={`markdown-composer ${fullScreen ? 'markdown-composer-fullscreen' : ''}`}>
      <div className="markdown-toolbar">
        <div className="markdown-mode-buttons" role="group" aria-label="Editor mode">
          {(['edit', 'split', 'preview'] as const).map((nextMode) => (
            <button type="button" className={mode === nextMode ? 'selected' : ''} key={nextMode} onClick={() => onModeChange(nextMode)} aria-pressed={mode === nextMode}>
              {nextMode === 'edit' ? 'Write' : nextMode === 'split' ? 'Split' : 'Preview'}
            </button>
          ))}
        </div>
        {actions.length > 0 && <div className="markdown-editor-actions" role="toolbar" aria-label="Task writing tools">
          {actions.map((action) => <button key={`${action.label}-${action.insert}`} type="button" title={action.title ?? action.label} onClick={() => insertAtCursor(action.insert)}>{action.label}</button>)}
        </div>}
        <span className="markdown-toolbar-hint">Markdown <kbd>Ctrl/Cmd+F</kbd> find <kbd>Ctrl/Cmd+S</kbd> save</span>
        <button type="button" className="markdown-fullscreen-button" onClick={() => setFullScreen((current) => !current)} aria-label={fullScreen ? 'Exit full screen' : 'Full screen'} title={fullScreen ? 'Exit full screen' : 'Full screen'}>
          {fullScreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          <span>{fullScreen ? 'Exit full screen' : 'Full screen'}</span>
        </button>
      </div>
      <div className={`markdown-editor-grid mode-${mode}`}>
        <section className="markdown-pane markdown-source-pane" aria-label="Markdown source panel">
          <div className="markdown-pane-heading"><span>Write</span><span>Markdown</span></div>
          <div className="markdown-source" ref={hostRef} aria-label="Markdown source editor" />
        </section>
        <section className="markdown-pane markdown-preview-pane" aria-label="Rendered preview panel">
          <div className="markdown-pane-heading"><span>Preview</span><span>Rendered</span></div>
          <MarkdownDocumentPreview value={value} className="markdown-live-preview" onTaskToggle={onTaskToggle} />
        </section>
      </div>
    </div>
  )
}
