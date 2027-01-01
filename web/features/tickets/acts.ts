import { useQueryClient } from '@tanstack/react-query'
import type { TicketAction } from '@shared/tickets'
import { useAct, useApi, type In } from '@/lib/api'
import type { Detail } from './words'

/** Every change answers with the complaint as it now stands. Keeping that moves the page at once, before any list is asked again. */
export function useKeep() {
  const api = useApi()
  const queryClient = useQueryClient()
  return (now: Detail) => void queryClient.setQueryData(api.tickets.get.queryKey({ ticketId: now.id }), now)
}

type Step = Omit<In['tickets']['act'], 'ticketId' | 'action'>
interface StepOptions {
  done?: string | ((now: Detail) => string | null)
  onDone?: (now: Detail) => void
  /** As with `useAct`: whatever they have opened since. */
  always?: () => void
  quiet?: boolean
}
/** One step on one complaint: accept, go, start, hold, finish, confirm, reopen or cancel. */
export function useStep(ticketId: string, { done, onDone, always, quiet }: StepOptions = {}) {
  const api = useApi()
  const keep = useKeep()
  const act = useAct(api.tickets.act.mutationOptions(), {
    touch: ['tickets'],
    feel: 'yes',
    quiet,
    done: typeof done === 'function' ? (now) => done(now) : done,
    always: (now) => {
      keep(now)
      always?.()
    },
    onDone,
  })
  return { ...act, run: (action: Exclude<TicketAction, 'assign'>, more: Step = {}) => act.run({ ticketId, action, ...more }) }
}
