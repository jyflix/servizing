import { useQueries, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { useMemo } from 'react'
import { addDays, istDay } from '@shared/time'
import { useMe } from '@/app/me'
import { useApi, type Out } from '@/lib/api'
import { KINDS, type Machine, type Order, type Work } from './words'

const LONG = 5 * 60_000

type Answer = Out['assets']['list']
const NONE: Machine[] = []
const together = (found: UseQueryResult<Answer, unknown>[]) => ({ machines: found.flatMap((q) => q.data?.items ?? NONE), more: found.some((q) => !q.data || q.data.more) })
/**
 * Every machine there is. One answer of the server holds two hundred, so a larger place is asked for once more, kind by kind. Or what
 * a search does not find would look as if it were not there.
 */
export function useRegister(more: { enabled?: boolean; staleTime?: number } = {}) {
  const api = useApi()
  const query = useQuery(api.assets.list.queryOptions({}, more))
  const large = Boolean(query.data?.more)
  const rest = useQueries({ queries: large ? KINDS.map((kind) => api.assets.list.queryOptions({ kind }, more)) : [], combine: together })
  const first = query.data?.items
  const machines = useMemo(() => (!first ? NONE : rest.machines.length ? [...new Map([...first, ...rest.machines].map((m) => [m.id, m])).values()] : first), [first, rest.machines])
  return { query, machines, more: large && rest.more }
}

/** What the register says about one machine. Work and plans carry its name, but not the code on its plate. */
export function useMachine(assetId: string | null | undefined): Machine | null {
  const { machines } = useRegister({ enabled: Boolean(assetId), staleTime: LONG })
  return machines.find((m) => m.id === assetId) ?? null
}

/** What the list it was opened from says about a machine, so that its page can stand there before the rest of it has come. */
export function useListed(assetId: string): Machine | null {
  const lists = useQueryClient().getQueriesData<Answer>({ queryKey: [['assets', 'list']] })
  for (const [, list] of lists) {
    const found = list?.items.find((m) => m.id === assetId)
    if (found) return found
  }
  return null
}

/** And the same for a check: whichever list was on the screen before knows what it is about, and how it ended. */
export function useListedWork(id: string): Work | null {
  const lists = useQueryClient().getQueriesData<{ items: Work[] }>({ queryKey: [['assets', 'work']] })
  for (const [, list] of lists) {
    const found = list?.items?.find((w) => w.id === id)
    if (found) return found
  }
  return null
}

/** The same check the last time it was done, for the number it read then and the day it was. */
export function useLastTime(w: Pick<Order, 'id' | 'planId' | 'assetId' | 'everyDays' | 'dueOn'>): Order | null {
  const api = useApi()
  const me = useMe()
  const from = addDays(istDay(), -Math.min(400, Math.max(30, (w.everyDays ?? 30) * 2 + 7)))
  const past = useQuery(api.assets.work.queryOptions({ assetId: w.assetId ?? undefined, status: 'closed', from }, { enabled: Boolean(w.planId) && me.can('asset.view'), staleTime: LONG }))
  const before = past.data?.items.find((x) => x.planId === w.planId && x.status === 'done' && x.id !== w.id && x.dueOn <= w.dueOn)
  return useQuery(api.assets.workOrder.queryOptions({ workId: before?.id ?? '-' }, { enabled: Boolean(before), staleTime: Infinity })).data ?? null
}

/** Phones without a scanner of their own download one the first time. That has to happen upstairs, not in the cellar. */
export function fetchReader(): void {
  if ('BarcodeDetector' in window) return
  void Promise.all([import('barcode-detector/ponyfill'), import('zxing-wasm/reader/zxing_reader.wasm?url').then((m) => fetch(m.default))]).catch(() => {})
}

/** Vendors, licences and the plant log are pages of the admin, and of head office inside a society. Others get the facts without the link. */
export const useOffice = (): boolean => {
  const { role } = useMe().active
  return role === 'admin' || role === 'hq'
}
