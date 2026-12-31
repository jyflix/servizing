import { CheckCircle, CurrencyInr, SignIn, SignOut, Truck, UsersThree, type Icon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { fmtSpan } from '@shared/duty'
import { rupees } from '@shared/money'
import { fmtDate, fmtDuration, istDay } from '@shared/time'
import { useAsLeft } from '@/app/asLeft'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { kindFace, visitorName } from '@/features/gate/words'
import { categoryIcon } from '@/features/tickets/face'
import { useApi } from '@/lib/api'
import { useGo } from '@/lib/nav'
import { Button } from '@/ui/Button'
import { Chips } from '@/ui/Form'
import { Section } from '@/ui/Surface'
import type { Flat } from './FlatPage'
import { useAccount } from './FlatSide'
import { everyone, first, permitFace, relationWords } from './words'

const english = (en: string) => en

type Kind = 'people' | 'complaint' | 'payment' | 'visitor' | 'permit'
interface Line {
  id: string
  /** `YYYY-MM-DD`, or an instant for things with a time. */
  at: string
  kind: Kind
  icon: Icon
  text: string
  more?: string
  to?: string
  /** One of the family going out, noted at the gate like a visit. */
  out?: string
}
const FEW = 12

/** A busy flat has three deliveries a day. In the whole story they are one line, or nothing else could be seen. */
function together(lines: readonly Line[]): Line[] {
  const days = new Map<string, Line[]>()
  for (const l of lines) if (l.kind === 'visitor') days.set(l.at, [...(days.get(l.at) ?? []), l])
  return lines.flatMap((l) => {
    if (l.kind !== 'visitor') return l
    const day = days.get(l.at)!
    if (day[0] !== l) return []
    const came = [...new Set(day.filter((x) => !x.out).map((x) => x.text.split(',')[0]!))]
    const gone = [...new Set(day.flatMap((x) => x.out ?? []))]
    const went = gone.length ? `${everyone(gone, english)} went out` : ''
    return { id: `v${l.at}`, at: l.at, kind: l.kind, icon: came.length ? UsersThree : l.icon, text: came.length ? came.join(', ') : went, more: came.length ? went || undefined : undefined }
  })
}

/** What has happened at this flat, newest first: who came and went, what broke, what was paid. One list, because callers do not say which kind they mean. */
export function FlatHistory({ flat }: { flat: Flat }) {
  const api = useApi()
  const me = useMe()
  const go = useGo()
  const base = useBase()
  const [only, setOnly] = useAsLeft<Kind | 'all'>('flat history', 'all')
  const [all, setAll] = useAsLeft('flat history all', false)
  const complaints = useQuery(api.tickets.list.queryOptions({ unitId: flat.id }, { enabled: me.can('ticket.viewAll') }))
  const visits = useQuery(api.gate.log.queryOptions({ search: flat.label }, { enabled: me.can('gate.log') }))
  const permits = useQuery(api.security.permits.queryOptions({ only: 'all' }))
  const account = useAccount(flat.id)
  const lines = useMemo(() => {
    const out: Line[] = []
    for (const p of flat.past) {
      const who = `${p.name}, ${relationWords[p.relation].en.toLowerCase()}`
      if (p.movedOutOn) out.push({ id: `out${p.id}`, at: p.movedOutOn, kind: 'people', icon: SignOut, text: `${who}, moved out`, more: p.movedInOn ? `Here since ${fmtDate(p.movedInOn, { year: true })}` : undefined })
    }
    const joined = new Map<string, string[]>()
    for (const p of flat.people) if (p.movedInOn) joined.set(p.movedInOn, [...(joined.get(p.movedInOn) ?? []), first(p.name)])
    for (const [day, who] of joined) out.push({ id: `in${day}`, at: day, kind: 'people', icon: SignIn, text: `${who.join(', ')} moved in` })
    for (const x of complaints.data?.items ?? []) if (x.status === 'closed' || x.status === 'cancelled') out.push({ id: x.id, at: istDay(x.closedAt ?? x.createdAt), kind: 'complaint', icon: x.status === 'closed' ? categoryIcon(x.category) : CheckCircle, text: x.title, more: x.status === 'cancelled' ? `#${x.number}, cancelled` : [`#${x.number}`, x.resolvedAt && `fixed in ${fmtDuration(x.resolvedAt.getTime() - x.createdAt.getTime())}`, x.assignee && `by ${x.assignee.name}`].filter(Boolean).join(', '), to: `${base}/complaints/${x.id}` })
    for (const p of account.data?.payments ?? []) if (p.status === 'confirmed') out.push({ id: p.id, at: p.paidOn, kind: 'payment', icon: CurrencyInr, text: p.reversed ? `${rupees(p.amountPaise)} came back` : `Paid ${rupees(p.amountPaise)}`, more: [p.methodLabel, p.receiptNo && `receipt ${p.receiptNo}`].filter(Boolean).join(', ') })
    for (const v of visits.data?.items ?? []) if (v.unitId === flat.id && v.enteredAt) {
      const line = { id: v.id, at: istDay(v.enteredAt), kind: 'visitor' as const, icon: kindFace[v.kind].icon }
      if (v.kind === 'child_exit') out.push({ ...line, out: first(v.name), text: `${v.name} went out`, more: v.decidedBy ? `Allowed by ${first(v.decidedBy)}` : undefined })
      else out.push({ ...line, text: visitorName(v), more: [kindFace[v.kind].en, v.decidedBy && `let in by ${first(v.decidedBy)}`].filter(Boolean).join(', ') })
    }
    for (const p of permits.data?.items ?? []) if (p.unitId === flat.id && p.status === 'done') out.push({ id: p.id, at: p.toDay < istDay() ? p.toDay : p.fromDay, kind: 'permit', icon: Truck, text: permitFace[p.kind].en, more: [fmtSpan(p.fromDay, p.toDay), p.contractor].filter(Boolean).join(', '), to: `${base}/permits?id=${p.id}` })
    return out.sort((a, b) => b.at.localeCompare(a.at))
  }, [flat, complaints.data, visits.data, permits.data, account.data, base])
  const kinds: { value: Kind | 'all'; label: string }[] = [
    { value: 'all', label: 'Everything' },
    ...([['people', 'People'], ['complaint', 'Complaints'], ['payment', 'Payments'], ['visitor', 'Visitors'], ['permit', 'Works']] as const).filter(([k]) => lines.some((l) => l.kind === k)).map(([value, label]) => ({ value, label })),
  ]
  const list = only === 'all' ? together(lines) : lines.filter((l) => l.kind === only)
  const shown = all ? list.slice(0, 120) : list.slice(0, FEW)
  if (!lines.length) return null
  return (
    <Section title="What has happened here">
      {kinds.length > 2 && <Chips scroll label="Show" value={only} onChange={(k) => { setOnly(k); setAll(false) }} options={kinds} className="mb-3" />}
      <ol className="card px-5 py-2">
        {shown.map((l, i) => {
          const newDay = shown[i - 1]?.at !== l.at
          const inner = (
            <>
              <span className="w-[5.25rem] shrink-0 pt-0.5 t-small text-ink-3 t-num">{newDay && fmtDate(l.at)}</span>
              <span className="relative flex w-6 shrink-0 justify-center self-stretch" aria-hidden>
                {i < shown.length - 1 && <span className="absolute bottom-[-0.9rem] top-7 w-px bg-line" />}
                <l.icon size={20} weight="duotone" className="mt-0.5 text-ink-2" />
              </span>
              <span className="min-w-0 flex-1"><span className="block font-[580] leading-snug [overflow-wrap:anywhere]">{l.text}</span>{l.more && <span className="block t-small text-ink-2 [overflow-wrap:anywhere]">{l.more}</span>}</span>
            </>
          )
          const to = l.to
          return <li key={l.id}>{to ? <button type="button" onClick={() => go(to)} className="flex w-full items-start gap-3 rounded-lg py-2.5 text-left hover:bg-slab/50">{inner}</button> : <div className="flex items-start gap-3 py-2.5">{inner}</div>}</li>
        })}
        {!shown.length && <li className="flex items-center gap-3 py-4 text-ink-2"><UsersThree size={20} aria-hidden />Nothing of this kind yet.</li>}
      </ol>
      {list.length > shown.length && <Button tone="slab" full className="mt-3" onClick={() => setAll(true)}>{`Show ${Math.min(list.length, 120) - shown.length} more`}</Button>}
    </Section>
  )
}
