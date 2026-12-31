import { useQueryClient } from '@tanstack/react-query'
import { TRPCClientError } from '@trpc/client'
import { useEffect, useSyncExternalStore } from 'react'
import type { CheckItem } from '@shared/settings'
import { isAnswered, isFine } from '@shared/upkeep'
import { useMe } from '@/app/me'
import { sayError, useApiClient } from '@/lib/api'
import { shrink, upload } from '@/lib/files'
import { useWords } from '@/lib/i18n'
import { useLiveState } from '@/lib/live'
import { refresh } from '@/lib/refresh'
import { toast } from '@/lib/toast'
import type { Outcome } from './words'

/** One answer on a check list, as it was tapped or typed. */
export interface Given {
  ok?: boolean
  value?: number
  note?: string
  /** The photo was taken to show this. */
  shown?: boolean
}
/** A photo that has reached the server, or one that is still only on this phone. */
export interface Shot {
  id?: string
  data?: string
}
export interface Answers {
  given: Record<string, Given>
  note: string
  shot: Shot | null
  /** Handed in, and waiting on this phone for a signal. */
  waiting?: { at: number; name: string; place: string }
}

const SHELF = 'check-'
const NONE: Answers = { given: {}, note: '', shot: null }
const shelf = new Map<string, Answers>()
const outcomes = new Map<string, Outcome>()
const listeners = new Set<() => void>()
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}
const emit = () => listeners.forEach((l) => l())

/** Phones are shared and lent. What one person has answered is never handed in under somebody else's name. */
const slot = (who: string, id: string) => `${SHELF}${who}/${id}`

/** Pump rooms are in basements. Every answer is written on the phone the moment it is given, so a closed page or a dead signal costs nothing. */
function read(key: string): Answers {
  const known = shelf.get(key)
  if (known) return known
  let found = NONE
  try {
    found = { ...NONE, ...(JSON.parse(localStorage.getItem(key) ?? 'null') as Answers | null) }
  } catch {
    /* storage blocked or spoilt: start again */
  }
  shelf.set(key, found)
  return found
}
function write(key: string, next: Answers | null) {
  shelf.set(key, next ?? NONE)
  try {
    if (next) localStorage.setItem(key, JSON.stringify(next))
    else localStorage.removeItem(key)
  } catch {
    /* storage full or blocked: they are still in memory */
  }
  waitingNow = null
  emit()
}

export function useAnswers(id: string) {
  const key = slot(useMe().user.id, id)
  const answers = useSyncExternalStore(subscribe, () => read(key))
  return {
    answers,
    begun: Object.keys(answers.given).length > 0,
    give: (check: string, g: Given) => write(key, { ...read(key), given: { ...read(key).given, [check]: g } }),
    set: (change: Partial<Answers>) => write(key, { ...read(key), ...change }),
    clear: () => write(key, null),
  }
}

export type Mark = 'none' | 'fine' | 'wrong'
export const markOf = (c: CheckItem, g: Given | undefined): Mark => (!g || !isAnswered(c, g) ? 'none' : isFine(c, g) ? 'fine' : 'wrong')
/** An answer that says something is wrong also has to say what: a word or a photo. */
export const isSettled = (c: CheckItem, g: Given | undefined): boolean => {
  const m = markOf(c, g)
  return m === 'fine' || (m === 'wrong' && Boolean(g?.note?.trim() || g?.shown))
}

/** The answer of the server to a check that has just gone in. The page shows it until it is left. */
export const useOutcome = (id: string): Outcome | undefined => useSyncExternalStore(subscribe, () => outcomes.get(id))
export function forgetOutcome(id: string) {
  if (outcomes.delete(id)) emit()
}

export interface Waiting {
  id: string
  name: string
  place: string
  at: number
}
let waitingNow: { who: string; list: Waiting[] } | null = null
function allWaiting(who: string): Waiting[] {
  if (waitingNow?.who === who) return waitingNow.list
  const mine = slot(who, '')
  const keys = new Set([...shelf.keys()].filter((k) => k.startsWith(mine)))
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key?.startsWith(mine)) keys.add(key)
    }
  } catch {
    /* storage blocked */
  }
  const list = [...keys].flatMap((key) => {
    const w = read(key).waiting
    return w ? [{ id: key.slice(mine.length), ...w }] : []
  })
  waitingNow = { who, list }
  return list
}
export function useWaiting(): Waiting[] {
  const who = useMe().user.id
  return useSyncExternalStore(subscribe, () => allWaiting(who))
}

const asBlob = (data: string): Blob => {
  const [head = '', body = ''] = data.split(',')
  const bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0))
  return new Blob([bytes], { type: /data:([^;]+)/.exec(head)?.[1] ?? 'image/jpeg' })
}
const asData = (blob: Blob) =>
  new Promise<string>((done, fail) => {
    const r = new FileReader()
    r.addEventListener('load', () => done(String(r.result)))
    r.addEventListener('error', () => fail(new Error('We could not read that photo. Please try another.')))
    r.readAsDataURL(blob)
  })
const noSignal = (e: unknown) => e instanceof TypeError || (e instanceof Error && e.name === 'AbortError') || (e instanceof TRPCClientError && !e.data)

/** Takes a photo in. Without a signal it stays on the phone, small, and goes up together with the check. */
export async function keepShot(file: Blob): Promise<Shot> {
  try {
    return { id: await upload(file, 'upkeep', 'check.jpg') }
  } catch (e) {
    if (!noSignal(e)) throw e
    return { data: await asData(await shrink(file, 1000)) }
  }
}

/** `kept` means that it waits for a signal. `no` is what the server said, and `gone` that somebody else has ended this check. */
export type Sent = 'in' | 'kept' | { no: string; gone: boolean }
/** Long enough for a weak signal on the stairs, short enough that nobody stands there wondering. */
const PATIENCE = 12_000
const going = new Map<string, Promise<Sent>>()

type Client = ReturnType<typeof useApiClient>
async function hand(client: Client, who: string, id: string): Promise<Sent> {
  const key = slot(who, id)
  const { shot } = read(key)
  let photoId = shot?.id
  if (!photoId && shot?.data) {
    try {
      photoId = await upload(asBlob(shot.data), 'upkeep', 'check.jpg')
      write(key, { ...read(key), shot: { id: photoId } })
    } catch (e) {
      if (noSignal(e)) return 'kept'
      // A photo that the server will not take must not hold the check back.
    }
  }
  const { given, note } = read(key)
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), PATIENCE)
  try {
    const out = await client.assets.finishWork.mutate({ workId: id, results: Object.entries(given).map(([check, g]) => ({ id: check, ok: g.ok, value: g.value, note: g.note?.trim() ?? '' })), note: note.trim(), photoId }, { signal: stop.signal })
    outcomes.set(id, out)
    write(key, null)
    return 'in'
  } catch (e) {
    const code = e instanceof TRPCClientError ? (e.data as { code?: string } | null)?.code : undefined
    return noSignal(e) ? 'kept' : { no: sayError(e), gone: code === 'CONFLICT' || code === 'NOT_FOUND' }
  } finally {
    clearTimeout(timer)
  }
}
/** The same check is never on its way twice, however many taps and retries there are. */
const handOnce = (client: Client, who: string, id: string) => {
  const known = going.get(id)
  if (known) return known
  const job = hand(client, who, id).finally(() => {
    going.delete(id)
    emit()
  })
  going.set(id, job)
  emit()
  return job
}
/** On its way right now. The news that it is done may be back before the answer is, and the page must not jump in between. */
export const useSending = (id: string): boolean => useSyncExternalStore(subscribe, () => going.has(id))

/** What a finished check may have changed: the machine, a complaint, and the overview. */
const CHANGED = ['assets', 'tickets', 'society'] as const

/** Hands a check in. If there is no signal it is marked as waiting, and `useOutbox` sends it later. */
export function useHandIn() {
  const client = useApiClient()
  const queryClient = useQueryClient()
  const who = useMe().user.id
  return async (id: string, about: { name: string; place: string }): Promise<Sent> => {
    const out = await handOnce(client, who, id)
    const key = slot(who, id)
    if (out === 'kept') write(key, { ...read(key), waiting: { at: Date.now(), ...about } })
    else if (out !== 'in') write(key, out.gone ? null : { ...read(key), waiting: undefined })
    if (out !== 'kept') refresh(queryClient, CHANGED)
    return out
  }
}

const RETRY = 10_000
/** Sends what is waiting on this phone as soon as it can, from whichever page is open. */
export function useOutbox() {
  const client = useApiClient()
  const queryClient = useQueryClient()
  const live = useLiveState()
  const { t } = useWords()
  const who = useMe().user.id
  const waiting = useWaiting()
  const some = waiting.length > 0
  useEffect(() => {
    if (!some) return
    const flush = async () => {
      for (const w of allWaiting(who)) {
        const out = await handOnce(client, who, w.id)
        if (out === 'kept') return
        if (out !== 'in') {
          // A list that was changed in the office meanwhile still needs an answer or two. What was given is kept for that.
          const key = slot(who, w.id)
          write(key, out.gone ? null : { ...read(key), waiting: undefined })
          toast(`${w.name}: ${out.no}`, { tone: 'bad' })
        } else toast(t(`${w.name}: the check has gone in`, `${w.name}: जांच पहुंच गई`), { tone: 'good' })
        refresh(queryClient, CHANGED)
      }
    }
    const again = () => void flush()
    again()
    const timer = setInterval(again, RETRY)
    window.addEventListener('online', again)
    return () => {
      clearInterval(timer)
      window.removeEventListener('online', again)
    }
  }, [some, live, client, queryClient, who, t])
  return waiting
}
