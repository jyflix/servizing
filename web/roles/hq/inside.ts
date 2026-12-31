import superjson from 'superjson'
import { useQueries } from '@tanstack/react-query'
import type { In, Out } from '@/lib/api'
import { authHeaders, session } from '@/lib/session'

/**
 * One question put to a society from outside it. Pages that need the same answer from every society at once would otherwise have to
 * mount a client for each of them.
 */
async function call<T>(societyId: string, name: string, input: unknown, post: boolean): Promise<T> {
  const body = JSON.stringify(superjson.serialize(input))
  const headers = { ...authHeaders(societyId), 'content-type': 'application/json' }
  let res: Response
  try {
    res = post
      ? await session.transport.fetch(`/api/trpc/${name}`, { method: 'POST', headers, body })
      : await session.transport.fetch(`/api/trpc/${name}?input=${encodeURIComponent(body)}`, { headers })
  } catch {
    throw new Error('We could not reach the server. Please try again.')
  }
  const out = await res.json().catch(() => null)
  if (!out?.result) throw new Error(out?.error ? (out.error.json?.message ?? out.error.message) : 'Something went wrong. Please try again.')
  return superjson.deserialize<T>(out.result.data)
}

/** Where a notice from head office is up: one copy for everybody, or one for each society it was sent to. */
export type Copy = { societyId: string; noticeId: string }
export type Readers = Pick<Out['community']['noticeStats'], 'reach' | 'read' | 'acknowledged' | 'coming'>

/** Who has read a notice, society by society. Readers do not announce themselves, so it looks again every half minute. */
export function useReaders(copies: readonly Copy[]) {
  return useQueries({
    queries: copies.map((c) => ({
      queryKey: [['community', 'noticeStats'], c],
      queryFn: async (): Promise<Readers> => {
        const { reach, read, acknowledged, coming } = await call<Out['community']['noticeStats']>(c.societyId, 'community.noticeStats', { noticeId: c.noticeId } satisfies In['community']['noticeStats'], false)
        return { reach, read, acknowledged, coming }
      },
      refetchInterval: 30_000,
    })),
    combine: (all) => ({ by: new Map(copies.map((c, i) => [c.societyId, all[i]!.data])), pending: all.some((q) => q.isPending), failed: all.length > 0 && all.every((q) => q.isError), retry: () => all.forEach((q) => void q.refetch()) }),
  })
}

/** The notices that are up in a society, or were, for finding the copy it was sent. */
export const noticesOf = (societyId: string, view: 'all' | 'archive') => call<Out['community']['notices']>(societyId, 'community.notices', { view } satisfies In['community']['notices'], false)
export const takeDown = (c: Copy) => call<Out['community']['removeNotice']>(c.societyId, 'community.removeNotice', { noticeId: c.noticeId } satisfies In['community']['removeNotice'], true)
