import { useSyncExternalStore } from 'react'
import { useSociety } from '@/app/me'

/** Which gate this phone stands at. It is chosen once, on the page of the gate, and holds for every page and for what comes up over them. */
const SHELF = 'my-gate'
const listeners = new Set<() => void>()
let chosen: string | null = (() => {
  try {
    return JSON.parse(localStorage.getItem(SHELF) ?? 'null') as string | null
  } catch {
    return null
  }
})()
function choose(gate: string): void {
  chosen = gate
  try {
    localStorage.setItem(SHELF, JSON.stringify(gate))
  } catch {
    /* storage is blocked */
  }
  listeners.forEach((l) => l())
}
const watch = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

export function useGateName() {
  const { gates } = useSociety()
  const gate = useSyncExternalStore(watch, () => chosen)
  return [gate && gates.includes(gate) ? gate : (gates[0] ?? 'Main gate'), choose] as const
}
