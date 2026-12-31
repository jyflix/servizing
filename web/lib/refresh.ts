import type { QueryClient } from '@tanstack/react-query'
import type { Area } from '@shared/live'

/**
 * Fetches these areas again, or everything. What is being read for the very first time cannot be interrupted, and may be from just
 * before the change, so it is read once more when it has come.
 */
export function refresh(cache: QueryClient, areas?: readonly Area[]): void {
  for (const filter of areas ? areas.map((area) => ({ queryKey: [[area]] })) : [{}]) {
    const first = cache.getQueryCache().findAll({ ...filter, fetchStatus: 'fetching', predicate: (q) => q.state.data === undefined })
    void cache.invalidateQueries(filter)
    for (const q of first) void Promise.resolve(q.promise).then(() => cache.invalidateQueries({ queryKey: q.queryKey, exact: true }), () => {})
  }
}
