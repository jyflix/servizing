import { CaretRight } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useEffect, type ComponentType } from 'react'
import { fmtPhone } from '@shared/format'
import { count, plural, rupees } from '@shared/money'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useMedia, useWide } from '@/lib/hooks'
import { useGo, useParam } from '@/lib/nav'
import { Await, Skeleton } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { About } from './settings/About'
import { Bills, nth } from './settings/Bills'
import { Extras } from './settings/Extras'
import { Beside, type Saved } from './settings/frame'
import { Gate } from './settings/Gate'
import { Numbers } from './settings/Numbers'
import { Pay } from './settings/Pay'
import { Place } from './settings/Place'
import { Promises } from './settings/Promises'

const dial = (s: string) => (s.length === 10 ? fmtPhone(s) : s)

interface GroupInfo {
  id: string
  title: string
  /** What it is set to now, so that most questions are answered without opening it. */
  now: (s: Saved) => string
  Body: ComponentType<{ saved: Saved }>
}
const groups: GroupInfo[] = [
  { id: 'numbers', title: 'Phone numbers', now: ({ settings: s }) => (s.helpdesk.phone ? `Helpdesk ${dial(s.helpdesk.phone)}, ${s.helpdesk.hours}` : 'The helpdesk has no number yet'), Body: Numbers },
  { id: 'gate', title: 'The gate', now: ({ settings: s }) => `Rings for ${s.gate.ringSeconds} seconds, ${plural(s.gate.gates.length, 'gate')}`, Body: Gate },
  { id: 'promises', title: 'Promises on complaints', now: ({ settings: s }) => { const n = Object.keys(s.helpdesk.sla).length; return `${n ? `${plural(n, 'kind')} with ${n === 1 ? 'its' : 'their'} own times` : 'The usual times'}, reopened for ${plural(s.helpdesk.reopenDays, 'day')}` }, Body: Promises },
  { id: 'bills', title: 'Bills', now: ({ settings: { billing: b } }) => `${rupees(b.fixedPaisePerSqft, { always2: true })} a sq ft, out on the ${nth(b.issueDay)}, ${plural(b.dueDays, 'day')} to pay`, Body: Bills },
  { id: 'pay', title: 'How residents pay', now: ({ settings: { billing: b } }) => b.upiId || 'No UPI ID yet', Body: Pay },
  { id: 'extras', title: 'Extras and records', now: ({ settings: s }) => `Morning check-in ${s.features.wellbeing ? 'on' : 'off'}, visitor photos for ${plural(s.retention.visitorPhotoDays, 'day')}`, Body: Extras },
  { id: 'place', title: 'Where duty starts', now: ({ settings: { site } }) => (site.radiusMetres ? `Within ${count(site.radiusMetres)} metres of the society` : 'Not checked'), Body: Place },
  { id: 'society', title: 'The society', now: ({ society: s }) => `${s.name}, ${s.city}`, Body: About },
]

/** How the society is run. Each group is one page of its own, saved on its own. */
export function Settings() {
  const api = useApi()
  const base = useBase()
  // With large letters the menu and the list leave the form on a small desk less room than a phone does.
  const { largeText } = useMe().user
  const roomy = useMedia('(min-width: 1040px)')
  const wide = useWide() && (roomy || !largeText)
  const q = useQuery(api.society.settings.queryOptions())
  const go = useGo()
  const [asked, swap] = useParam('group')
  // On a phone a group is a page to come back from. Beside the list it only changes the right half.
  const open = (id: string) => (wide ? swap(id) : go(`${base}/settings?group=${id}`))
  const group = groups.find((g) => g.id === asked) ?? (wide ? groups[0]! : null)
  // The one that stands open unasked is named in the address as well. Then it stays when a tablet is turned, or a window made narrower,
  // while somebody fills it in.
  const unasked = group !== null && group.id !== asked
  useEffect(() => {
    if (unasked) swap(group.id)
  }, [unasked]) // eslint-disable-line react/exhaustive-deps
  const list = (saved: Saved) => (
    <nav aria-label="Settings" className={cx(wide && 'sticky top-[calc(4.5rem+var(--strip,0px))]')}>
      <ul className="card ruled overflow-clip">
        {groups.map((g) => {
          const on = wide && g.id === group?.id
          return (
            <li key={g.id}>
              <button type="button" aria-current={on ? 'true' : undefined} onClick={() => open(g.id)} className={cx('flex w-full items-center gap-3 px-4 py-3 text-left transition-colors duration-100', on ? 'bg-enamel-soft' : 'hover:bg-slab/50 active:bg-slab')}>
                <span className="min-w-0 flex-1">
                  <span className={cx('block font-[620] leading-snug', on && 'text-enamel-text')}>{g.title}</span>
                  <span className="mt-0.5 block truncate t-small text-ink-2">{g.now(saved)}</span>
                </span>
                <CaretRight size={16} weight="bold" className={cx('-mr-1 shrink-0', on ? 'text-enamel-text' : 'text-ink-3')} aria-hidden />
              </button>
            </li>
          )
        })}
      </ul>
    </nav>
  )
  // On a phone the group has the page to itself. The form stands in the same place of this tree in both, so that nothing of what has been
  // typed goes with the list beside it.
  const alone = !wide && group !== null
  return (
    <Page wide={76} title={alone ? group.title : 'Settings'} back={alone ? `${base}/settings` : undefined} actions={alone ? undefined : <TopActions />}>
      <Await query={q} skeleton={wide ? <div className={cx('grid gap-6', BESIDE)}><Skeleton className="h-[30rem] !rounded-card" /><div className="card p-7"><FormSkeleton /></div></div> : alone ? <FormSkeleton /> : <Skeleton className="h-[30rem] !rounded-card" />}>
        {(saved) => (
          <div className={wide ? cx('grid items-start gap-6', BESIDE) : 'max-w-2xl'}>
            {!alone && list(saved)}
            {group && <div className={cx(wide && 'card p-7')}><Beside value={wide}><group.Body key={group.id} saved={saved} /></Beside></div>}
          </div>
        )}
      </Await>
    </Page>
  )
}

/** The list and the group that is open. On a narrow desk the list gives way first: its lines can be shortened, and what is typed cannot. */
const BESIDE = 'grid-cols-[clamp(13rem,34%,19rem)_minmax(0,1fr)]'

const FormSkeleton = () => (
  <div className="@container space-y-6">
    <Skeleton className="h-7 w-48" />
    <Skeleton className="h-4 w-4/5" />
    <div className="grid gap-4 @min-[28rem]:grid-cols-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[4.75rem]" />)}</div>
    <Skeleton className="h-40" />
  </div>
)
