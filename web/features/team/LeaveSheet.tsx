import { useQuery } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { plural } from '@shared/money'
import { addDays, istDay } from '@shared/time'
import { OPEN_STATUSES } from '@shared/tickets'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { TicketRow } from '@/features/tickets/face'
import { useDraft } from '@/features/security/draft'
import { useOnce } from '@/features/security/once'
import { useApi } from '@/lib/api'
import { Avatar } from '@/ui/Avatar'
import { Button } from '@/ui/Button'
import { Await, SkeletonRows } from '@/ui/Feedback'
import { Chips, Field, Textarea } from '@/ui/Form'
import { Status } from '@/ui/Lamp'
import { Sheet } from '@/ui/Sheet'
import { Facts, Rows, Section } from '@/ui/Surface'
import { leaveFace, reasonIn } from './AskLeave'
import type { LeaveItem } from './AwayChart'
import { SheetFoot } from './SheetFoot'
import { first, jobTitle, useBoss, useDays } from './words'

/** One request, with what is needed to answer it and nothing else to look up. */
export function LeaveSheet({ leave, all, onClose }: { leave: LeaveItem | null; all: LeaveItem[]; onClose: () => void }) {
  const { t } = useDays()
  // Held while the sheet slides away, so its words do not vanish first.
  const [kept, setKept] = useState(leave)
  if (leave && leave !== kept) setKept(leave)
  return (
    <Sheet open={Boolean(leave)} onClose={onClose} kind="side" title={kept?.status === 'pending' ? t('Leave asked for', 'छुट्टी की अर्ज़ी') : t('Leave', 'छुट्टी')}>
      {kept && <LeaveBody key={kept.id} leave={kept} all={all} onDone={onClose} />}
    </Sheet>
  )
}

const noes: [string, string][] = [
  ['Others are already away on those days.', 'उन दिनों दूसरे लोग पहले से छुट्टी पर हैं।'],
  ['We are short of people that week.', 'उस हफ़्ते लोग कम हैं।'],
  ['Please choose other days and ask again.', 'कृपया दूसरे दिन चुनकर फिर से पूछें।'],
]

function LeaveBody({ leave: l, all, onDone }: { leave: LeaveItem; all: LeaveItem[]; onDone: () => void }) {
  const api = useApi()
  const me = useMe()
  const boss = useBoss('leave')
  const { t, span, lang, ago, date } = useDays()
  const [note, setNote, sent] = useDraft(`leave ${l.id}`, '')
  const [asked, setAsked] = useState(false)
  const word = useRef<HTMLDivElement>(null)
  const name = first(l.name)
  const decide = useOnce(api.team.decideLeave.mutationOptions(), {
    touch: ['team', 'tickets'], feel: 'yes', onDone: () => { sent(); onDone() },
    done: (r) =>
      r.status === 'approved'
        ? t(`Approved. ${name} has been told.${r.jobsReturned ? ` ${plural(r.jobsReturned, 'job')} went back to be assigned.` : ''}`, `मंज़ूर। ${name} को बता दिया।${r.jobsReturned ? ` ${r.jobsReturned} काम वापस गए।` : ''}`)
        : t(`${name} has been told why not`, `${name} को कारण बता दिया`),
  })
  const today = istDay()
  const open = l.status === 'pending'
  const since = addDays(today, -90)
  const taken = all.filter((x) => x.userId === l.userId && x.status === 'approved' && x.fromDay >= since && x.fromDay <= today).reduce((n, x) => n + x.days, 0)
  const now = l.fromDay <= today && today <= l.toDay
  const answer = (approve: boolean) => {
    if (!approve && !note.trim()) {
      setAsked(true)
      word.current?.querySelector('textarea')?.focus()
      return void setTimeout(() => word.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 60)
    }
    void decide.run({ leaveId: l.id, approve, note })
  }
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3.5">
        <Avatar name={l.name} photoId={l.photoId} size={52} />
        <div className="min-w-0">
          <p className="t-heading">{l.name}</p>
          <p className="t-label text-ink-2">{l.role && jobTitle({ title: l.title, role: l.role }, lang)}</p>
        </div>
        {!open && <Status tone={leaveFace[l.status].tone} className="ml-auto">{t(leaveFace[l.status].en, leaveFace[l.status].hi)}</Status>}
      </div>
      <div>
        <p className="text-[1.375rem] font-[760] leading-tight [font-stretch:106%]">{span(l.fromDay, l.toDay)}</p>
        <p className="mt-1.5 text-ink-2 [overflow-wrap:anywhere]">{reasonIn(l.reason, lang)}</p>
      </div>
      <Facts
        items={[
          [t('How long', 'कितने दिन'), lang === 'hi' ? `${l.days} दिन` : plural(l.days, 'day')],
          [t('Asked', 'कब पूछा'), ago(l.createdAt)],
          [t('Leave in the last three months', 'पिछले तीन महीनों में छुट्टी'), taken ? (lang === 'hi' ? `${taken} दिन` : plural(taken, 'day')) : t('None', 'कोई नहीं')],
          ...(open ? ([[t('Also away then', 'तब और कौन छुट्टी पर'), l.alsoAway.length ? l.alsoAway.join(', ') : t('Nobody in the same work', 'इस काम में कोई नहीं')]] as [string, string][]) : []),
          ...(!open ? ([[t('Answered by', 'जवाब दिया'), l.decidedBy && `${l.decidedBy}${l.decidedAt ? `, ${date(istDay(l.decidedAt))}` : ''}`]] as [string, string | null][]) : []),
        ]}
      />
      {!open && l.decisionNote && <p className="rounded-control bg-slab p-3.5 text-ink-2">{l.decisionNote}</p>}
      {open && l.openJobs > 0 && <Held leave={l} now={now} />}
      {open &&
        (l.canDecide ? (
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); answer(true) }}>
            <div ref={word} className="space-y-3">
              <Field label={t(`A word for ${name}`, `${name} के लिए दो शब्द`)} optional={!asked} error={asked && !note.trim() ? t('Say why, so they can plan around it.', 'कारण लिखें, ताकि वे योजना बना सकें।') : null}>
                <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={160} rows={2} className="!min-h-20" />
              </Field>
              {asked && <Chips label={t('Reason', 'कारण')} value={note} onChange={setNote} options={noes.map(([en, hi]) => ({ value: t(en, hi), label: t(en, hi) }))} className="[&>button]:h-auto [&>button]:whitespace-normal [&>button]:py-2 [&>button]:text-left" />}
            </div>
            <SheetFoot className="grid grid-cols-2 gap-3">
              <Button size="l" tone={asked ? 'stop' : 'slab'} disabled={decide.busy} onClick={() => answer(false)}>{t('Not this time', 'इस बार नहीं')}</Button>
              <Button size="l" tone="go" busy={decide.busy} type="submit">{t('Approve', 'मंज़ूर करें')}</Button>
            </SheetFoot>
          </form>
        ) : (
          <p className="rounded-control bg-slab p-3.5 text-ink-2">{l.userId === me.user.id ? t(`This one is yours. ${boss} will answer it.`, `यह आपकी अर्ज़ी है। जवाब ${boss} देंगे।`) : l.role === 'admin' ? t('Another admin or head office answers this one.', 'इसका जवाब दूसरे एडमिन या मुख्यालय देंगे।') : t('The admin answers this one.', 'इसका जवाब एडमिन देंगे।')}</p>
        ))}
    </div>
  )
}

/** The jobs that would need somebody else. */
function Held({ leave: l, now }: { leave: LeaveItem; now: boolean }) {
  const api = useApi()
  const base = useBase()
  const { t } = useDays()
  const q = useQuery(api.tickets.list.queryOptions({ assigneeId: l.userId, status: [...OPEN_STATUSES] }))
  return (
    <Section title={t('Jobs in hand', 'हाथ में काम')} count={l.openJobs}>
      <Await query={q} skeleton={<SkeletonRows rows={2} />}>{(d) => <Rows>{d.items.slice(0, 5).map((x) => <TicketRow key={x.id} ticket={x} to={`${base}/complaints/${x.id}`} where />)}</Rows>}</Await>
      <p className="mt-2.5 px-1 t-small text-ink-2">{now ? t('If you approve, these go back to be assigned at once.', 'मंज़ूर करने पर ये तुरंत किसी और को देने होंगे।') : t('Whatever is still open on the first day of leave goes back to be assigned.', 'छुट्टी के पहले दिन जो बाकी होगा वह किसी और को देना होगा।')}</p>
    </Section>
  )
}
