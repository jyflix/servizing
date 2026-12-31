import { ClipboardText } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { plural } from '@shared/money'
import { can } from '@shared/roles'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { useNow, useWide } from '@/lib/hooks'
import { useParam } from '@/lib/nav'
import { spring } from '@/motion/tokens'
import { Button, ButtonLink } from '@/ui/Button'
import { Empty } from '@/ui/Feedback'
import { Rows, Section } from '@/ui/Surface'
import { PersonRow } from './PersonRow'
import { notJoined, shiftOver, ShiftRibbon, type Staff } from './ShiftRibbon'
import { endsAt, GROUPS, groupFace, groupOf, jobTitle, SHIFT_ORDER, STATE_ORDER, startsAt, stateFace, useDays, type Group } from './words'

/** Somebody with two roles is still one person who is or is not here. */
export const oncePerPerson = (list: Staff[]): Staff[] => list.filter((p, i) => list.findIndex((q) => q.userId === p.userId) === i)

/** Who is here, who should be and is not, and who comes next. Everyone sits with the people they work with. */
export function StaffNow({ staff }: { staff: Staff[] }) {
  const { t, pick, shiftLong } = useDays()
  const base = useBase()
  const me = useMe()
  const wide = useWide()
  const now = useNow(60_000)
  const [asked, setShift] = useParam('shift')
  const shift = SHIFT_ORDER.find((s) => s === asked) ?? null
  const people = oncePerPerson(staff.filter((p) => p.status === 'active' && p.today))
  const shown = shift ? people.filter((p) => p.today!.shift === shift) : people
  const late = (p: Staff) => Number(shiftOver(p.today!, now))
  const missing = shown.filter((p) => p.today!.state === 'missing' && !notJoined(p)).sort((a, b) => late(a) - late(b))
  // On a bad morning in a big team one long list would hide everybody who is here.
  const half = Math.ceil(missing.length / 2)
  const halves = wide && missing.length > 4 ? [missing.slice(0, half), missing.slice(half)] : [missing]
  const rank = (p: Staff) => (notJoined(p) ? STATE_ORDER.length : STATE_ORDER.indexOf(p.today!.state))
  const groups = GROUPS.map((g) => [g, shown.filter((p) => groupOf(p) === g && !missing.includes(p)).sort((a, b) => rank(a) - rank(b))] as const).filter(([, list]) => list.length)
  return (
    <div className="space-y-6">
      <ShiftRibbon people={people} now={now} picked={shift} onPick={setShift} />
      {shift && (
        <p className="flex flex-wrap items-center justify-between gap-2 px-1 font-[600]">
          {t(`Only ${shiftLong(shift).toLowerCase()}`, `सिर्फ़ ${shiftLong(shift)}`)}
          <Button size="s" tone="slab" onClick={() => setShift(null)}>{t('Show everyone', 'सभी दिखाएं')}</Button>
        </p>
      )}
      <AnimatePresence initial={false}>
        {missing.length > 0 && (
          <motion.div key="missing" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={spring.calm}>
            <Section
              title={missing.every(late) ? t('Did not come', 'नहीं आए') : t('Not here yet', 'अभी नहीं आए')}
              count={missing.length}
              action={me.can('attendance.manage') ? <ButtonLink to={`${base}/attendance`} size="s" tone="line" icon={ClipboardText}>{t('Mark attendance', 'हाज़िरी लगाएं')}</ButtonLink> : undefined}
            >
              <div className="grid items-start gap-6 min-[900px]:auto-cols-fr min-[900px]:grid-flow-col">
                {halves.map((list, i) => <Rows key={i}>{list.map((p) => <NowRow key={p.id} person={p} attention over={late(p) > 0} />)}</Rows>)}
              </div>
            </Section>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="gap-6 min-[900px]:columns-2 min-[1500px]:columns-3">
        {groups.map(([g, list]) => <GroupCard key={g} group={g} list={list} />)}
      </div>
      {!shown.length && <Empty compact title={t('Nobody works this shift today', 'आज इस शिफ्ट में कोई नहीं')}>{shift ? pick({ en: 'Plan it in the roster.', hi: 'रोस्टर में तय करें।' }) : ''}</Empty>}
    </div>
  )
}

function GroupCard({ group, list }: { group: Group; list: Staff[] }) {
  const { t, pick } = useDays()
  const here = list.filter((p) => p.today!.state === 'on_duty').length
  return (
    <Section
      className="mb-6 break-inside-avoid"
      title={pick(groupFace[group])}
      action={<span className="t-label text-ink-2 t-num">{here ? t(`${here} here now`, `अभी ${here} यहां`) : t('Nobody here now', 'अभी कोई नहीं')}</span>}
    >
      <Rows>{list.map((p) => <NowRow key={p.id} person={p} />)}</Rows>
    </Section>
  )
}

function NowRow({ person: p, attention, over }: { person: Staff; attention?: boolean; over?: boolean }) {
  const { t, time, pick, lang } = useDays()
  const d = p.today!
  const s = stateFace[d.state]
  const here = d.state === 'on_duty'
  const shift = d.shift === 'OFF' ? p.shift : d.shift
  const job = jobTitle(p, lang)
  // `Guard, main gate` already says where. Then the time is worth more than the gate a second time.
  const elsewhere = d.post && !job.toLowerCase().includes(d.post.toLowerCase())
  const say = notJoined(p) ? t('Not joined yet', 'अभी जुड़े नहीं') : {
    on_duty: elsewhere ? d.post : d.inAt ? t(`Since ${time(d.inAt)}`, `${time(d.inAt)} से`) : t('Here', 'यहां'),
    missing: over ? t(`Shift ended at ${endsAt(shift)}`, `शिफ्ट ${endsAt(shift)} पर खत्म हुई`) : t(`Shift began at ${startsAt(shift)}`, `शिफ्ट ${startsAt(shift)} से थी`),
    expected: t(`From ${startsAt(shift)}`, `${startsAt(shift)} से`),
    finished: d.outAt ? t(`Left at ${time(d.outAt)}`, `${time(d.outAt)} पर गए`) : pick(s),
    leave: pick(s),
    absent: pick(s),
    week_off: pick(s),
  }[d.state]
  return (
    <PersonRow
      id={p.id}
      name={p.name}
      photoId={p.photoId}
      phone={p.phone}
      attention={attention}
      lamp={here ? 'go' : attention ? 'bay' : 'off'}
      faded={!here && !attention}
      title={<>{job}<span className="text-ink-3">{' · '}</span>{say}</>}
      end={can(p.role, 'ticket.work') && p.openJobs > 0 ? <span className="t-small text-ink-2 t-num">{lang === 'hi' ? `${p.openJobs} काम` : plural(p.openJobs, 'job')}</span> : undefined}
    />
  )
}
