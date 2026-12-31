import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { fmtMetres, type DayStatus, type RosterShift } from '@shared/duty'
import { hhmmOf, istDay, istMinutes } from '@shared/time'
import { plural } from '@shared/money'
import { useMe } from '@/app/me'
import { useOnce } from '@/features/security/once'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { arrowKeys, tabStop } from '@/lib/keys'
import { Button } from '@/ui/Button'
import { Field, Input, useFields } from '@/ui/Form'
import { Sheet } from '@/ui/Sheet'
import { Facts } from '@/ui/Surface'
import { AbsentStrike, LateNotch, markClass } from './Days'
import { MARKS, markFace, useDays } from './words'

/** One person's one day, as far as the caller knows it. The month grid knows less than the day list. */
export interface OneDay {
  userId: string
  name: string
  day: string
  shift: RosterShift
  status: DayStatus | null
  marked: boolean
  post?: string
  inAt?: Date | null
  outAt?: Date | null
  metres?: number | null
  note?: string
  markedBy?: string | null
}

const clockOf = (at?: Date | null) => (at ? hhmmOf(istMinutes(at)) : '')
export const mayMark = (me: ReturnType<typeof useMe>, userId: string): boolean => userId !== me.user.id || me.active.role === 'admin'

/** The whole entry for a day: times, a note, and the marks that are too rare for a button in the list. */
export function MarkSheet({ entry, onClose }: { entry: OneDay | null; onClose: () => void }) {
  const api = useApi()
  const { date } = useDays()
  // Held while the sheet slides away, so its words do not vanish first.
  const [kept, setKept] = useState(entry)
  if (entry && entry !== kept) setKept(entry)
  // The month only knows the mark. When they came, the note and who wrote it are in that day's own page of the book.
  const short = kept !== null && kept.inAt === undefined
  const q = useQuery(api.team.attendance.queryOptions({ day: kept?.day }, { enabled: short }))
  const full = short && q.data?.view === 'day' && q.data.day === kept.day ? q.data.people.find((p) => p.userId === kept.userId) : undefined
  return (
    <Sheet careful open={Boolean(entry)} onClose={onClose} title={kept?.name} sub={kept ? date(kept.day) : undefined}>
      {kept && (
        // Nothing can be typed before the rest has arrived, so nothing typed can be lost to it.
        <div inert={short && !full && q.isPending}>
          <MarkForm key={`${kept.userId}${kept.day}${full ? ' full' : ''}`} entry={full ?? kept} onDone={onClose} />
        </div>
      )}
    </Sheet>
  )
}

function MarkForm({ entry: e, onDone }: { entry: OneDay; onDone: () => void }) {
  const api = useApi()
  const me = useMe()
  const { t, pick, shiftLong, hours } = useDays()
  const [status, setStatus] = useState<DayStatus | null>(e.marked ? e.status : null)
  const f = useFields({ inAt: clockOf(e.inAt), outAt: clockOf(e.outAt), note: e.note ?? '' })
  const save = useOnce(api.team.markFor.mutationOptions(), {
    touch: ['team', 'tickets'], feel: 'yes', onDone,
    done: (r) => (r.jobsReturned ? t(`Saved. ${plural(r.jobsReturned, 'job')} went back to be assigned.`, `सेव हो गया। ${r.jobsReturned} काम वापस गए।`) : t('Saved', 'सेव हो गया')),
  })
  const away = status === 'leave' || status === 'absent' || status === 'week_off'
  const ahead = e.day > istDay()
  const known = e.inAt !== undefined
  const own = !mayMark(me, e.userId)
  const facts = <Facts items={[[t('Planned', 'तय'), `${shiftLong(e.shift)}${e.shift === 'OFF' ? '' : `, ${hours(e.shift)}`}`], [t('Post', 'जगह'), e.post], [t('Came in from', 'कितनी दूर से'), e.metres !== null && e.metres !== undefined ? t(`${fmtMetres(e.metres)} from the gate`, `गेट से ${fmtMetres(e.metres)}`) : null], [t('Written by', 'किसने लिखा'), e.markedBy], ...(own ? ([[t('Note', 'नोट'), e.note]] as [string, string | undefined][]) : [])]} />
  if (own) return <div className="space-y-4 pb-2">{facts}<p className="rounded-control bg-slab p-3.5 t-label text-ink-2">{t('Your own attendance is kept by the admin.', 'आपकी हाज़िरी एडमिन लिखते हैं।')}</p></div>
  // From the month nothing is known about times, so they are only sent when somebody types them.
  const time = (v: string) => (v ? v : known ? null : undefined)
  return (
    <form className="space-y-5 pb-2" onSubmit={(x) => { x.preventDefault(); if (status) void save.run({ userId: e.userId, day: e.day, status, note: f.v.note, ...(away ? {} : { inAt: time(f.v.inAt), outAt: time(f.v.outAt) }) }) }}>
      {facts}
      <div role="radiogroup" aria-label={t('Attendance', 'हाज़िरी')} onKeyDown={arrowKeys} className="grid grid-cols-3 gap-2">
        {MARKS.map((m, i) => {
          const on = status === m
          return (
            <button key={m} type="button" role="radio" aria-checked={on} tabIndex={tabStop(on, i, status !== null)} aria-label={pick(markFace[m])} disabled={ahead && m !== 'leave'} onClick={() => { haptic('tap'); setStatus(m) }} className={cx('flex min-h-14 flex-col items-center justify-center gap-1.5 rounded-control bg-card px-1 text-center t-label transition-transform duration-100 active:scale-[0.97] disabled:opacity-40', on ? 'font-[700] shadow-[inset_0_0_0_2.5px_var(--enamel-text)]' : 'shadow-[inset_0_0_0_1.5px_var(--slab-2)]')}>
              <span aria-hidden className={cx('relative h-3.5 w-7 overflow-hidden rounded-[0.3rem]', markClass(m, true))}>{m === 'late' && <LateNotch />}{m === 'absent' && <AbsentStrike />}</span>
              {pick(markFace[m])}
            </button>
          )
        })}
      </div>
      {away ? (
        e.inAt && <p className="rounded-control bg-bay-soft p-3.5 t-label text-bay-text" role="status">{t('The times they came and left will be removed.', 'आने और जाने का समय हट जाएगा।')}</p>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Came at', 'कब आए')} optional><Input type="time" {...f.bind('inAt')} /></Field>
          <Field label={t('Left at', 'कब गए')} optional><Input type="time" {...f.bind('outAt')} /></Field>
        </div>
      )}
      <Field label={t('Note', 'नोट')} optional><Input {...f.bind('note')} maxLength={160} autoComplete="off" placeholder={t('Phone was dead, called in the morning', 'फ़ोन बंद था, सुबह बताया था')} /></Field>
      <Button type="submit" size="l" full busy={save.busy} disabled={!status}>{status ? t(`Mark ${pick(markFace[status]).toLowerCase()}`, `${pick(markFace[status])} लिखें`) : t('Choose one', 'एक चुनें')}</Button>
    </form>
  )
}
