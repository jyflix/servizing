import { LockSimple } from '@phosphor-icons/react'
import { useSearchParams } from 'react-router'
import { istDay } from '@shared/time'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { DayPick } from '@/features/security/DayPick'
import { useParam } from '@/lib/nav'
import { ButtonLink } from '@/ui/Button'
import { Empty } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { Segmented } from '@/ui/Segmented'
import { AttendanceDay } from './AttendanceDay'
import { AttendanceMonth } from './AttendanceMonth'
import { useDays } from './words'

/** The attendance book. Today is a list to work through; the month is the sheet that goes to whoever pays. */
export function Attendance() {
  const me = useMe()
  const { t } = useDays()
  const [view, setView] = useParam('view')
  const [day, setDay] = useParam('day')
  const [month, setMonth] = useParam('month')
  const [, setParams] = useSearchParams()
  const today = istDay()
  const byMonth = view === 'month'
  const at = day && /^\d{4}-\d{2}-\d{2}$/.test(day) && day <= today ? day : today
  if (!me.can('attendance.manage')) return <KeptBySociety title={t('Attendance', 'हाज़िरी')} />
  return (
    <Page title={t('Attendance', 'हाज़िरी')} wide className={byMonth ? undefined : '!max-w-6xl !mx-0'} actions={<TopActions />}>
      <div className="flex flex-wrap items-center gap-2.5">
        <Segmented className="min-w-[11.5rem] max-w-sm flex-1" label={t('Show', 'दिखाएं')} value={byMonth ? 'month' : 'day'} onChange={(v) => setView(v === 'month' ? v : null)} options={[{ value: 'day', label: t('One day', 'एक दिन') }, { value: 'month', label: t('Whole month', 'पूरा महीना') }]} />
        {!byMonth && <DayPick value={at === today ? null : at} onChange={setDay} />}
      </div>
      {byMonth ? (
        <AttendanceMonth month={month && /^\d{4}-\d{2}$/.test(month) ? month : today.slice(0, 7)} onMonth={(m) => setMonth(m === today.slice(0, 7) ? null : m)} onDay={(d) => setParams({ day: d }, { replace: true })} />
      ) : (
        <AttendanceDay day={at} onDay={(d) => setDay(d === today ? null : d)} />
      )}
    </Page>
  )
}

/** Head office can open every society, but the daily book of its people stays with those who see them every day. */
export function KeptBySociety({ title }: { title: string }) {
  const base = useBase()
  const { t } = useDays()
  return (
    <Page title={title} wide>
      <Empty icon={LockSimple} title={t('Kept by the society', 'यह सोसाइटी के पास रहता है')} action={<ButtonLink tone="slab" to={`${base}/team`}>{t('See the team', 'टीम देखें')}</ButtonLink>}>
        {t('Only the supervisor and the admin here can see and change this. Each person’s own page shows their week and month.', 'इसे सिर्फ़ यहां के सुपरवाइज़र और एडमिन देख और बदल सकते हैं।')}
      </Empty>
    </Page>
  )
}
