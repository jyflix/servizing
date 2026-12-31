import { useQuery, useQueryClient } from '@tanstack/react-query'
import { addDays, istDay } from '@shared/time'
import { useMe } from '@/app/me'
import { useApi } from '@/lib/api'
import type { Machine, Order } from './words'

const LONG = 5 * 60_000

/** What the register says about one machine. Work and plans carry its name, but not the code on its plate. */
export function useMachine(assetId: string | null | undefined): Machine | null {
  const api = useApi()
  const { data } = useQuery(api.assets.list.queryOptions({}, { enabled: Boolean(assetId), staleTime: LONG }))
  return data?.items.find((m) => m.id === assetId) ?? null
}

/** What the list it was opened from says about a machine, so that its page can stand there before the rest of it has come. */
export function useListed(assetId: string): Machine | null {
  const api = useApi()
  return useQueryClient().getQueryData(api.assets.list.queryKey({}))?.items.find((m) => m.id === assetId) ?? null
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
