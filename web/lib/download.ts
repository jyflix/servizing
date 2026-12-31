import { toast } from './toast'

/** The static demo runs inside a frame where saving files and printing are switched off. Say so instead of doing nothing. */
export const inDemoFrame = (): boolean => {
  if (!__DEMO_BUILD__ || window.top === window) return false
  toast('Saving and printing are switched off in this demo page. They work in the installed app.', { tone: 'plain' })
  return true
}

/** Opens the print dialog. What comes out is set by the page's print styles. */
export function print(): void {
  if (!inDemoFrame()) window.print()
}

/** Saves text or a file the page has made, such as a CSV or a PDF. */
export function download(name: string, content: string | Blob, type = 'text/csv;charset=utf-8'): void {
  if (inDemoFrame()) return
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
