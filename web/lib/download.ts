/** Saves text or a file the page has made, such as a CSV or a PDF. */
export function download(name: string, content: string | Blob, type = 'text/csv;charset=utf-8'): void {
  // The mark at the start makes Excel read rupee signs and Hindi correctly.
  const blob = typeof content === 'string' ? new Blob([type.startsWith('text/csv') ? '\uFEFF' : '', content], { type }) : content
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
