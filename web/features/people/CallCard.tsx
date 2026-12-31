import { ArrowSquareOut, CheckCircle, X } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'motion/react'
import type { ReactNode } from 'react'
import { fmtPhone } from '@shared/format'
import { rupees } from '@shared/money'
import { fmtDate, fmtTime, istDay } from '@shared/time'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { kindFace, visitorName } from '@/features/gate/words'
import { toPayBy, type Part } from '@/features/money/toPay'
import { categoryIcon, statusWords } from '@/features/tickets/face'
import { TimeLeft } from '@/features/tickets/TimeLeft'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { spring } from '@/motion/tokens'
import { Avatar } from '@/ui/Avatar'
import { ButtonLink, IconButton } from '@/ui/Button'
import { CallButton } from '@/ui/Call'
import { Await, Skeleton } from '@/ui/Feedback'
import { Lamp } from '@/ui/Lamp'
import { Row } from '@/ui/Surface'
import { FlatActions } from './FlatActions'
import type { Flat } from './FlatPage'
import { RowPlate } from './Flats'
import { useAccount } from './FlatSide'
import { useWhere } from './helperBits'
import { floorWords, helperWords, low, occupancyWords, permitFace, permitState, relationWords } from './words'

const english = (en: string) => en

/** The caller's flat, on one card: who they are, what is open, what they owe, and who is inside right now. */
export function CallCard({ unitId, who, onClose }: { unitId: string; who: string | null; onClose: () => void }) {
  const api = useApi()
  const q = useQuery(api.people.flat.queryOptions({ unitId }))
  return (
    <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={spring.quick} className="card overflow-hidden" aria-label="The caller's flat" aria-live="polite">
      <Await query={q} skeleton={<div className="space-y-5 p-5"><Skeleton className="h-16" /><Skeleton className="h-14" /><Skeleton className="h-56" /></div>}>
        {(flat) => <Card flat={flat} who={who} onClose={onClose} />}
      </Await>
    </motion.section>
  )
}

/** `61 days late`, or `₹6,050 of it by 31 Dec` when a later bill is open as well. */
const duePart = (p: Part, more: boolean): string => `${more ? `${rupees(p.paise)} of it ` : ''}${p.daysLate > 0 ? `${more ? 'is ' : ''}${p.daysLate} days late` : `${more ? 'by' : 'due'} ${fmtDate(p.dueOn)}`}`

function Card({ flat, who, onClose }: { flat: Flat; who: string | null; onClose: () => void }) {
  const base = useBase()
  const caller = flat.people.find((p) => p.id === who) ?? flat.people.find((p) => p.primary)
  const people = [...flat.people].sort((a, b) => Number(b.id === who) - Number(a.id === who))
  return (
    <>
      {/* On a phone the name gets a line of its own under the plate. */}
      <header className="flex flex-wrap items-start gap-x-4 gap-y-3 p-5 pb-4">
        <RowPlate label={flat.label} to={`${base}/people/${flat.id}`} size="l" />
        <div className="min-w-0 flex-1 max-[619px]:order-1 max-[619px]:basis-full">
          <h2 className="t-title [overflow-wrap:anywhere]">{caller?.name ?? occupancyWords[flat.occupancy]}</h2>
          <p className="mt-1 t-label text-ink-2">{`Tower ${flat.tower}, ${floorWords(flat.floor, english)}. ${flat.layout}. ${occupancyWords[flat.occupancy]}.`}</p>
        </div>
        <span className="-mr-1.5 -mt-1 flex items-center gap-1 max-[619px]:ml-auto">
          <ButtonLink to={`${base}/people/${flat.id}`} tone="ghost" size="s" icon={ArrowSquareOut}>Open</ButtonLink>
          <IconButton icon={X} label="Close this flat" onClick={onClose} />
        </span>
      </header>
      <FlatActions flat={flat} known={flat} focusFirst className="px-5" />
      <div className="mt-5 grid border-t border-line min-[760px]:grid-cols-2">
        <Block title="People" className="min-[760px]:border-r">
          <ul className="space-y-1">
            {people.map((p) => (
              <li key={p.id} className={cx('-mx-2 flex min-h-14 items-center gap-3 rounded-xl px-2 py-1', p.id === who && 'bg-enamel-soft')}>
                <Avatar name={p.name} size={38} />
                <span className="min-w-0 flex-1"><span className="block truncate font-[640] leading-snug">{p.name}</span><span className="block t-small text-ink-2">{p.phone && <span className="mr-2 select-all text-[0.9375rem] font-[600] text-ink t-num">{fmtPhone(p.phone)}</span>}{p.child ? 'Child' : relationWords[p.relation].en}{!p.livesHere && ', elsewhere'}{p.senior && ', senior'}</span></span>
                <CallButton phone={p.phone} name={p.name} className="min-[760px]:!size-10 min-[760px]:!min-h-10" />
              </li>
            ))}
            {!people.length && <li className="text-ink-2">Nobody is linked to this flat.</li>}
          </ul>
        </Block>
        <div className="max-[759px]:border-t max-[759px]:border-line">
          <Owes flat={flat} />
          <InsideNow flat={flat} />
        </div>
      </div>
      <Open flat={flat} />
    </>
  )
}

const Block = ({ title, end, children, className }: { title: string; end?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={cx('min-w-0 border-line p-5 pt-4', className)}>
    <h3 className="mb-2 flex items-baseline justify-between gap-3 t-label text-ink-3">{title}{end}</h3>
    {children}
  </section>
)

function Owes({ flat }: { flat: Flat }) {
  const q = useAccount(flat.id)
  if (q.fetchStatus === 'idle' && !q.data) return null
  const a = q.data
  // Two bills are often open at the end of a month. The caller wants to know which part is wanted when.
  const [first, ...later] = a ? toPayBy({ bills: a.bills, checkingPaise: 0, toPayPaise: a.outstandingPaise }) : []
  const last = a?.payments.find((p) => p.status === 'confirmed' && !p.reversed)
  return (
    <Block title="Dues" className="border-b">
      {!a ? <Skeleton className="h-12" /> : a.outstandingPaise ? (
        <p><span className="text-[1.75rem] t-figure t-num">{rupees(a.outstandingPaise)}</span><span className={cx('ml-2.5 t-label', first && first.daysLate > 0 ? 'text-stop-text' : 'text-ink-2')}>{first && duePart(first, later.length > 0)}</span></p>
      ) : <p className="flex items-center gap-2 font-[660]"><CheckCircle size={22} weight="duotone" className="text-go-text" aria-hidden />Nothing to pay</p>}
      {a && <p className="mt-1.5 t-small text-ink-2">{a.checkingPaise ? `${rupees(a.checkingPaise)} is being checked by accounts.` : last ? `Last paid ${rupees(last.amountPaise)} on ${fmtDate(last.paidOn)}.` : 'No payment recorded yet.'}</p>}
    </Block>
  )
}

/** Guests, crew and house help at this flat this minute, and whoever is expected today. */
function InsideNow({ flat }: { flat: Flat }) {
  const api = useApi()
  const me = useMe()
  const { time } = useWords()
  const where = useWhere()
  const q = useQuery(api.gate.log.queryOptions({ only: 'inside', search: flat.label }, { enabled: me.can('gate.log'), staleTime: 0 }))
  const guests = q.data?.items.filter((v) => v.unitId === flat.id) ?? []
  const help = flat.helpers.filter((h) => h.state === 'inside')
  const coming = flat.passes?.filter((p) => istDay(p.validFrom) <= istDay() && istDay(p.validTo) === istDay()).slice(0, 3) ?? []
  const line = (key: string, name: string, sub: string, live: boolean) => <li key={key} className="flex items-center gap-2.5 py-1"><Lamp tone={live ? 'go' : 'off'} live={live} /><span className="min-w-0 flex-1 truncate font-[600]">{name}</span><span className="shrink-0 t-small text-ink-2">{sub}</span></li>
  return (
    <Block title="Inside now">
      <ul>
        {guests.map((v) => line(v.id, visitorName(v), v.enteredAt ? `since ${time(v.enteredAt)}` : kindFace[v.kind].en, true))}
        {help.map((h) => line(h.id, h.name, `${helperWords[h.kind].en}, ${low(where(h).text)}`, true))}
        {!guests.length && !help.length && <li className="text-ink-2">{q.isPending && me.can('gate.log') ? 'Checking the gate' : 'No visitors or house help.'}</li>}
      </ul>
      {coming.length > 0 && (
        <>
          <h4 className="mb-1 mt-4 t-label text-ink-3">Expected today</h4>
          <ul>{coming.map((p) => line(p.id, p.name || p.company, `until ${fmtTime(p.validTo)}`, false))}</ul>
        </>
      )}
    </Block>
  )
}

function Open({ flat }: { flat: Flat }) {
  const api = useApi()
  const base = useBase()
  const permits = useQuery(api.security.permits.queryOptions({ only: 'open' })).data?.items.filter((p) => p.unitId === flat.id) ?? []
  const list = flat.tickets ?? []
  return (
    <section className="border-t border-line">
      <h3 className="px-5 pb-1 pt-4 t-label text-ink-3">Open complaints</h3>
      {list.length ? (
        <ul className="ruled pb-1.5">
          {list.map((x) => {
            const s = statusWords[x.status]
            const I = categoryIcon(x.category)
            return <Row key={x.id} to={`${base}/complaints/${x.id}`} chevron={false} className="!px-5" lead={<I size={24} weight="duotone" className="text-ink-2" aria-hidden />} title={x.title} sub={<span className="flex items-center gap-1.5"><Lamp tone={s.tone} live={s.live} />{s.en}{x.assignee && `, ${x.assignee.name}`}</span>} end={<TimeLeft ticket={x} />} />
          })}
        </ul>
      ) : <p className="px-5 pb-5 text-ink-2">Nothing is open.</p>}
      {permits.map((p) => <p key={p.id} className="flex items-center gap-2.5 border-t border-line px-5 py-3.5 t-label"><Lamp tone={permitState(p).tone} />{`${permitFace[p.kind].en}: ${permitState(p).en.toLowerCase()}`}<ButtonLink to={`${base}/permits?id=${p.id}`} tone="ghost" size="s" className="-my-2 ml-auto">See the permit</ButtonLink></p>)}
    </section>
  )
}
