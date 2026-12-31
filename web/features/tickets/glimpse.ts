import { useQueryClient, type Query } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { useMe } from '@/app/me'
import { rowsOf, sketch, withNow, type Lists } from './lists'
import type { Detail } from './words'

const ALL = { queryKey: [['tickets']] }

/**
 * What the list a complaint was opened from already knows about it. Its page starts with that, so the slip, the journey and the
 * next step arrive together with the page, and the photos and the story join them a moment later.
 */
export function useGlimpse(): (id: string) => Detail | undefined {
  const queryClient = useQueryClient()
  const me = useMe()
  return (id) => {
    const lists = queryClient.getQueryCache().findAll(ALL).sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt)
    for (const q of lists) {
      const x = rowsOf(q.state.data as Lists | undefined).find((r) => r.id === id)
      if (x) return sketch(x, me)
    }
    return undefined
  }
}

/**
 * Whatever happens on a complaint's page, the lists hear of it at once, so going back never shows what was true a minute ago.
 * One that was just raised joins the lists it belongs to.
 */
export function useTellLists(now: Detail | undefined, raised: boolean): void {
  const queryClient = useQueryClient()
  const fresh = useRef(raised)
  useEffect(() => {
    if (!now) return
    const holds = (q: Query) => rowsOf(q.state.data as Lists | undefined).some((x) => x.id === now.id)
    const nameOf = (q: Query) => (q.queryKey[0] as string[])[1] ?? ''
    const wants = (q: Query) => fresh.current && ['mine', 'board'].includes(nameOf(q))
    const lists = queryClient.getQueryCache().findAll({ ...ALL, predicate: (q) => q.state.data !== undefined && (holds(q) || wants(q)) })
    for (const q of lists) queryClient.setQueryData(q.queryKey, withNow(nameOf(q), q.state.data as Lists, now, wants(q)), { updatedAt: q.state.dataUpdatedAt })
    // This one is right now, but others may have moved as well: ask again when a list is next looked at.
    if (lists.length) void queryClient.invalidateQueries({ ...ALL, refetchType: 'none', predicate: (q) => lists.includes(q) })
  }, [now, queryClient])
}
