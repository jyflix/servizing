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
import { useLeft } from './hooks'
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

type Said = string | [text: string, more: Parameters<typeof toast>[1]] | null
interface ActOptions<I, O> {
  /** Said in a toast on success. `here` is false when they have gone on to something else, and see nothing of it but this. */
  done?: string | ((out: O, input: I, here: boolean) => Said)
  /** Areas to refetch at once, without waiting for the live event. */
  touch?: Area[]
  /**
   * What the screen does then: the panel closes, the next page opens. Left out once whoever tapped has gone on to something else: on a slow
   * line an answer can take half a minute, and would close what they have opened since.
   */
  onDone?: (out: O, input: I) => void
  /** What is true wherever they are by then: a draft that has been sent is thrown away, the newest state is kept. */
  always?: (out: O, input: I) => void
  /** Whether the panel is open, where this stands outside of it. */
  open?: boolean
  /** Whom it is about, said before it is told that it takes long or went wrong. By then they may be busy with somebody else. */
  about?: string | ((input: I) => string)
  /** Leave errors to the caller, for forms that show them in place. */
  quiet?: boolean
  /** It looks something up and changes nothing. Once they have gone on, nobody waits for that answer. */
  question?: boolean
  feel?: 'yes' | 'light' | 'none'
  /** Sent by the page and not by a tap. Nobody waits for it, so nobody is told that it takes long. */
  byItself?: boolean
}

/**
 * One tap, one change: runs a mutation, says what happened, refreshes what it touched.
 * `run` resolves to the result, or undefined if it failed (the person has already been told). Whoever goes on after that asks `left()` before
 * closing anything: see `onDone`.
 *
 *   const letIn = useAct(api.gate.letIn.mutationOptions(), { done: 'Let in', touch: ['gate'] })
 *   <Button busy={letIn.busy} onClick={() => letIn.run({ visitId })}>Let in</Button>
 */
// `any` for the error and context slots: tRPC narrows them per procedure and nothing here depends on them.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function useAct<I, O>(options: UseMutationOptions<O, any, I, any>, extra: ActOptions<I, O> = {}) {
  const queryClient = useQueryClient()
  const m = useMutation(options)
  const since = useLeft(extra.open)
  const last = useRef<() => boolean>(() => false)
  // A second tap before the first has been answered is the same tap: a button only turns grey with the next frame, and the panel it
  // sits in takes a moment to slide away.
  const going = useRef(new Map<string, () => void>())
  const run = async (input: I): Promise<O | undefined> => {
    const tap = JSON.stringify(input) ?? ''
    if (going.current.has(tap)) return undefined
    const left = (last.current = since())
    let rest = 0
    let waiting: number | undefined
    const about = typeof extra.about === 'function' ? extra.about(input) : extra.about
    const whose = about ? `${about}: ` : ''
    const tell = extra.byItself ? undefined : setTimeout(() => (waiting = toast(whose + sayHere('No answer yet. Still trying.', 'अभी जवाब नहीं आया। कोशिश जारी है।'), { ms: 60_000 })), LATE)
    let known = false
    going.current.set(tap, () => {
      known = true
      clearTimeout(tell)
      if (waiting) dismiss(waiting)
    })
    try {
      const out = await m.mutateAsync(input)
      // A question can be asked again at once: that changes nothing.
      rest = extra.question ? 0 : 350
      if (extra.feel !== 'none') haptic(extra.feel ?? 'light')
      refresh(queryClient, extra.touch ?? [])
      const here = !left()
      const said = typeof extra.done === 'function' ? extra.done(out, input, here) : extra.done
      const [text, more] = Array.isArray(said) ? said : [said]
      if (text) toast(text, { tone: 'good', ...more })
      // They were told that it takes long, and have left. Nothing else tells them how it went.
      else if (said === undefined && waiting && !here && !extra.question) toast(sayHere('What you sent before has gone through.', 'पहले जो भेजा था, वह पहुंच गया।'), { tone: 'good' })
      extra.always?.(out, input)
      if (here) extra.onDone?.(out, input)
      return out
    } catch (e) {
      if (known) return undefined
      haptic('warn')
      // The server knows how it stands, and this page acted on something older. On a dead line there is nothing newer to read.
      if (e instanceof TRPCClientError && e.data) refresh(queryClient, extra.touch ?? [])
      const gone = left()
      // A form that shows its errors in their place has gone together with that place.
      if (gone ? !extra.question && !(extra.quiet && extra.byItself) : !extra.quiet) {
        toast((whose || (gone ? `${sayHere('What you sent before did not go through.', 'पहले जो भेजा था, वह नहीं पहुंचा।')} ` : '')) + sayError(e), { tone: 'bad' })
      }
      return undefined
    } finally {
      clearTimeout(tell)
      if (waiting) dismiss(waiting)
      setTimeout(() => going.current.delete(tap), rest)
    }
  }
  /** News has come by itself of what became of it. So nobody is told any more that there is no answer. */
  const heard = (input: I) => going.current.get(JSON.stringify(input) ?? '')?.()
  return { run, heard, /** Whether they have gone on to something else since the last tap. */ left: () => last.current(), busy: m.isPending, error: m.error ? sayError(m.error) : null, wrong: m.error ? whatIsWrong(m.error) : null, reset: m.reset, last: m.data }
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
