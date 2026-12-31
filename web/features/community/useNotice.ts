import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useApi, type Out } from '@/lib/api'

type Full = Out['community']['notice']
type Page = Out['community']['notices']

/** The same notice as a list on this phone has it. Lists do not say whether it was sent to me, so nothing is asked of the reader yet. */
function fromLists(cache: QueryClient, id: string): Full | undefined {
  for (const [, list] of cache.getQueriesData<Page | { pages: Page[] }>({ queryKey: [['community', 'notices']] })) {
    const found = list && ('pages' in list ? list.pages : [list]).flatMap((p) => p.items).find((n) => n.id === id)
    if (found) return { ...found, mine: false }
  }
}

/** One notice. The list it was opened from already holds its words, so they stand there at once, even on a slow line. */
export function useNotice(id: string) {
  const api = useApi()
  const cache = useQueryClient()
  return useQuery(api.community.notice.queryOptions({ noticeId: id }, { placeholderData: () => fromLists(cache, id) }))
}
