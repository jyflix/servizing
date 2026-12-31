import { useQueryClient } from '@tanstack/react-query'
import { TRPCClientError } from '@trpc/client'
import { useEffect, useSyncExternalStore } from 'react'
import type { CheckItem } from '@shared/settings'
import { isAnswered, isFine } from '@shared/upkeep'
import { useMe } from '@/app/me'
import { sayError, sayUnreached, useApi, useApiClient } from '@/lib/api'
import { now } from '@/lib/clock'
import { upload } from '@/lib/files'
import { sayHere, useWords } from '@/lib/i18n'
import { useLiveState } from '@/lib/live'
import { refresh } from '@/lib/refresh'
import { newTap } from '@/lib/tap'
import { toast } from '@/lib/toast'
import { asBlob, forgetPicture, keepPicture, makeRoom, pictureOf } from './pictures'
import type { Outcome } from './words'

/** One answer on a check list, as it was tapped or typed. */
export interface Given {
  ok?: boolean
  value?: number
  note?: string
  /** What it looked like, when it is not right. */
  shot?: Shot | null
}
/** A photo that has reached the server, or the name of one that is still only on this phone. */
export interface Shot {
  id?: string
  kept?: string
  /** The phone had no room for it, so it is gone when the page is closed. */
  loose?: boolean
  /** How often the server would not take it. */
  tries?: number
}
export interface Answers {
  given: Record<string, Given>
  note: string
  /** Of the whole machine, for a check with nothing to show. */
  shot: Shot | null
  /** Sent off, and waiting on this phone for a signal. With a reason it goes back to the supervisor instead of being handed in. */
  waiting?: About & { at: number; tap: string }
  /** It has gone back. What was answered until then stays here, in case it comes round again. */
  returned?: boolean
}
export interface About {
  name: string
  place: string
  /** Why it cannot be done. */
  back?: string
}

const SHELF = 'check-'
const NONE: Answers = { given: {}, note: '', shot: null }
const shelf = new Map<string, Answers>()
/** Answers this phone had no room for, or was not allowed to keep. They last as long as the app is open. */
const unsaved = new Set<string>()
const outcomes = new Map<string, Outcome>()
const listeners = new Set<() => void>()
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}
const emit = () => listeners.forEach((l) => l())

/** Phones are shared and lent. What one person has answered is never handed in under somebody else's name. */
const slot = (who: string, id: string) => `${SHELF}${who}/${id}`
/** Somebody who works in two societies is another one in each: a check of the first cannot be handed in to the second. */
const useWho = () => useMe().active.id

/** The picture of the whole machine stands beside those of the answers. */
const WHOLE = '*'
const shotAt = (a: Answers, at: string): Shot | null | undefined => (at === WHOLE ? a.shot : a.given[at]?.shot)
const withShot = (a: Answers, at: string, shot: Shot | null): Answers => (at === WHOLE ? { ...a, shot } : { ...a, given: { ...a.given, [at]: { ...a.given[at], shot } } })
const places = (a: Answers) => [...Object.keys(a.given), WHOLE]
const keptIn = (a: Answers) => places(a).flatMap((at) => shotAt(a, at)?.kept ?? [])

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
  // A picture the phone had no room for went with the page. The answer it belongs to is still here.
  for (const at of places(found)) if (shotAt(found, at)?.kept && !pictureOf(shotAt(found, at)!.kept)) found = withShot(found, at, null)
  shelf.set(key, found)
  return found
}
function write(key: string, next: Answers | null) {
  const pictures = new Set(keptIn(read(key)))
  shelf.set(key, next ?? NONE)
  const text = next && JSON.stringify(next)
  unsaved.delete(key)
  for (;;) {
    try {
      if (text) localStorage.setItem(key, text)
      else localStorage.removeItem(key)
      break
    } catch {
      // An answer matters more than a picture. When storage is blocked altogether, both are still in memory.
      if (makeRoom()) continue
      if (text) unsaved.add(key)
      break
    }
  }
  for (const name of next ? keptIn(next) : []) pictures.delete(name)
  pictures.forEach(forgetPicture)
  waitingNow = null
  emit()
}

export function useAnswers(id: string) {
  const key = slot(useWho(), id)
  const answers = useSyncExternalStore(subscribe, () => read(key))
  return {
    answers,
    begun: Object.keys(answers.given).length > 0,
    /** Whether closing the app would cost an answer or a photo. */
    loose: unsaved.has(key) || places(answers).some((at) => shotAt(answers, at)?.loose),
    /** Takes in the photo of one answer, or of the whole machine, and lets go of it again. */
    snap: (check: string | null, file: Blob) => takePhoto(key, check ?? WHOLE, file),
    unsnap: (check: string | null) => write(key, withShot(read(key), check ?? WHOLE, null)),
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
  return m === 'fine' || (m === 'wrong' && Boolean(g?.note?.trim() || g?.shot))
}

/** The answer of the server to a check that has just gone in. The page shows it until it is left. */
export const useOutcome = (id: string): Outcome | undefined => useSyncExternalStore(subscribe, () => outcomes.get(id))
export function forgetOutcome(id: string) {
  if (outcomes.delete(id)) emit()
}

export interface Waiting extends About {
  id: string
  at: number
  tap: string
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
function useWaiting(): Waiting[] {
  const who = useWho()
  return useSyncExternalStore(subscribe, () => allWaiting(who))
}

/** Nobody was reached. An upload says so in a sentence, and the rest of the app by the kind of error. */
const noSignal = (e: unknown) => e instanceof TypeError || (e instanceof TRPCClientError && !e.data) || (e instanceof Error && (e.name === 'AbortError' || e.message === sayUnreached()))

/** Long enough for a weak signal on the stairs, short enough that nobody stands there wondering. */
const PATIENCE = 12_000
/** A picture is larger than an answer. */
const PATIENCE_PICTURE = 25_000
/** A server that is only busy takes a picture the next time. One that it really will not have must not hold the answers back. */
const TRIES = 3
const send = (file: Blob, patience: number): Promise<string> =>
  Promise.race([upload(file, 'upkeep', 'check.jpg'), new Promise<never>((_, late) => setTimeout(() => late(new DOMException('No answer in time', 'AbortError')), patience))])

/** Photos that are being taken in right now. A check that is handed in meanwhile waits for its own. */
const taking = new Map<string, Promise<void>[]>()
/** Takes a photo in. Whatever keeps it from going up now, it stays on the phone, small, and goes up together with the check. */
export function takePhoto(key: string, at: string, file: Blob): Promise<void> {
  const job = (async () => {
    let shot: Shot
    try {
      shot = { id: await send(file, PATIENCE) }
    } catch (e) {
      const kept = await keepPicture(`${key.slice(SHELF.length)}/${at}`, file).catch(() => null)
      // One that cannot be opened is no picture.
      if (!kept) throw e
      shot = { kept: kept.name, loose: !kept.safe }
    }
    // Written beside what has been said in the meantime, or not at all when there is no such answer any more.
    if (at === WHOLE || read(key).given[at]) write(key, withShot(read(key), at, shot))
    else if (shot.kept) forgetPicture(shot.kept)
  })()
  taking.set(key, [...(taking.get(key) ?? []), job])
  const over = () => void taking.set(key, taking.get(key)!.filter((x) => x !== job))
  job.then(over, over)
  return job
}

/**
 * Sends the pictures ahead of the answers, one by one. False when they have to wait. One that the server will not have does not hold the
 * answers back for ever: it is let go once they have arrived without it, and never before.
 */
async function sendPictures(key: string): Promise<boolean> {
  for (const at of places(read(key))) {
    const shot = shotAt(read(key), at)
    if (!shot?.kept) continue
    const data = pictureOf(shot.kept)
    try {
      const sent = data ? { id: await send(asBlob(data), PATIENCE_PICTURE) } : null
      write(key, withShot(read(key), at, sent))
    } catch (e) {
      if (noSignal(e)) return false
      const tries = (shot.tries ?? 0) + 1
      write(key, withShot(read(key), at, { ...shot, tries }))
      if (tries < TRIES) return false
    }
  }
  return true
}

/** `kept` means that it waits for a signal. `no` is what the server said, and `gone` that somebody else has ended this check. */
export type Sent = 'in' | 'kept' | { no: string; gone: boolean }
const going = new Map<string, Promise<Sent>>()

type Client = ReturnType<typeof useApiClient>
async function hand(client: Client, who: string, id: string, back: string | undefined, tap: string): Promise<Sent> {
  const key = slot(who, id)
  await Promise.allSettled(taking.get(key) ?? [])
  if (!back && !(await sendPictures(key))) return 'kept'
  const { given, note, shot } = read(key)
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), PATIENCE)
  // The same number each time, so that what the server has done already, and what others have decided since, is not done over.
  const how = { signal: stop.signal, context: { tap } }
  try {
    if (back) {
      await client.assets.handBack.mutate({ workId: id, reason: back }, how)
      write(key, { ...read(key), waiting: undefined, returned: true })
      return 'in'
    }
    const results = Object.entries(given).map(([check, g]) => ({ id: check, ok: g.ok, value: g.value, note: g.note?.trim() ?? '', photoId: g.shot?.id }))
    const out = await client.assets.finishWork.mutate({ workId: id, results, note: note.trim(), photoId: shot?.id }, how)
    outcomes.set(id, out)
    if (keptIn(read(key)).length) toast(sayHere('A photo could not be sent. Everything else has gone in.', 'एक फ़ोटो नहीं जा पाई। बाकी सब पहुंच गया।'), { tone: 'bad' })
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
export const handOnce = (client: Client, who: string, id: string, back: string | undefined, tap: string) => {
  const known = going.get(id)
  if (known) return known
  const job = hand(client, who, id, back, tap).finally(() => {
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

/** Hands a check in, or with a reason in `back`, hands it back. If there is no signal it is marked as waiting, and `useOutbox` sends it later. */
export function useHandIn() {
  const client = useApiClient()
  const queryClient = useQueryClient()
  const who = useWho()
  return async (id: string, about: About): Promise<Sent> => {
    const key = slot(who, id)
    const before = read(key).waiting
    const tap = before && before.back === about.back ? before.tap : newTap()
    const out = await handOnce(client, who, id, about.back, tap)
    if (out === 'kept') write(key, { ...read(key), waiting: { at: now(), ...about, tap } })
    else if (out !== 'in') write(key, out.gone ? null : { ...read(key), waiting: undefined })
    if (out !== 'kept') refresh(queryClient, CHANGED)
    return out
  }
}

const RETRY = 10_000
/** Goes on when the page that began it is left: nobody has to stay and wait. It ends when nothing is waiting any more. */
let stop = () => {}
/** Sends what is waiting on this phone as soon as it can, whichever page is open by then. */
export function useOutbox() {
  const api = useApi()
  const client = useApiClient()
  const queryClient = useQueryClient()
  const live = useLiveState()
  const { t } = useWords()
  const who = useWho()
  const waiting = useWaiting()
  const some = waiting.length > 0
  useEffect(() => {
    if (!some) return
    stop()
    const flush = async () => {
      const list = allWaiting(who)
      if (!list.length || queryClient.getQueryData(api.me.get.queryKey())?.active?.id !== who) return stop()
      for (const w of list) {
        const out = await handOnce(client, who, w.id, w.back, w.tap)
        if (out === 'kept') return
        if (out !== 'in') {
          // A list that was changed in the office meanwhile still needs an answer or two. What was given is kept for that.
          const key = slot(who, w.id)
          write(key, out.gone ? null : { ...read(key), waiting: undefined })
          toast(`${w.name}: ${out.no}`, { tone: 'bad' })
        } else toast(w.back ? t(`${w.name}: your supervisor has been told`, `${w.name}: सुपरवाइज़र को खबर मिल गई`) : t(`${w.name}: the check has gone in`, `${w.name}: जांच पहुंच गई`), { tone: 'good' })
        refresh(queryClient, CHANGED)
      }
    }
    const again = () => void flush()
    const timer = setInterval(again, RETRY)
    window.addEventListener('online', again)
    stop = () => {
      clearInterval(timer)
      window.removeEventListener('online', again)
    }
    again()
  }, [some, live, api, client, queryClient, who, t])
  return waiting
}
