import type { QueryClient } from '@tanstack/react-query'
import type { useApi } from '@/lib/api'

/**
 * Everything a society's first page asks for, so that head office can ask while it is still looking at the building from outside.
 * What fails here is left to the page itself, which asks again and says so.
 */
export async function askFirstPage(api: ReturnType<typeof useApi>, cache: QueryClient): Promise<void> {
  const me = api.me.get.queryOptions()
  await Promise.all([cache.prefetchQuery(me), cache.prefetchQuery(api.society.overview.queryOptions()), cache.prefetchQuery(api.people.requests.queryOptions())])
  const society = cache.getQueryData(me.queryKey)?.society
  if (!society) return
  if (society.status === 'onboarding') {
    await Promise.all([
      cache.prefetchQuery(api.society.facade.queryOptions({ lens: 'occupancy' })),
      cache.prefetchQuery(api.society.settings.queryOptions()),
      cache.prefetchQuery(api.team.staff.queryOptions()),
      cache.prefetchQuery(api.assets.list.queryOptions({})),
      cache.prefetchQuery(api.assets.licences.queryOptions()),
      cache.prefetchQuery(api.org.handovers.queryOptions({})),
    ])
    return
  }
  const now = cache.getQueryData(api.society.overview.queryKey())
  await Promise.all([
    cache.prefetchQuery(api.society.facade.queryOptions({ lens: 'complaints' })),
    cache.prefetchQuery(api.society.feed.queryOptions()),
    // The names behind two of the figures. Without them those lines would grow just after the page has arrived.
    now && now.staff.present < now.staff.expected && cache.prefetchQuery(api.team.staff.queryOptions()),
    now?.money?.toCheck && cache.prefetchQuery(api.billing.payments.queryOptions({ status: 'submitted' })),
  ])
}
