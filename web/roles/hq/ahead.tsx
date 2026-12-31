import { dehydrate, hydrate, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode, type SyntheticEvent } from 'react'
import { askFirstPage } from '@/features/society/first'
import { ApiProvider, useApi } from '@/lib/api'
import { LiveRefresh } from '@/lib/live'

/** What each society has answered so far. An `ApiProvider` forgets everything when its pages close, and head office goes in and out all day. */
const kept = new Map<string, QueryClient>()

/** Goes just inside an `ApiProvider`: starts from what that society has already told us, answers still on their way included. */
export function Kept({ societyId, children }: { societyId: string; children?: ReactNode }) {
  const cache = useQueryClient()
  useState(() => {
    const before = kept.get(societyId)
    if (before) hydrate(cache, dehydrate(before, { shouldDehydrateQuery: (q) => q.state.data !== undefined || q.state.fetchStatus === 'fetching' }))
  })
  useEffect(() => {
    kept.set(societyId, cache)
    // From here on nobody tells it what changes, so whoever opens it again sees the old answers and asks for new ones at once.
    return () => void cache.invalidateQueries({ refetchType: 'none' })
  }, [societyId, cache])
  return <>{children}</>
}

/** Asks a society for its first page while its building still stands in front of us. Going in then finds the lights on. */
export function AskAhead({ societyId, after = 0 }: { societyId: string; /** Lets something else have the machine first. */ after?: number }) {
  return (
    <ApiProvider key={societyId} societyId={societyId}>
      <Kept societyId={societyId}>
        <LiveRefresh />
        <Ask after={after} />
      </Kept>
    </ApiProvider>
  )
}
function Ask({ after }: { after: number }) {
  const api = useApi()
  const cache = useQueryClient()
  useEffect(() => {
    const timer = setTimeout(() => void askFirstPage(api, cache), after)
    return () => clearTimeout(timer)
  }, [api, cache, after])
  return null
}

/** Put this around the pages outside the societies. Pointing at any way in is enough to start fetching what lies behind it. */
export function Ahead({ children }: { children: ReactNode }) {
  const [aimed, setAimed] = useState<string | null>(null)
  const aim = (e: SyntheticEvent) => {
    const to = (e.target as Element).closest?.('a[href*="/hq/society/"]')?.getAttribute('href')
    const id = to && /\/hq\/society\/([^/?#]+)/.exec(to)?.[1]
    if (id && id !== aimed) setAimed(id)
  }
  return (
    <div className="contents" onPointerOver={aim} onPointerDown={aim} onFocus={aim}>
      {children}
      {/* A mouse on its way across the table passes over every society. Only where it stops is worth asking. */}
      {aimed && <AskAhead societyId={aimed} after={120} />}
    </div>
  )
}
