import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useApi, type Out } from '@/lib/api'

type Full = Out['community']['notice']
type Page = Out['community']['notices']

/** The same notice as a list on this phone has it. Everything on my own board was sent to me; the office's list holds other people's too. */
function fromLists(cache: QueryClient, id: string): Full | undefined {
  for (const [key, list] of cache.getQueriesData<Page | { pages: Page[] }>({ queryKey: [['community', 'notices']] })) {
    const found = list && ('pages' in list ? list.pages : [list]).flatMap((p) => p.items).find((n) => n.id === id)
    const { view = 'mine' } = (key[1] as { input?: { view?: string } } | undefined)?.input ?? {}
    if (found) return { ...found, mine: view === 'mine' }
  }
}

/** One notice. The list it was opened from already holds its words, so they stand there at once, even on a slow line. */
export function useNotice(id: string) {
  const api = useApi()
  const cache = useQueryClient()
  return useQuery(api.community.notice.queryOptions({ noticeId: id }, { placeholderData: () => fromLists(cache, id) }))
}
