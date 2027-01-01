import { MutationCache, QueryClient, QueryClientProvider, useInfiniteQuery, useMutation, useQueryClient, type UseMutationOptions } from '@tanstack/react-query'
import { createTRPCClient, httpBatchLink, httpLink, splitLink, TRPCClientError } from '@trpc/client'
import type { inferRouterInputs, inferRouterOutputs } from '@trpc/server'
import { createTRPCContext } from '@trpc/tanstack-react-query'
import { createContext, use, useMemo, useRef, type ReactNode } from 'react'
import superjson from 'superjson'
import type { AppRouter } from '@server/router'
import type { Area } from '@shared/live'
import { setClock } from './clock'
import { haptic } from './haptics'
import { sayHere } from './i18n'
import { LATE, patiently } from './patience'
import { refresh } from './refresh'
import { authHeaders, session } from './session'
import { oneTap } from './tap'
import { dismiss, toast } from './toast'

const { TRPCProvider, useTRPC, useTRPCClient } = createTRPCContext<AppRouter>()

/** Typed access to every procedure: `useQuery(api.gate.board.queryOptions())`. */
export const useApi = useTRPC
export const useApiClient = useTRPCClient
export type Out = inferRouterOutputs<AppRouter>
export type In = inferRouterInputs<AppRouter>

const code = (e: unknown) => (e instanceof TRPCClientError ? (e.data as { code?: string } | null)?.code : undefined)
/** Why there was no answer at all. */
export const sayUnreached = (): string =>
  navigator.onLine
    ? sayHere('We could not reach the society server. Please try again.', 'सोसाइटी के सर्वर से बात नहीं हो पाई। फिर कोशिश करें।')
    : sayHere('You are offline. Try again when the signal is back.', 'इंटरनेट नहीं है। सिग्नल आने पर फिर कोशिश करें।')
/** A sentence for people, whatever went wrong. What the server refuses comes in the language of the page already. */
export function sayError(e: unknown): string {
  if (e instanceof TRPCClientError) return e.data ? e.message : sayUnreached()
  return e instanceof Error && e.message ? e.message : sayHere('Something went wrong. Please try again.', 'कुछ गड़बड़ हुई। फिर कोशिश करें।')
}
export const isSignedOut = (e: unknown): boolean => code(e) === 'UNAUTHORIZED'
export const isNotFound = (e: unknown): boolean => code(e) === 'NOT_FOUND'

const makeQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        // Live events tell us when data changes, so there is no need to keep asking.
        staleTime: 30_000,
        gcTime: 10 * 60_000,
        // Without a signal, say so at once and try again when it is back. The default waits in silence.
        networkMode: 'always',
        refetchOnReconnect: true,
        retry: (n, e) => n < 2 && !['UNAUTHORIZED', 'FORBIDDEN', 'NOT_FOUND', 'BAD_REQUEST'].includes(code(e) ?? ''),
        refetchOnWindowFocus: 'always',
      },
      mutations: { networkMode: 'always' },
    },
    mutationCache: new MutationCache(),
  })

const ask: typeof fetch = async (url, init) => {
  const asked = Date.now()
  const send = (signal?: AbortSignal | null) => session.transport.fetch(String(url), { ...init, signal })
  // A server inside the page is slow at times, but never out of reach.
  const res = await (session.transport.virtual ? send(init?.signal) : patiently(send, init))
  setClock(res.headers.get('date'), asked)
  return res
}
const makeClient = (societyId?: string) => {
  const how = { url: '/api/trpc', transformer: superjson, fetch: ask as never }
  return createTRPCClient<AppRouter>({
    links: [
      oneTap,
      splitLink({
        condition: (op) => op.type === 'mutation',
        // Each on its own, because its number belongs to it alone.
        true: httpLink({ ...how, headers: ({ op }) => ({ ...authHeaders(societyId), 'x-tap': op.context.tap as string }) }),
        false: httpBatchLink({ ...how, maxURLLength: 4000, maxItems: 12, headers: () => authHeaders(societyId) }),
      }),
    ],
  })
}

const SocietyScopeContext = createContext<string | null>(null)
/** The society head office is looking into, or null. */
export const useScope = (): string | null => use(SocietyScopeContext)

/**
 * Give head office one of these around a society's pages and every call inside acts in that society, with its own cache.
 */
export function ApiProvider({ societyId, children }: { societyId?: string; children: ReactNode }) {
  const { queryClient, client } = useMemo(() => ({ queryClient: makeQueryClient(), client: makeClient(societyId) }), [societyId])
  return (
    <SocietyScopeContext value={societyId ?? null}>
      <QueryClientProvider client={queryClient}>
        <TRPCProvider trpcClient={client} queryClient={queryClient}>
          {children}
        </TRPCProvider>
      </QueryClientProvider>
    </SocietyScopeContext>
  )
}

interface ActOptions<I, O> {
  /** Said in a toast on success. */
  done?: string | ((out: O, input: I) => string | null)
  /** Areas to refetch at once, without waiting for the live event. */
  touch?: Area[]
  onDone?: (out: O, input: I) => void
  /** Leave errors to the caller, for forms that show them in place. */
  quiet?: boolean
  feel?: 'yes' | 'light' | 'none'
  /** Sent by the page and not by a tap. Nobody waits for it, so nobody is told that it takes long. */
  byItself?: boolean
}

/**
 * One tap, one change: runs a mutation, says what happened, refreshes what it touched.
 * `run` resolves to the result, or undefined if it failed (the person has already been told).
 *
 *   const letIn = useAct(api.gate.letIn.mutationOptions(), { done: 'Let in', touch: ['gate'] })
 *   <Button busy={letIn.busy} onClick={() => letIn.run({ visitId })}>Let in</Button>
 */
// `any` for the error and context slots: tRPC narrows them per procedure and nothing here depends on them.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function useAct<I, O>(options: UseMutationOptions<O, any, I, any>, extra: ActOptions<I, O> = {}) {
  const queryClient = useQueryClient()
  const m = useMutation(options)
  // A second tap before the first has been answered is the same tap: a button only turns grey with the next frame, and the panel it
  // sits in takes a moment to slide away.
  const going = useRef(new Set<string>())
  const run = async (input: I): Promise<O | undefined> => {
    const tap = JSON.stringify(input) ?? ''
    if (going.current.has(tap)) return undefined
    going.current.add(tap)
    let rest = 0
    let waiting: number | undefined
    const tell = extra.byItself ? undefined : setTimeout(() => (waiting = toast(sayHere('No answer yet. Still trying.', 'अभी जवाब नहीं आया। कोशिश जारी है।'), { ms: 60_000 })), LATE)
    try {
      const out = await m.mutateAsync(input)
      rest = 350
      if (extra.feel !== 'none') haptic(extra.feel ?? 'light')
      refresh(queryClient, extra.touch ?? [])
      const text = typeof extra.done === 'function' ? extra.done(out, input) : extra.done
      if (text) toast(text, { tone: 'good' })
      extra.onDone?.(out, input)
      return out
    } catch (e) {
      haptic('warn')
      // The server knows how it stands, and this page acted on something older. On a dead line there is nothing newer to read.
      if (e instanceof TRPCClientError && e.data) refresh(queryClient, extra.touch ?? [])
      if (!extra.quiet) toast(sayError(e), { tone: 'bad' })
      return undefined
    } finally {
      clearTimeout(tell)
      if (waiting) dismiss(waiting)
      setTimeout(() => going.current.delete(tap), rest)
    }
  }
  return { run, busy: m.isPending, error: m.error ? sayError(m.error) : null, wrong: m.error ? whatIsWrong(m.error) : null, reset: m.reset, last: m.data }
}

/** Where in a form an answer belongs: the field the server could not accept, and the kind of refusal. */
function whatIsWrong(e: unknown): { field: string | null; code: string | null } {
  const data = e instanceof TRPCClientError ? (e.data as { field?: string | null; code?: string } | null) : null
  return { field: data?.field ?? null, code: data?.code ?? null }
}

/**
 * A long list, newest first, that loads more as asked. For procedures that take `before` and return `{ items, more }`.
 *
 *   const visits = usePages('gate', 'history', {}, (before) => client.gate.history.query({ before }), (v) => v.createdAt)
 */
export function usePages<I>(area: Area, name: string, input: unknown, fetch: (before?: Date) => Promise<{ items: I[]; more: boolean }>, at: (item: I) => Date) {
  const query = useInfiniteQuery({
    queryKey: [[area, name], { input, type: 'pages' }],
    queryFn: ({ pageParam }) => fetch(pageParam),
    initialPageParam: undefined as Date | undefined,
    getNextPageParam: (last) => (last.more && last.items.length ? at(last.items[last.items.length - 1]!) : undefined),
  })
  const items = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data])
  return { query, items, more: query.hasNextPage, loadMore: () => void query.fetchNextPage(), loadingMore: query.isFetchingNextPage }
}
