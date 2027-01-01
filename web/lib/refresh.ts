import type { QueryClient } from '@tanstack/react-query'
import type { Area } from '@shared/live'

/** What is being read for the very first time cannot be interrupted, and may be from just before the change, so it is read once more when it has come. */
function readAgain(cache: QueryClient, filter: { queryKey?: string[][] }): void {
  const first = cache.getQueryCache().findAll({ ...filter, fetchStatus: 'fetching', predicate: (q) => q.state.data === undefined })
  void cache.invalidateQueries(filter)
  for (const q of first) void Promise.resolve(q.promise).then(() => cache.invalidateQueries({ queryKey: q.queryKey, exact: true }), () => {})
}

/** Fetches these areas again, or everything. */
export function refresh(cache: QueryClient, areas?: readonly Area[]): void {
  for (const filter of areas ? areas.map((area) => ({ queryKey: [[area]] })) : [{}]) readAgain(cache, filter)
}

/** Who is at the gate, what the flats have answered, and who calls for help. Nobody can wait for these until the next time somebody asks. */
const URGENT = [['gate', 'ringing'], ['gate', 'board'], ['care', 'active'], ['care', 'mySos']]
/** A page asks for these and opens its live line at the same moment. What happens in between is in no answer and on no line. */
export const refreshUrgent = (cache: QueryClient): void => URGENT.forEach((path) => readAgain(cache, { queryKey: [path] }))
