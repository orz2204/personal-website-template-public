import { useState } from 'react'
import { Download, FileCode2 } from 'lucide-react'
import { MarkdownDocumentEditor, type MarkdownMode } from '../../components/MarkdownDocument'

export default function MarkdownEditorView({ role }: { role: 'guest' | 'admin' }) {
  const [markdownText, setMarkdownText] = useState('# Untitled\n\nStart writing…')
  const [mode, setMode] = useState<MarkdownMode>('split')

  const downloadMarkdown = () => {
    const blob = new Blob([markdownText], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'untitled.md'
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="module-view editor-view">
      <div className="editor-heading">
        <div className="editor-heading-title">
          <p className="eyebrow">WORKSPACE <span>/</span> MARKDOWN</p>
          <h2><FileCode2 size={20} aria-hidden="true" />Untitled.md</h2>
          <p className="editor-description">Write, preview, and export your Markdown document.</p>
        </div>
        <div className="editor-heading-actions">
          <span className="editor-file-badge">Local draft</span>
          {role === 'admin' && <button className="primary-button small-button" type="button" onClick={downloadMarkdown}><Download size={14} />Download</button>}
        </div>
      </div>
      <MarkdownDocumentEditor value={markdownText} onChange={setMarkdownText} mode={mode} onModeChange={setMode} onSave={downloadMarkdown} />
    </div>
  )
}
