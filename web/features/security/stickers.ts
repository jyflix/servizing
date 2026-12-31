import { TRPCClientError } from '@trpc/client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { newId } from '@shared/ids'
import { fmtTime, MINUTE } from '@shared/time'
import { sayError, useApiClient, type Out } from '@/lib/api'
import { now } from '@/lib/clock'
import { useLiveState } from '@/lib/live'
import { remember, whose } from './known'

/** One sticker as the guard read it. */
export interface Reading {
  code: string
  ok: boolean
  note: string
  photoId?: string
}
interface Kept extends Reading {
  id: string
  at: number
  /** When this phone has read the same sticker before. */
  pointId: string | null
  /** Sent at least once without hearing back, so the server may have it already. */
  tried: boolean
}
export type Ticked = Out['security']['scan']
/** `ticked` is on record, `kept` waits on this phone for a signal, and anything else is why the server said no. */
export type Outcome = 'ticked' | 'kept' | { no: string; again: boolean }

/** Long enough for a weak signal on the stairs, short enough that nobody stands there wondering. */
const PATIENCE = 9000
const RETRY = 8000

const shelf = (round: string) => `round-${round}`
function load(round: string): Kept[] {
  try {
    return JSON.parse(localStorage.getItem(shelf(round)) ?? '[]') as Kept[]
  } catch {
    return []
  }
}
function store(round: string, list: Kept[]) {
  try {
    if (list.length) localStorage.setItem(shelf(round), JSON.stringify(list))
    else localStorage.removeItem(shelf(round))
  } catch {
    /* storage blocked: they are still in memory */
  }
}
/** The server writes down when a sticker arrives, so one that arrives late says when it was read. */
const noteFor = (s: Kept) => (now() - s.at > 2 * MINUTE ? [s.note, `Read at ${fmtTime(s.at)}, before there was signal`].filter(Boolean).join('. ').slice(0, 200) : s.note)

/**
 * Basements have no signal. Every sticker is written on the phone first and sent second, in order, and sent again until the
 * server has it, even if the page was closed in between.
 */
export function useStickers(round: string, on: { ticked: (out: Ticked | null, late: boolean) => void; refused: (why: string) => void }) {
  const client = useApiClient()
  const [waiting, setWaiting] = useState(() => load(round))
  const list = useRef(waiting)
  const latest = useRef(on)
  useEffect(() => {
    latest.current = on
  })

  const { read, flush } = useMemo(() => {
    let running: Promise<Map<string, Outcome>> | null = null
    /** Stickers whose answer somebody is waiting for on screen. The others are answered with a message. */
    const asking = new Set<string>()
    const keep = (next: Kept[]) => {
      list.current = next
      store(round, next)
      setWaiting(next)
    }
    const send = async (s: Kept): Promise<Outcome> => {
      const stop = new AbortController()
      const timer = setTimeout(() => stop.abort(), PATIENCE)
      try {
        const out = await client.security.scan.mutate({ code: s.code, ok: s.ok, note: noteFor(s), photoId: s.photoId }, { signal: stop.signal, context: { tap: s.id } })
        const point = out.points.find((p) => p.name === out.point && p.at)
        if (point) void remember(s.code, point.id)
        latest.current.ticked(out, s.tried)
        return 'ticked'
      } catch (e) {
        const code = e instanceof TRPCClientError ? (e.data as { code?: string } | null)?.code : undefined
        if (code === 'CONFLICT' && s.tried) {
          // The first try did arrive; only the answer was lost.
          latest.current.ticked(null, true)
          return 'ticked'
        }
        return code === 'CONFLICT' || code === 'BAD_REQUEST' || code === 'NOT_FOUND' ? { no: sayError(e), again: code === 'CONFLICT' } : 'kept'
      } finally {
        clearTimeout(timer)
      }
    }
    const flush = () =>
      (running ??= (async () => {
        const said = new Map<string, Outcome>()
        for (let s = list.current[0]; s; s = list.current[0]) {
          const { id } = s
          const out = await send(s)
          said.set(id, out)
          if (out === 'kept') {
            keep(list.current.map((x) => (x.id === id ? { ...x, tried: true } : x)))
            break
          }
          keep(list.current.filter((x) => x.id !== id))
          if (out !== 'ticked' && !asking.has(id)) latest.current.refused(out.no)
        }
        return said
      })().finally(() => {
        running = null
      }))
    const read = async (r: Reading): Promise<Outcome> => {
      const s: Kept = { ...r, id: newId('stk'), at: now(), pointId: await whose(r.code), tried: false }
      asking.add(s.id)
      keep([...list.current, s])
      const out = (await flush()).get(s.id) ?? 'kept'
      asking.delete(s.id)
      return out
    }
    return { read, flush }
  }, [client, round])

  const live = useLiveState()
  const some = waiting.length > 0
  useEffect(() => {
    if (!some) return
    const again = () => void flush()
    again()
    const timer = setInterval(again, RETRY)
    window.addEventListener('online', again)
    return () => {
      clearInterval(timer)
      window.removeEventListener('online', again)
    }
  }, [some, live, flush])

  return { read, waiting, retry: flush }
}
