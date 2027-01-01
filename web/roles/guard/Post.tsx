import { ArrowsClockwise, Check, HandPalm, Hash, MapPin, Package, PhoneCall, QrCode, ShieldWarning, SignIn, X } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { fmtTime } from '@shared/time'
import { placeHi } from '@shared/placeWords'
import { useSociety } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { kindFace, passUntil, soFar, visitorName } from '@/features/gate/words'
import { DutyFirst } from '@/features/team/DutyFirst'
import { useAct, useApi, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useNow, useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { goto, useGo } from '@/lib/nav'
import { sound } from '@/lib/sound'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Await, Empty } from '@/ui/Feedback'
import { Chips, Field, Input } from '@/ui/Form'
import { Lamp } from '@/ui/Lamp'
import { Ticker } from '@/ui/Moments'
import { Plate } from '@/ui/Plate'
import { Sheet } from '@/ui/Sheet'
import { Row, Rows, Section } from '@/ui/Surface'
import { Countdown } from '@/ui/Time'
import { CodeSheet } from './CodeSheet'
import { useGateName } from './gateName'
import { KeepParcel } from './KeepParcel'
import { pad } from './kinds'
import { answer, inList } from './news'
import { Flats, useDismissed, type Waiting } from './Verdicts'

type Board = Out['gate']['board']

/** The guard's post: who is waiting, a pad for whoever comes next, and the code box. Everything else is one tab away. */
export function Post() {
  const api = useApi()
  const { t } = useWords()
  const q = useQuery(api.gate.board.queryOptions(undefined, { staleTime: 0, refetchInterval: 30_000 }))
  const wide = useWide()
  const [code, setCode] = useState<'keys' | 'scan' | null>(null)
  return (
    <div className="mx-auto w-full max-w-6xl">
      <PostHeader board={q.data} />
      <div className={cx('px-4 pt-4 md:px-6', wide && 'grid grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] items-start gap-6')}>
        {!wide && <div className="mb-4 empty:hidden"><DutyFirst /></div>}
        <Await query={q} skeleton={<span />}>
          {(b) => <Queue board={b} />}
        </Await>
        <div className={cx('space-y-4', wide ? 'row-start-1' : 'mt-4')}>
          {wide && <DutyFirst />}
          <Pad />
          <div className="grid grid-cols-[1fr_auto] gap-3">
            <Button size="xl" tone="line" icon={Hash} onClick={() => setCode('keys')}>
              {t('Pass code', 'पास कोड')}
            </Button>
            <Button size="xl" tone="line" aria-label={t('Scan a pass', 'पास स्कैन करें')} onClick={() => setCode('scan')}>
              <QrCode size={34} weight="bold" />
            </Button>
          </div>
          {q.data && q.data.expected.length > 0 && <Expected list={q.data.expected} onCode={() => setCode('keys')} />}
        </div>
      </div>
      <CodeSheet mode={code} onClose={() => setCode(null)} onMode={setCode} />
    </div>
  )
}

/** By itself, so that the page around it is not drawn anew every second of the day. */
function Clock() {
  const [h, ap] = fmtTime(useNow(1000)).split(' ')
  return <p className="mr-1 whitespace-nowrap text-right leading-none"><span className="text-[clamp(1.375rem,7vw,1.75rem)] font-[780] t-num">{h}</span> <span className="t-label">{ap}</span></p>
}

/** Enamel blue with the barrier's stripes along its foot. You always know you are at the gate. */
function PostHeader({ board }: { board?: Board }) {
  const { t } = useWords()
  const go = useGo()
  const society = useSociety()
  const [gate, setGate] = useGateName()
  const [choose, setChoose] = useState(false)
  const waiting = board?.waiting.filter((v) => v.status === 'waiting' || v.status === 'no_reply').length ?? 0
  return (
    <header className="on-fill relative bg-[#1d3ba8] pt-[var(--safe-top)] text-white min-[900px]:mx-6 min-[900px]:mt-5 min-[900px]:overflow-hidden min-[900px]:rounded-card">
      <div className="flex items-start justify-between px-5 pt-4">
        <button type="button" disabled={society.gates.length < 2} onClick={() => setChoose(true)} className="min-h-11 min-w-0 pr-2 text-left">
          <span className="flex items-center gap-1.5 t-label text-white/80"><MapPin size={16} weight="fill" className="shrink-0" aria-hidden /><span className="truncate">{society.name}</span></span>
          <span className="mt-0.5 block text-[clamp(1.25rem,6.2vw,1.5rem)] font-[780] leading-tight [font-stretch:110%]">{t(gate, placeHi(gate))}</span>
        </button>
        <h1 className="sr-only">{t(gate, placeHi(gate))}</h1>
        <div className="flex shrink-0 items-center gap-1 [&_button]:shrink-0 [&_button]:text-white [&_button:hover]:bg-white/15">
          <Clock />
          <TopActions />
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2.5 px-5 pb-6 pt-4">
        <Count n={waiting} label={t('Waiting', 'इंतज़ार में')} hot={waiting > 0} />
        <Count n={board?.inside.filter((v) => v.kind !== 'child_exit').length ?? 0} label={t('Inside', 'अंदर')} warn={board?.inside.filter((v) => v.overstay).length} onClick={() => go('/guard/inside', 'tab')} />
        <Count n={board?.parcelsHeld ?? 0} label={t('Parcels', 'पार्सल')} onClick={() => go('/guard/parcels', 'tab')} />
      </div>
      <div className="stripes h-2.5" />
      <Sheet open={choose} onClose={() => setChoose(false)} title={t('Which gate are you at?', 'आप किस गेट पर हैं?')}>
        <Rows>{society.gates.map((g) => <Row key={g} title={t(g, placeHi(g))} end={g === gate ? <Check size={22} weight="bold" /> : undefined} onClick={() => { setGate(g); setChoose(false) }} />)}</Rows>
      </Sheet>
    </header>
  )
}

function Count({ n, label, hot, warn, onClick }: { n: number; label: string; hot?: boolean; warn?: number; onClick?: () => void }) {
  return (
    <button type="button" disabled={!onClick} onClick={onClick} className={cx('relative rounded-2xl px-3 py-2.5 text-left transition-transform active:scale-95 disabled:active:scale-100', hot ? 'bg-bay text-bay-ink' : 'bg-white/12')}>
      <Ticker value={n} className="block text-[1.75rem] font-[800] leading-none" />
      <span className="mt-1 block truncate t-small">{label}</span>
      {warn ? <span className="absolute right-2.5 top-2.5 grid size-5 place-items-center rounded-full bg-stop text-[0.75rem] font-bold text-white">{warn}</span> : null}
    </button>
  )
}

function Pad() {
  const { t, lang } = useWords()
  const navigate = useNavigate()
  const society = useSociety()
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 min-[900px]:grid-cols-2">
      {pad
        .filter((p) => p.id !== 'child_exit' || society.features.childExit)
        .map((p, i) => (
          <motion.button
            key={p.id}
            type="button"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...spring.base, delay: i * 0.02 }}
            onClick={() => {
              haptic('light')
              sound.unlock()
              goto('push')
              void navigate(p.id === 'helper' ? '/guard/helpers' : `/guard/new/${p.id}`, { viewTransition: true })
            }}
            style={{ background: p.bg, color: p.fg }}
            className="enamelled flex h-28 flex-col justify-between rounded-[1.375rem] p-4 text-left transition-[filter] duration-75 active:brightness-90"
          >
            <p.icon size={40} weight="fill" aria-hidden />
            <span className="leading-tight">
              <span className="block text-xl font-[740]">{t(p.en, p.hi)}</span>
              {lang === 'hi' && <span className="block text-[0.8125rem] font-[560] opacity-80">{p.en}</span>}
            </span>
          </motion.button>
        ))}
    </div>
  )
}

/** Everyone standing at the barrier. The guard can serve the next person while a flat is still ringing. */
function Queue({ board }: { board: Board }) {
  const { t } = useWords()
  const wide = useWide()
  const now = useNow(5000)
  const [done, setDone] = useDismissed()
  const list = board.waiting.filter((v) => inList(v, { read: (key) => done.includes(key), now: new Date(now) }))
  if (!list.length)
    return wide ? (
      <div className="card">
        <Empty icon={ShieldWarning} title={t('Nobody is waiting', 'कोई इंतज़ार में नहीं')}>{t('Tap a tile when someone arrives.', 'कोई आए तो बटन दबाएं।')}</Empty>
      </div>
    ) : null
  return (
    <Section title={t('At the barrier', 'बैरियर पर')} count={list.length}>
      <ul className="space-y-3">
        <AnimatePresence initial={false} mode="popLayout">
          {list.map((v) => (
            <motion.li key={v.id} layout initial={{ opacity: 0, x: -40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 80, transition: { duration: 0.18 } }} transition={spring.calm}>
              <QueueCard visit={v} onDismiss={() => setDone(v.id)} />
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </Section>
  )
}

function QueueCard({ visit: v, onDismiss }: { visit: Waiting; onDismiss: () => void }) {
  const api = useApi()
  const { t } = useWords()
  const { gates } = useSociety()
  const [gate] = useGateName()
  const now = useNow(1000)
  const [why, setWhy] = useState(false)
  const [parcel, setParcel] = useState(false)
  const child = v.kind === 'child_exit'
  const about = `${visitorName(v)}, ${v.unit}`
  const letIn = useAct(api.gate.letIn.mutationOptions(), { touch: ['gate'], feel: 'yes', about })
  const again = useAct(api.gate.ringAgain.mutationOptions(), { touch: ['gate'], about })
  const cancel = useAct(api.gate.cancel.mutationOptions(), { touch: ['gate'], about })
  const face = kindFace[v.kind]
  const ringing = v.status === 'waiting' && v.ringUntil && v.ringUntil.getTime() > now
  const status = v.status === 'waiting' && !ringing ? 'no_reply' : v.status
  const longRing = ringing && v.askedAt && now - v.askedAt.getTime() > 25_000
  const who = v.decidedVia === 'app' && v.decidedBy?.split(' ')[0]
  const phoned = v.decidedVia === 'call'
  // One of several flats has said no. The same person may still go to the others.
  const others = status === 'denied' && !child ? v.stillFor.join(', ') : ''
  // Whoever is told to phone the flat has its answer before the ring in the app has run out.
  const phones = Boolean(v.homePhone) && (status === 'no_reply' || longRing || (ringing && v.callFirst))
  const asked = status === 'waiting' || status === 'no_reply'
  // The flat has answered, and they may still turn round: to fetch something, or with the parcel that was to stay here.
  const endable = status === 'approved' || status === 'leave_at_gate'
  return (
    <article className={cx('overflow-hidden rounded-card bg-card', status === 'approved' ? 'shadow-[inset_0_0_0_3px_var(--go)]' : status === 'denied' ? 'shadow-[inset_0_0_0_3px_var(--stop)]' : status === 'leave_at_gate' ? 'shadow-[inset_0_0_0_3px_var(--enamel)]' : 'shadow-[inset_0_0_0_1.5px_var(--slab-2)]')}>
      <div className="flex items-center gap-3.5 p-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
            <Plate label={v.unit} size="m" />
            <span className="flex items-center gap-1 t-small text-ink-2"><face.icon size={17} weight="duotone" aria-hidden />{t(face.en, face.hi)}</span>
            {/* Nobody looks for them at this barrier. */}
            {v.gate !== gate && gates.includes(v.gate) && <span className="flex items-center gap-1 t-small font-[640] text-bay-text"><MapPin size={15} weight="fill" className="shrink-0" aria-hidden />{t(v.gate, placeHi(v.gate))}</span>}
          </div>
          <p className="mt-2 text-xl font-[720] leading-tight [overflow-wrap:anywhere]">{visitorName(v)}</p>
          <p className="mt-1 flex items-center gap-1.5 t-label text-ink-2" aria-live="polite">
            {status === 'waiting' && (v.callFirst && !v.seenBy ? <><Lamp tone="bay" live />{t('This flat wants a phone call', 'इस फ्लैट से फ़ोन पर पूछें')}</> : v.seenBy ? <><Check size={16} weight="bold" className="text-go-text" />{t(`${v.seenBy.split(' ')[0]} is looking at it`, `${v.seenBy.split(' ')[0]} ने देख लिया`)}</> : <><Lamp tone="bay" live />{t('Ringing the flat', 'घंटी बज रही है')}</>)}
            {status === 'no_reply' && <><Lamp tone="bay" />{v.rings > 1 ? t(`No answer after ${v.rings} rings`, `${v.rings} घंटी के बाद भी जवाब नहीं`) : t('No answer yet', 'अभी जवाब नहीं मिला')}</>}
            {status === 'approved' && <span className="font-[700] text-go-text">{who ? t(`${who} says yes`, `${who} ने हां कहा`) : phoned ? t('Yes, on the phone', 'फ़ोन पर हां कहा') : t('Allowed', 'अनुमति है')}</span>}
            {status === 'denied' && <span className="font-[700] text-stop-text">{others && <Flats>{t(`Not to ${v.unit}. `, `${v.unit} नहीं जाना है। `)}</Flats>}{who ? t(`${who} says no`, `${who} ने मना किया`) : phoned ? t('No, on the phone', 'फ़ोन पर मना किया') : t('Not allowed', 'मना है')}</span>}
            {status === 'leave_at_gate' && <span className="font-[700] text-enamel-text">{t('Keep it here for them', 'यहीं रख लें')}</span>}
          </p>
          {others && <p className="mt-0.5 t-label text-ink-2"><Flats>{t(`Nothing changes for ${others}`, `${others} के लिए कुछ नहीं बदला`)}</Flats></p>}
        </div>
        {ringing && v.askedAt && <Countdown until={v.ringUntil!} from={v.askedAt} size={62} stroke={6} />}
      </div>
      <div className={cx('gap-2.5 px-4 pb-4 empty:hidden', endable ? 'flex flex-wrap [&>*]:flex-[1_0_auto]' : 'grid [grid-template-columns:repeat(auto-fit,minmax(7.5rem,1fr))]')}>
        {status === 'approved' && <Button tone="go" size="l" icon={SignIn} busy={letIn.busy} onClick={() => void letIn.run({ visitId: v.id })}>{child ? t('Let out', 'बाहर जाने दें') : t('Let in', 'अंदर आने दें')}</Button>}
        {status === 'denied' && <Button tone="stop" size="l" icon={others ? Check : HandPalm} onClick={onDismiss}>{child ? t('Kept in', 'अंदर रोक लिया') : others ? t('Told them', 'बता दिया') : t('Sent back', 'वापस भेज दिया')}</Button>}
        {status === 'leave_at_gate' && <Button size="l" onClick={() => setParcel(true)}>{t('Keep the parcel', 'पार्सल रखें')}</Button>}
        {phones && (
          <a href={`tel:${v.homePhone}`} className="flex min-h-12 items-center justify-center gap-2 rounded-control bg-enamel px-3 font-[640] text-white enamelled active:translate-y-px"><PhoneCall size={20} weight="bold" aria-hidden />{t('Call', 'फ़ोन करें')}</a>
        )}
        {status === 'no_reply' && <Button tone="bay" icon={ArrowsClockwise} busy={again.busy} onClick={() => void again.run({ visitId: v.id, rings: v.rings })}>{t('Ring again', 'फिर घंटी')}</Button>}
        {/* Also while it rings: somebody has called down from the balcony, or the visitor does not wait for it. */}
        {asked && <Button tone="slab" onClick={() => setWhy(true)}>{t('They answered', 'जवाब मिल गया')}</Button>}
        {(asked || endable) && <Button tone="slab" size={endable ? 'l' : undefined} icon={endable ? undefined : X} busy={cancel.busy} onClick={() => void cancel.run({ visitId: v.id })}>{child ? t('Not going', 'नहीं जा रहा') : t('Gone', 'चले गए')}</Button>}
      </div>
      <AnsweredSheet open={why} onClose={() => setWhy(false)} visit={v} onKeep={() => setParcel(true)} />
      <KeepParcel open={parcel} onClose={() => setParcel(false)} visitId={v.id} flat={{ id: v.unitId, label: v.unit }} courier={v.company || v.name} onKept={onDismiss} />
    </article>
  )
}

const INTERCOM: [string, string] = ['Resident spoke on the intercom', 'निवासी ने इंटरकॉम पर बताया']
const reasons: [string, string][] = [INTERCOM, ['Resident is with the visitor', 'निवासी मेहमान के साथ हैं'], ['Known relative or neighbour', 'जान-पहचान का है'], ['Emergency service', 'इमरजेंसी सेवा']]
const childReasons: [string, string][] = [INTERCOM, ['A grown-up of the family is with them', 'परिवार का कोई बड़ा साथ है']]

/** The app got no answer but a person did. Record what was said, or let them through with a reason that the flat and a supervisor read. */
function AnsweredSheet({ open, onClose, visit, onKeep }: { open: boolean; onClose: () => void; visit: Waiting; onKeep: () => void }) {
  const api = useApi()
  const { t } = useWords()
  const [why, setWhy] = useState('')
  const child = visit.kind === 'child_exit'
  const usual = child ? childReasons : reasons
  const about = `${visitorName(visit)}, ${visit.unit}`
  const call = useAct(api.gate.recordCall.mutationOptions(), { touch: ['gate'], feel: 'yes', open, about, onDone: (_, said) => { onClose(); if (said.answer === 'leave_at_gate') onKeep() } })
  const override = useAct(api.gate.override.mutationOptions(), { touch: ['gate'], open, about, done: t('Noted. The flat and the supervisor will see this.', 'लिख लिया। फ्लैट और सुपरवाइज़र को दिखेगा।'), onDone: onClose })
  const [, read] = useDismissed()
  // The other phones at the gate show a no that takes back a yes. Whoever types it here has just heard it. And whoever has typed a yes has
  // told them to go in, and has to hear of a no that comes after that.
  const said = async (status: 'approved' | 'denied') => {
    const typed = answer({ id: visit.id, status })
    read(typed)
    if (!(await call.run({ visitId: visit.id, answer: status === 'denied' ? 'deny' : 'approve' }))) read(typed, false)
  }
  return (
    <Sheet open={open} onClose={onClose} title={<>{t('What did ', '')}<span className="whitespace-nowrap">{visit.unit}</span>{t(' say?', ' ने क्या कहा?')}</>}>
      <div className="grid grid-cols-2 gap-3">
        <Button tone="stop" size="xl" icon={X} busy={call.busy} onClick={() => void said('denied')}>{t('No', 'नहीं')}</Button>
        <Button tone="go" size="xl" icon={Check} busy={call.busy} onClick={() => void said('approved')}>{t('Yes', 'हां')}</Button>
        {visit.kind === 'delivery' && <Button tone="line" size="l" icon={Package} busy={call.busy} className="col-span-2" onClick={() => void call.run({ visitId: visit.id, answer: 'leave_at_gate' })}>{t('Keep it at the gate', 'गेट पर रख लें')}</Button>}
      </div>
      <div className="mt-7">
        <Field label={child ? t('Nobody answered, but let them out because', 'जवाब नहीं मिला, फिर भी जाने दें क्योंकि') : t('Nobody answered, but let them in because', 'जवाब नहीं मिला, फिर भी आने दें क्योंकि')}>
          <Chips label={t('Reason', 'कारण')} value={why} onChange={setWhy} options={usual.map(([en, hi]) => ({ value: en, label: t(en, hi) }))} />
        </Field>
        <Input className="mt-3" value={usual.some(([en]) => en === why) ? '' : why} onChange={(e) => setWhy(e.target.value)} placeholder={t('Or write why', 'या कारण लिखें')} aria-label={t('Reason', 'कारण')} />
        <Button tone="bay" size="l" full className="mt-4" disabled={why.trim().length < 3} busy={override.busy} onClick={() => void override.run({ visitId: visit.id, reason: why })}>{child ? t('Let out and note it', 'जाने दें और लिख लें') : t('Let in and note it', 'आने दें और लिख लें')}</Button>
      </div>
    </Sheet>
  )
}

function Expected({ list, onCode }: { list: Board['expected']; onCode: () => void }) {
  const words = useWords()
  const { t } = words
  const [all, setAll] = useState(false)
  const shown = all ? list : list.slice(0, 4)
  return (
    <Section title={t('Expected today', 'आज आने वाले')} count={list.length} action={list.length > 4 ? <Button size="s" tone="ghost" onClick={() => setAll(!all)}>{all ? t('Fewer', 'कम') : t('All', 'सभी')}</Button> : undefined}>
      <Rows>
        {shown.map((p) => {
          const face = p.kind === 'party' ? kindFace.guest : kindFace[p.kind]
          return <Row key={p.id} lead={<face.icon size={26} weight="duotone" className="text-ink-2" aria-hidden />} title={p.name} sub={(p.kind === 'party' && soFar(p, t)) || passUntil(p.validTo, words)} end={<Plate label={p.unit} size="s" />} onClick={onCode} />
        })}
      </Rows>
    </Section>
  )
}
