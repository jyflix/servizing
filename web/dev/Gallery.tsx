import { Bell, CalendarCheck, Drop, Lightning, Package, Wrench } from '@phosphor-icons/react'
import { useState } from 'react'
import { rupees } from '@shared/money'
import { atTime, istDay } from '@shared/time'
import { GateScene, type GateState } from '@/art/GateScene'
import { HomeScene } from '@/art/HomeScene'
import { Mark, Wordmark } from '@/art/Logo'
import { Plan, type AmenityKind } from '@/art/Plans'
import { Skyline, SocietyPortrait } from '@/art/Skyline'
import { Avatar } from '@/ui/Avatar'
import { Button, IconButton } from '@/ui/Button'
import { Bars, ChartCard, Columns, Lines, Meter, Split, Stat } from '@/ui/charts'
import { Chips, Choice, Field, Input, PhoneInput, Stepper, Switch } from '@/ui/Form'
import { CodeWindows, Keypad } from '@/ui/Keypad'
import { Status, Tag } from '@/ui/Lamp'
import { Slide, Stamp, Tick, Ticker } from '@/ui/Moments'
import { Plate } from '@/ui/Plate'
import { Segmented } from '@/ui/Segmented'
import { Card, Row, Rows, Section, Tile } from '@/ui/Surface'
import { Countdown, Ring } from '@/ui/Time'

const at = (t: string) => atTime(istDay(), t).getTime()
const home = { label: 'B-904', floor: 9, place: 4, floors: 12, perFloor: 4, tower: 'B' }
const societies = [
  { id: '1', name: 'Gulmohar Greens', city: 'Jaipur', tree: 'gulmohar' as const, towers: [12, 12, 10, 8].map((f, i) => ({ name: 'ABCD'[i]!, floors: f, perFloor: 4 })), lit: 0.91, figure: '91%', tone: 'go' as const },
  { id: '2', name: 'Amaltas Park', city: 'Bhiwadi', tree: 'amaltas' as const, towers: [8, 9, 10, 9, 8].map((f, i) => ({ name: String(i), floors: f, perFloor: 4 })), lit: 0.84, figure: '84%', tone: 'go' as const },
  { id: '3', name: 'Jacaranda Heights', city: 'Gurugram', tree: 'jacaranda' as const, towers: [22, 20, 21].map((f, i) => ({ name: String(i), floors: f, perFloor: 4 })), lit: 0.76, figure: '76%', tone: 'bay' as const },
  { id: '4', name: 'Neem Grove', city: 'Bhiwadi', tree: 'neem' as const, towers: [6, 6, 6, 6].map((f, i) => ({ name: String(i), floors: f, perFloor: 6 })), lit: 0.97, figure: '97%', tone: 'go' as const },
  { id: '5', name: 'Palash Enclave', city: 'Jodhpur', tree: 'palash' as const, towers: [4, 4, 4, 4, 4, 4].map((f, i) => ({ name: String(i), floors: f, perFloor: 4 })), lit: 0.38, figure: '38%', tone: 'stop' as const },
  { id: '6', name: 'Kachnar Court', city: 'Jamshedpur', tree: 'kachnar' as const, towers: [9, 9, 9].map((f, i) => ({ name: String(i), floors: f, perFloor: 4 })), lit: 0.88, figure: '88%', tone: 'go' as const },
  { id: '7', name: 'Champa Vihar', city: 'Chennai', tree: 'champa' as const, towers: [5, 5, 5].map((f, i) => ({ name: String(i), floors: f, perFloor: 6 })), lit: 0.93, figure: '93%', tone: 'go' as const },
  { id: '8', name: 'Kadamb Rise', city: 'Pune', tree: 'kadamb' as const, towers: [14, 14].map((f, i) => ({ name: String(i), floors: f, perFloor: 4 })), lit: null, figure: 'Opening', tone: 'off' as const },
]
const kinds: AmenityKind[] = ['pool', 'gym', 'badminton', 'tennis', 'squash', 'table_tennis', 'basketball', 'clubhouse', 'hall', 'guest_room', 'theatre', 'yoga', 'bbq', 'library']

/** Every part of the design system on one page. Only built in development. */
export function Gallery() {
  const [seg, setSeg] = useState('mine')
  const [chip, setChip] = useState('all')
  const [choice, setChoice] = useState<string | null>('guest')
  const [on, setOn] = useState(true)
  const [n, setN] = useState(2)
  const [code, setCode] = useState('482')
  const [gate, setGate] = useState<GateState>('waiting')
  const [amount, setAmount] = useState(412700)
  const until = new Date(Date.now() + 42_000)
  return (
    <div className="mx-auto max-w-[76rem] space-y-10 p-6">
      <div className="flex flex-wrap items-center gap-6">
        <Wordmark size={34} animated />
        <Mark size={72} animated />
        <Plate label="B-904" size="xl" />
        <Plate label="A-1203" size="l" />
        <Plate label="C-201" />
        <Plate label="D-302" size="s" />
      </div>
      <Section title="Home, four times of day">
        <div className="grid gap-4 md:grid-cols-2">
          {(['06:40', '12:30', '18:10', '21:30'] as const).map((t, i) => (
            <HomeScene key={t} home={home} tree={(['kachnar', 'gulmohar', 'amaltas', 'jacaranda'] as const)[i]!} at={at(t)} parcels={i} className="h-64 overflow-hidden rounded-card" actors={i === 0 ? [{ id: 'a', kind: 'crew', state: 'coming' }] : i === 1 ? [{ id: 'b', kind: 'delivery', state: 'waiting' }, { id: 'c', kind: 'crew', state: 'here' }] : i === 2 ? [{ id: 'd', kind: 'cab', state: 'coming' }] : [{ id: 'e', kind: 'guest', state: 'waiting' }]} />
          ))}
        </div>
      </Section>
      <Section title="Skyline" action={<span className="t-small text-ink-3">lit windows = complaints fixed on time</span>}>
        <Skyline societies={societies} measure="on-time share" at={at('18:20')} onPick={() => {}} className="rounded-card" />
        <Skyline societies={societies} measure="on-time share" at={at('11:20')} onPick={() => {}} className="mt-4 rounded-card" />
      </Section>
      <Section title="The gate" action={<div className="flex gap-2">{(['waiting', 'allowed', 'refused'] as const).map((s) => <Button key={s} size="s" tone={gate === s ? 'enamel' : 'slab'} onClick={() => setGate(s)}>{s}</Button>)}</div>}>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          {(['delivery', 'guest', 'cab', 'service', 'child_exit'] as const).map((k, i) => (
            <GateScene key={k} kind={k} company={k === 'delivery' ? 'Swiggy' : ''} state={gate} at={at(['12:00', '18:10', '21:00', '07:00', '16:00'][i]!)} className="aspect-[39/33] w-full rounded-card" />
          ))}
        </div>
      </Section>
      <Section title="Amenities from above">
        <div className="grid grid-cols-3 gap-3 md:grid-cols-5 lg:grid-cols-7">{kinds.map((k) => <div key={k}><Plan kind={k} className="aspect-[8/5] w-full rounded-2xl" /><p className="mt-1 t-small">{k}</p></div>)}</div>
      </Section>
      <Section title="A new society"><SocietyPortrait tree="kachnar" towers={[9, 11, 14, 8].map((f, i) => ({ name: 'ABCD'[i]!, floors: f, perFloor: 4 }))} className="h-64 w-full rounded-card" at={at('09:00')} /></Section>
      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2"><Button>Let them in</Button><Button tone="stop">Refuse</Button><Button tone="go" icon={Wrench}>Start work</Button><Button tone="bay">Ring again</Button><Button tone="slab">Later</Button><Button tone="line">Details</Button><Button tone="ghost">See all</Button><Button busy>Saving</Button><IconButton icon={Bell} label="Alerts" badge={3} /></div>
          <Slide onDone={() => new Promise((r) => setTimeout(() => r(true), 700))} done="Started">Slide to start work</Slide>
          <Segmented label="Which" value={seg} onChange={setSeg} options={[{ value: 'mine', label: 'My home', count: 2 }, { value: 'common', label: 'Common areas' }]} />
          <Chips label="Filter" value={chip} onChange={setChip} options={[{ value: 'all', label: 'All', count: 14 }, { value: 'late', label: 'Late', count: 2 }, { value: 'hold', label: 'On hold' }]} />
          <Choice label="Kind" value={choice} onChange={setChoice} options={[{ value: 'guest', label: 'Guest', sub: 'Family or friends', icon: CalendarCheck }, { value: 'delivery', label: 'Delivery', sub: 'One company', icon: Package }]} />
          <Field label="Mobile number" hint="We send a six-digit code."><PhoneInput placeholder="98765 43210" /></Field>
          <Field label="Flat" error="There is no flat Z-999."><Input defaultValue="Z-999" /></Field>
          <Switch checked={on} onChange={setOn} label="Always allow deliveries" sub="You still get a note each time" />
          <Stepper value={n} onChange={setN} label="People" />
        </div>
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2"><Status tone="bay" live>On the way</Status><Status tone="go">Inside</Status><Status tone="stop">Late by 2 h</Status><Status tone="enamel" live>Work started</Status><Status tone="off">Closed</Status><Tag tone="bay">Owner</Tag></div>
          <Rows>
            <Row lead={<Avatar name="Ramesh Kumar" />} title="Kitchen sink is leaking" sub="Ramesh, plumber. By 4:30 pm" end={<Status tone="bay" live>On the way</Status>} to="/x" />
            <Row lead={<Tile icon={Lightning} tone="bay" />} title="Exhaust fan not working" sub="Fixed yesterday. Is it all right?" end={<Status tone="go">Fixed</Status>} to="/x" />
            <Row lead={<Tile icon={Drop} tone="enamel" />} title="Low water pressure" sub="Tower B. 12 neighbours too" to="/x" />
            <Row lead={<Plate label="B-904" size="s" />} title="Meera Krishnan" sub="4 people, 2 vehicles" end={<span className="t-num font-[650]">{rupees(412700)}</span>} />
          </Rows>
          <div className="flex items-center gap-5"><Countdown until={until} from={new Date(Date.now() - 18_000)} /><Ring value={0.72} tone="go" size={72}><span className="t-figure text-xl">72%</span></Ring><Tick size={64} /><Stamp size="m">Paid</Stamp></div>
          <Card className="p-5"><p className="t-label text-ink-2">Due by 10 January</p><p className="mt-1 text-[2.75rem] t-figure"><Ticker value={amount} format={(x) => rupees(Math.round(x / 100) * 100)} /></p><Button size="s" tone="slab" className="mt-3" onClick={() => setAmount(amount === 412700 ? 0 : 412700)}>Pay</Button></Card>
        </div>
        <div className="space-y-4"><CodeWindows value={code} length={6} /><Keypad value={code} onChange={setCode} length={6} /></div>
      </div>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4"><Stat label="Open complaints" value="23" delta={{ text: '4 fewer', dir: 'down' }} good="down" sub="than last week" /><Stat label="Collected" value="72%" sub="of ₹8.4 L" ><Meter value={72} label="Collected" className="mt-3" /></Stat><Stat label="Late now" value="3" tone="stop" sub="oldest by 6 h" /><Stat label="Would recommend us" value="+42" delta={{ text: '6', dir: 'up' }} sub="since last quarter" /></div>
      <div className="grid gap-4 lg:grid-cols-3">
        <ChartCard title="Complaints raised and closed" sub="Last 12 weeks" legend={[{ label: 'Closed', color: 'var(--chart-1)' }, { label: 'Still open', color: 'var(--chart-4)' }]} table={{ head: ['Week', 'Closed', 'Open'], rows: [['1', 20, 4]] }}>
          <Columns names={['Closed', 'Still open']} colors={['var(--chart-1)', 'var(--chart-4)']} data={[18, 22, 17, 25, 21, 28, 24, 19, 26, 30, 23, 14].map((v, i) => ({ label: String(i + 1), values: [v, [0, 1, 0, 2, 1, 0, 2, 3, 2, 4, 5, 9][i]!], faint: i === 11 }))} />
        </ChartCard>
        <ChartCard title="On time, by month"><Lines labels={['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']} lines={[{ name: 'Fixed on time', values: [71, 74, 73, 80, 84, 91] }]} format={(v) => `${v}%`} target={{ value: 85, label: 'Goal 85%' }} /></ChartCard>
        <ChartCard title="Where the money goes"><Split tall format={(v) => `₹${v} L`} parts={[{ label: 'Staff and security', value: 4.1 }, { label: 'Electricity and diesel', value: 2.4 }, { label: 'Repairs', value: 1.3 }, { label: 'Service contracts', value: 0.9 }, { label: 'Everything else', value: 0.7 }]} /></ChartCard>
      </div>
      <Card className="p-5"><Bars data={[{ label: 'Plumbing', value: 42 }, { label: 'Electrical', value: 31 }, { label: 'Lift', value: 12, tone: 'stop' }]} /></Card>
    </div>
  )
}
