import { useInfiniteQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { useSearchParams } from 'react-router'
import { useAct, useApi, useApiClient } from '@/lib/api'
import { toast } from '@/lib/toast'
import type { Handover } from './words'

export type Show = 'open' | 'done'

/** The handovers in view, a hundred at a time, soonest first as the server sends them. */
export function useHandovers(input: { societyId?: string; show: Show; search: string }) {
  const client = useApiClient()
  const query = useInfiniteQuery({
    queryKey: [['org', 'handovers'], { input, type: 'pages' }],
    queryFn: ({ pageParam }) => client.org.handovers.query({ ...input, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last, _all, offset) => (last.more ? offset + last.items.length : undefined),
    // Typing in the search box keeps the last answer on screen until the next one is there.
    placeholderData: (before) => before,
  })
  const items = useMemo(() => {
    // Somebody ticking a step while the next page loads can move a flat across the boundary between them.
    const seen = new Set<string>()
    return (query.data?.pages.flatMap((p) => p.items) ?? []).filter((h) => !seen.has(h.id) && seen.add(h.id))
  }, [query.data])
  return { query, items, counts: query.data?.pages[0]?.counts }
}

/** Ticks a step, says so, and lets it be taken back at once. */
export function useTick() {
  const api = useApi()
  const act = useAct(api.org.tickStep.mutationOptions(), { touch: ['org'] })
  const tick = async (h: Handover, step: { id: string; label: string }, done: boolean, on?: string) => {
    const out = await act.run({ handoverId: h.id, step: step.id, done, on })
    if (!out) return
    const undo = { label: 'Undo', run: () => void act.run({ handoverId: h.id, step: step.id, done: !done, on: done ? undefined : (h.steps.find((s) => s.id === step.id)?.doneOn ?? undefined) }) }
    if (done && out.stage === 'done') toast(`${h.unit} is fully handed over`, { tone: 'good', action: undo })
    else toast(done ? `Ticked for ${h.unit}: ${step.label}` : `Not done after all: ${step.label}`, { tone: done ? 'good' : 'plain', action: undo })
    return out
  }
  return { tick, busy: act.busy, left: act.left }
}

/** State kept in the address, without the page jumping to its top each time something opens. */
export function useQuiet(name: string): [string | null, (value: string | null) => void] {
  const [params, setParams] = useSearchParams()
  const set = (value: string | null) =>
    setParams(
      (now) => {
        const next = new URLSearchParams(now)
        if (value === null) next.delete(name)
        else next.set(name, value)
        return next
      },
      { replace: true, preventScrollReset: true },
    )
  return [params.get(name), set]
}
