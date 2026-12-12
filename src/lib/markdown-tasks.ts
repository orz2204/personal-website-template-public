export function getMarkdownTaskLineIndexes(value: string) {
  const indexes: number[] = []
  let fence: { marker: '`' | '~'; length: number } | null = null
  value.split(/\r?\n/).forEach((line, index) => {
    const fenceLine = /^\s*(`{3,}|~{3,})/.exec(line)
    if (fenceLine) {
      const marker = fenceLine[1][0] as '`' | '~'
      if (!fence) fence = { marker, length: fenceLine[1].length }
      else if (fence.marker === marker && fenceLine[1].length >= fence.length) fence = null
      return
    }
    if (!fence && /^\s*(?:[-+*]|\d+[.)])\s+\[[ xX]\]/.test(line)) indexes.push(index)
  })
  return indexes
}

export function toggleMarkdownTask(value: string, taskIndex: number) {
  const newline = value.includes('\r\n') ? '\r\n' : '\n'
  const lines = value.split(/\r?\n/)
  const lineIndex = getMarkdownTaskLineIndexes(value)[taskIndex]
  if (lineIndex === undefined) return value
  lines[lineIndex] = lines[lineIndex].replace(
    /^(\s*(?:[-+*]|\d+[.)])\s+\[)( |x|X)(\])/,
    (_match, before: string, checked: string, after: string) => `${before}${checked.toLowerCase() === 'x' ? ' ' : 'x'}${after}`,
  )
  return lines.join(newline)
}
