import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { categoryOf, subOf, type Category, type SubCategory } from '@shared/catalog'
import { useBase } from '@/app/base'
import { useAct, useApi, type In } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { goto } from '@/lib/nav'
import { sound } from '@/lib/sound'
import type { Detail } from './words'

type Answers = Partial<Record<'unit' | 'place' | 'category' | 'sub' | 'other', string>>

/**
 * The questions live in the address, one history entry each. The phone's own back gesture then goes back one question instead of
 * throwing everything away, and any page can link straight into the middle, such as `complaints/new?place=Main gate`.
 */
export function useAnswers() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { state, key } = useLocation()
  const depth = (state as { depth?: number } | null)?.depth ?? 0
  const [leaving, setLeaving] = useState<string | null>(null)

  /** Answers one question, or takes back everything from there on. */
  const answer = (next: Answers, forget: (keyof Answers)[] = []) => {
    const q = new URLSearchParams(params)
    for (const k of forget) q.delete(k)
    for (const [k, v] of Object.entries(next)) q.set(k, v)
    void navigate({ search: q.toString() }, { state: { depth: depth + 1 } })
  }
  /** Goes to the finished complaint and forgets the questions, so that "back" from there does not reopen a sent form. */
  const leave = (to: string) => {
    setLeaving(to)
    if (depth) void navigate(-depth)
  }
  useEffect(() => {
    if (!leaving || depth) return
    goto('push')
    void navigate(leaving, { replace: true, viewTransition: true })
  }, [leaving, depth, key, navigate])

  const get = (k: keyof Answers) => params.get(k)
  const category = get('category') ? categoryOf(get('category')!) : null
  return { depth, leaving: leaving !== null, answer, leave, unit: get('unit'), place: get('place'), category, sub: category && get('sub') ? (subOf(category.id, get('sub')!) ?? null) : null, other: get('other') !== null }
}

export interface Problem {
  category: Category
  sub: SubCategory
}

/** Sends it, keeps the answer for the page that opens next, and hands over the complaint as it now stands. `always`: also when they have left by then. */
export function useRaise(onSent: (made: Detail) => void, always?: () => void) {
  const api = useApi()
  const queryClient = useQueryClient()
  const { t } = useWords()
  // The slip prints on the next page. Its code is fetched while the questions are answered, so nothing flickers in between.
  useEffect(() => void import('./TicketPage'), [])
  /** One press, one complaint, even when the network is slow and the thumb is not. */
  const gone = useRef(false)
  const raise = useAct(api.tickets.raise.mutationOptions(), {
    touch: ['tickets'],
    feel: 'yes',
    done: (made, _, here) => (here ? null : [t(`Complaint #${made.number} has been sent.`, `शिकायत #${made.number} भेज दी गई।`), { ms: 9000 }]),
    about: t('Your complaint', 'आपकी शिकायत'),
    always: (made) => {
      queryClient.setQueryData(api.tickets.get.queryKey({ ticketId: made.id }), made)
      always?.()
    },
    onDone: onSent,
  })
  return {
    busy: raise.busy,
    run: async (input: In['tickets']['raise']) => {
      if (gone.current) return
      gone.current = true
      // Allowed now, while a finger is on the glass, so that the slip can be heard printing.
      sound.unlock()
      if (!(await raise.run(input))) gone.current = false
    },
  }
}
export const useMadePage = () => {
  const base = useBase()
  return (made: { id: string }) => `${base}/complaints/${made.id}?new=1`
}

/** "Anything else" has no name of its own, so the first line of what they wrote becomes its title. */
export function titleFrom(sub: SubCategory, words: string): { title: string; detail: string } {
  const text = words.trim()
  if (sub.id !== 'other' || !text) return { title: '', detail: text }
  const first = text.split(/[\n.]/)[0]!.trim()
  const title = first.length > 70 ? `${first.slice(0, 67).trimEnd()}...` : first
  return { title, detail: text === title ? '' : text }
}
