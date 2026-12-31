import { useSyncExternalStore } from 'react'

/** After this long without an answer somebody has to be told. */
export const LATE = 6_000
/** A question costs nothing to ask again. A change is given longer, because it may arrive after all. */
const GIVE_UP = { question: 20_000, change: 40_000 }

let late = 0
const listeners = new Set<() => void>()
const count = (n: 1 | -1) => {
  late += n
  listeners.forEach((l) => l())
}

/**
 * A phone does not always notice that its line is dead, and then waits a quarter of an hour for an answer. A guard who has rung a flat
 * would look at a grey button all that time. So this gives up long before, and says when a question has been open for a while (`useLate`).
 */
export async function patiently(ask: (signal: AbortSignal) => Promise<Response>, { signal, method }: { signal?: AbortSignal | null; method?: string } = {}): Promise<Response> {
  const change = method === 'POST'
  const stop = new AbortController()
  const cancel = () => stop.abort()
  if (signal?.aborted) cancel()
  signal?.addEventListener('abort', cancel)
  let told = false
  const say = () => {
    told = true
    count(1)
  }
  const tell = change ? undefined : setTimeout(say, LATE)
  const giveUp = setTimeout(cancel, change ? GIVE_UP.change : GIVE_UP.question)
  try {
    return await ask(stop.signal)
  } finally {
    clearTimeout(tell)
    clearTimeout(giveUp)
    signal?.removeEventListener('abort', cancel)
    if (told) count(-1)
  }
}

/** Whether something this page has asked is still without an answer. */
export const useLate = (): boolean =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => late > 0,
  )
