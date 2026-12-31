import { useQuery } from '@tanstack/react-query'
import type { TreeId } from '@shared/catalog'
import { useApi } from '@/lib/api'

/** Codes, names and trees the builder's other societies already use. */
export function useTaken(except?: string): { codes: Record<string, string>; names: string[]; trees: Partial<Record<TreeId, string>>; ready: boolean } {
  const api = useApi()
  const q = useQuery(api.org.admins.queryOptions())
  const codes: Record<string, string> = {}
  const trees: Partial<Record<TreeId, string>> = {}
  const names: string[] = []
  for (const s of q.data ?? []) {
    if (s.societyId === except) continue
    codes[s.code] = s.society
    trees[s.tree as TreeId] ??= s.society
    names.push(s.society.trim().toLowerCase())
  }
  // A list that could not be fetched must not stop anybody: the server checks the code again when it counts.
  return { codes, names, trees, ready: !q.isPending }
}
