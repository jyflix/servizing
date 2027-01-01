import { Check, Key, RocketLaunch } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { fmtPhone } from '@shared/format'
import { count, plural, rupees } from '@shared/money'
import { isStaff } from '@shared/roles'
import { defaultSettings } from '@shared/settings'
import { fmtDate } from '@shared/time'
import { useBase } from '@/app/base'
import { useCodes, useMe, useSociety } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useAct, useApi, type Out } from '@/lib/api'
import { useWide } from '@/lib/hooks'
import { Button } from '@/ui/Button'
import { SkeletonRows, Trouble } from '@/ui/Feedback'
import { Confirm } from '@/ui/Sheet'
import { Row, Rows, Section, Tile } from '@/ui/Surface'
import { Building } from './Building'

interface Step {
  id: string
  title: string
  done: boolean
  /** Where it stands, or what is missing and why it matters. */
  say: string
  to: string
}

const landline = (s: string) => (s.length === 10 ? fmtPhone(s) : s)
const list = (names: string[]) => names.join(', ').replace(/, ([^,]*)$/, ' and $1')

/** What has to be in place before families move in, worked out from what is there. Nobody ticks these by hand. */
function stepsOf(d: { base: string; settings: Out['society']['settings']['settings']; staff: Out['team']['staff']['items']; machines: number; licences: Out['assets']['licences']['items']; flats: number; lived: number; codes: boolean }): Step[] {
  const { base, settings: s, staff, machines, licences, flats, lived, codes } = d
  const fresh = defaultSettings().billing
  const b = s.billing
  const rate = `${rupees(b.fixedPaisePerSqft, { always2: true })} a sq ft and a management fee of ${b.servicePct}%`
  const checked = (['fixedPaisePerSqft', 'servicePct', 'capitalPaisePerSqft', 'commonPowerPaise', 'waterPaise'] as const).some((k) => b[k] !== fresh[k])
  const team = staff.filter((p) => p.status === 'active' && isStaff(p.role) && p.role !== 'admin')
  const has = (...roles: string[]) => team.some((p) => roles.includes(p.role))
  const missing = [!has('guard') && 'guards', !has('technician', 'supervisor') && 'a repairs crew', !has('helpdesk') && 'a helpdesk'].filter((x): x is string => Boolean(x))
  const numbers = [!s.helpdesk.phone && 'the helpdesk', !s.gate.phone && 'the main gate'].filter((x): x is string => Boolean(x))
  const [first] = licences
  return [
    { id: 'team', title: 'The team', done: !missing.length, say: missing.length ? `${team.length ? 'Still missing' : 'Nobody is here yet. Start with'}: ${list(missing)}` : `${plural(team.length, 'person', 'people')}, from the gate to the helpdesk`, to: `${base}/team` },
    { id: 'numbers', title: 'Phone numbers', done: !numbers.length, say: numbers.length ? `${list(numbers).replace(/^t/, 'T')} ${numbers.length === 1 ? 'has' : 'have'} no number yet. Every resident sees them` : `Helpdesk ${landline(s.helpdesk.phone)}, gate ${landline(s.gate.phone)}`, to: `${base}/settings?group=numbers` },
    { id: 'pay', title: 'How residents pay', done: Boolean(b.upiId), say: b.upiId || 'There is no UPI ID yet, so nobody can pay in the app', to: `${base}/settings?group=pay` },
    { id: 'rates', title: 'What each flat pays', done: checked, say: checked ? `${rate.charAt(0).toUpperCase()}${rate.slice(1)}` : `Still the starting rates: ${rate}. Check them before the first bill`, to: `${base}/settings?group=bills` },
    { id: 'families', title: 'Families', done: lived > 0, say: lived ? `${count(lived)} of ${plural(flats, 'flat')} have a family` : `None of the ${plural(flats, 'flat')} has a family yet. Paste them from a spreadsheet, ${codes ? 'or let them ask to join once it is open' : 'then send each person a joining link'}`, to: `${base}/people/import` },
    { id: 'machines', title: 'Equipment', done: machines > 0, say: machines ? `${plural(machines, 'machine')} on the register` : 'No lift, pump or generator is on the register, so no checks are planned', to: `${base}/equipment` },
    { id: 'licences', title: 'Licences', done: licences.length > 0, say: first ? `${count(licences.length)} on record. The first ends on ${fmtDate(first.expiresOn)}` : 'No fire or lift licence is on record, so nobody is warned before one ends', to: `${base}/licences` },
    { id: 'place', title: 'Where the society is', done: s.site.radiusMetres > 0, say: s.site.radiusMetres ? `Staff start their duty within ${count(s.site.radiusMetres)} metres of it` : 'Not marked yet. Until it is, staff can start their duty from anywhere', to: `${base}/settings?group=place` },
  ]
}

/** The first page of a society that has not opened yet: what is left to do, instead of figures that would all be zero. */
export function SetUp() {
  const api = useApi()
  const base = useBase()
  const society = useSociety()
  const codes = useCodes()
  const wide = useWide()
  const facade = useQuery(api.society.facade.queryOptions({ lens: 'occupancy' }))
  const settings = useQuery(api.society.settings.queryOptions())
  const staff = useQuery(api.team.staff.queryOptions())
  const machines = useQuery(api.assets.list.queryOptions({}))
  const licences = useQuery(api.assets.licences.queryOptions())
  const moving = useQuery(api.org.handovers.queryOptions({}))
  const ready = facade.data && settings.data && staff.data && machines.data && licences.data
  const flats = facade.data?.towers.reduce((n, t) => n + t.flats.length, 0) ?? 0
  const steps = ready && stepsOf({ base, codes, settings: settings.data.settings, staff: staff.data.items, machines: machines.data.counts.running + machines.data.counts.attention + machines.data.counts.down, licences: licences.data.items, flats, lived: facade.data.legend.filter((l) => l.level > 0).reduce((n, l) => n + l.flats, 0) })
  const left = steps?.filter((s) => !s.done) ?? []
  const done = steps?.filter((s) => s.done) ?? []
  const title = !steps ? `${society.name} is not open yet` : left.length ? `${plural(left.length, 'thing')} left before ${society.name} can open` : `${society.name} is ready to open`
  const failed = [settings, staff, machines, licences].find((q) => q.isError)
  const building = <Building lens="occupancy" small={`${society.name}, ${society.city}`} title={title} actions={<TopActions />} />

  const moves = (moving.data?.counts.open ?? 0) > 0 && (
    <Rows>
      <Row lead={<Tile icon={Key} tone="enamel" />} title={`${plural(moving.data!.counts.open, 'flat')} on the way to ${moving.data!.counts.open === 1 ? 'its owner' : 'their owners'}`} sub={moving.data!.counts.soon ? `${count(moving.data!.counts.soon)} in the next 15 days` : 'None in the next 15 days'} to={`${base}/handovers`} />
    </Rows>
  )
  const finished = done.length > 0 && (
    <Section title="Done" count={done.length}>
      <Rows>{done.map((s) => <Row key={s.id} lead={<span className="grid size-6 place-items-center rounded-full bg-go text-white"><Check size={14} weight="bold" aria-label="Done" /></span>} title={s.title} sub={s.say} to={s.to} />)}</Rows>
    </Section>
  )
  const todo = steps ? (
    <div className="space-y-7">
      {left.length > 0 && (
        <Section title="Still to do" count={left.length}>
          <Rows>{left.map((s) => <Row key={s.id} lead={<span className="size-6 rounded-full shadow-[inset_0_0_0_2px_var(--slab-2)]" aria-hidden />} title={s.title} sub={s.say} to={s.to} />)}</Rows>
        </Section>
      )}
      <Opening left={left} />
      {!wide && moves}
      {/* With nothing left to do this side would be one button and a hole. */}
      {(!wide || !left.length) && finished}
    </div>
  ) : failed ? (
    <div className="card"><Trouble error={failed.error} retry={() => void failed.refetch()} /></div>
  ) : (
    <SkeletonRows rows={7} />
  )
  return wide ? (
    <div className="mx-auto grid w-full max-w-[92rem] grid-cols-[minmax(0,1.3fr)_minmax(24rem,1fr)] items-start gap-6 px-6 pb-8 pt-5">
      <div className="space-y-7">
        {building}
        {moves}
        {left.length > 0 && finished}
      </div>
      {todo}
    </div>
  ) : (
    <div className="mx-auto w-full max-w-2xl pb-8">
      {building}
      <div className="mt-6 px-4">{todo}</div>
    </div>
  )
}

/** Only head office can open a society. An admin is told so, instead of looking for a button. */
function Opening({ left }: { left: Step[] }) {
  const api = useApi()
  const me = useMe()
  const society = useSociety()
  const [ask, setAsk] = useState(false)
  const open = useAct(api.org.goLive.mutationOptions(), { touch: ['me', 'society', 'org'], feel: 'yes', done: `${society.name} is open`, onDone: () => setAsk(false) })
  if (!me.can('org.manage')) return <p className="px-1 t-label text-ink-2">Head office opens the society when it is ready, and sees this same list.</p>
  return (
    <>
      <Button size="l" full tone={left.length ? 'line' : 'go'} icon={RocketLaunch} onClick={() => setAsk(true)}>Open {society.name}</Button>
      <Confirm open={ask} onClose={() => setAsk(false)} tone="go" title={`Open ${society.name} to its residents?`} body="From now on residents can find it in the app and ask to join their flat, and the gate can ring them. This cannot be taken back." yes="Open it" busy={open.busy} onYes={() => void open.run({ societyId: society.id })}>
        {left.length > 0 && <p className="mt-4 rounded-control bg-bay-soft p-3.5 text-bay-text t-label">Not done yet: {list(left.map((s) => s.title.toLowerCase()))}. You can still do {left.length === 1 ? 'it' : 'them'} afterwards.</p>}
      </Confirm>
    </>
  )
}
