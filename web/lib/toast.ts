import { useSyncExternalStore } from 'react'

export interface Toast {
  id: number
  text: string
  tone: 'plain' | 'good' | 'bad'
  action?: { label: string; run: () => void }
}

let items: Toast[] = []
let next = 1
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

/** A short message at the edge of the screen. Errors stay longer, because they need reading. What comes back is for `dismiss`. */
export function toast(text: string, opts: { tone?: Toast['tone']; action?: Toast['action']; ms?: number } = {}): number {
  const tone = opts.tone ?? 'plain'
  // Saying the same thing twice helps nobody.
  items = [...items.filter((t) => t.text !== text), { id: next++, text, tone, action: opts.action }].slice(-3)
  const { id } = items[items.length - 1]!
  emit()
  setTimeout(() => dismiss(id), opts.ms ?? (tone === 'bad' ? 6500 : opts.action ? 6000 : 3200))
  return id
}
export function dismiss(id: number): void {
  if (!items.some((t) => t.id === id)) return
  items = items.filter((t) => t.id !== id)
  emit()
}
export const useToasts = (): Toast[] =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => items,
  )
