import { IdentificationCard, PencilSimple, Prohibit, ShieldCheck, SignIn, SignOut } from '@phosphor-icons/react'
import { useState } from 'react'
import { Link } from 'react-router'
import { fmtPhone } from '@shared/format'
import { fmtDate, istDay } from '@shared/time'
import { useBase } from '@/app/base'
import { useSociety } from '@/app/me'
import { useAct, useApi } from '@/lib/api'
import { goto } from '@/lib/nav'
import { Avatar } from '@/ui/Avatar'
import { Button } from '@/ui/Button'
import { CallButton } from '@/ui/Call'
import { Empty } from '@/ui/Feedback'
import { Field, Input } from '@/ui/Form'
import { Status } from '@/ui/Lamp'
import { Plate } from '@/ui/Plate'
import { Confirm, Sheet } from '@/ui/Sheet'
import { Facts, Row, Rows, Section } from '@/ui/Surface'
import { StopSheet } from './CounterCard'
import { GateCard } from './GateCard'
import { HelperFormSheet } from './HelperForm'
import { PoliceCheck, useWhere } from './helperBits'
import { Days } from './MyHelperSheet'
import type { Helper } from './Register'
import { first, helperWords, usual } from './words'

/** One helper beside the register: in or out, their papers, their flats, their days, and stopping them. */
export function HelperPanel({ helper, missing, onClose }: { helper: Helper | null; missing: boolean; onClose: () => void }) {
  const [kept, setKept] = useState(helper)
  if (helper && helper !== kept) setKept(helper)
  return (
    <Sheet careful open={Boolean(helper) || missing} onClose={onClose} title={missing ? 'Not on the register' : (kept?.name ?? '')} sub={!missing && kept ? helperWords[kept.kind].en : undefined} kind="side" width={480}>
      {missing ? <Empty compact icon={IdentificationCard} title="We could not find this helper">They may have been registered in another society. Search by name or card code.</Empty> : kept && <Body key={kept.id} helper={kept} />}
    </Sheet>
  )
}

function Body({ helper: h }: { helper: Helper }) {
  const api = useApi()
  const society = useSociety()
  const where = useWhere()
  const [stop, setStop] = useState(false)
  const [back, setBack] = useState(false)
  const [edit, setEdit] = useState(false)
  const [card, setCard] = useState(false)
  const [police, setPolice] = useState(false)
  const [on, setOn] = useState(istDay())
  const said = { touch: ['helpers' as const], feel: 'yes' as const }
  const checkIn = useAct(api.helpers.checkIn.mutationOptions(), { ...said, done: `${first(h.name)} is in` })
  const checkOut = useAct(api.helpers.checkOut.mutationOptions(), { ...said, done: `${first(h.name)} is out` })
  const unblock = useAct(api.helpers.unblock.mutationOptions(), { ...said, done: `${first(h.name)} can come in again`, onDone: () => setBack(false) })
  const verify = useAct(api.helpers.save.mutationOptions(), { ...said, done: 'Police check noted', onDone: () => setPolice(false) })
  const now = where(h)
  const blocked = h.status === 'blocked'
  return (
    <div className="space-y-6 pb-4">
      <div className="flex items-center gap-4">
        <Avatar name={h.name} photoId={h.photoId} size={104} className="!rounded-3xl" />
        <div className="min-w-0 flex-1 space-y-2.5">
          {blocked ? <Status tone="stop">Not allowed in</Status> : <Status tone={now.tone} live={now.live}>{now.text}</Status>}
          <p className="text-[1.75rem] font-[780] leading-none [font-stretch:90%] t-num">{h.code.slice(0, 3)} {h.code.slice(3)}</p>
          <PoliceCheck on={h.verifiedOn} className="t-label" />
        </div>
        <CallButton phone={h.phone} name={h.name} />
      </div>
      {blocked ? (
        <div className="rounded-card bg-stop-soft p-4 text-stop-text">
          <p className="font-[700]">Stopped at the gate</p>
          <p className="mt-1 t-label">{h.blockedReason || 'No reason was written down.'}</p>
          <Button tone="line" full className="mt-3.5 text-ink" onClick={() => setBack(true)}>Let them come in again</Button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2.5">
          {h.state === 'inside' ? <Button tone="slab" icon={SignOut} busy={checkOut.busy} onClick={() => void checkOut.run({ helperId: h.id })}>Going out</Button> : <Button tone="go" icon={SignIn} busy={checkIn.busy} onClick={() => void checkIn.run({ helperId: h.id, gate: society.gates[0] ?? 'Main gate' })}>Let in</Button>}
          <Button tone="slab" icon={IdentificationCard} onClick={() => setCard(true)}>Gate card</Button>
        </div>
      )}
      <Section title="Works in" count={h.flats.length} action={<Button size="s" tone="ghost" icon={PencilSimple} onClick={() => setEdit(true)}>Change</Button>}>
        {h.flats.length ? <WorksIn flats={h.flats} /> : <p className="card p-4 text-ink-2">Not linked to any flat yet. Flats can add them with the code, or link them here.</p>}
      </Section>
      <Section title="Papers">
        <div className="card space-y-4 p-4">
          <Facts items={[['Mobile', h.phone ? fmtPhone(h.phone) : 'Not given'], ['ID ends in', h.idLast4 || 'Not noted'], ['Police check', h.verifiedOn ? fmtDate(h.verifiedOn, { year: true }) : 'None seen'], ['Registered', fmtDate(h.createdAt, { year: true })], ['Rating', h.rating.average !== null ? `${h.rating.average.toFixed(1)} from ${h.rating.count} flats` : h.rating.count ? `${h.rating.count} so far, the average shows from five` : null]]} />
          <Button tone="slab" size="s" full icon={ShieldCheck} onClick={() => setPolice(true)}>{h.verifiedOn ? 'Note a newer police check' : 'Note a police check'}</Button>
        </div>
      </Section>
      <Section title="Days at the gate"><div className="card p-4"><Days helperId={h.id} name={h.name} /></div></Section>
      {!blocked && <Button tone="ghost" full icon={Prohibit} className="text-stop-text" onClick={() => setStop(true)}>Stop them at the gate</Button>}

      <StopSheet open={stop} onClose={() => setStop(false)} person={h} onStopped={() => setStop(false)} />
      <Confirm open={back} onClose={() => setBack(false)} tone="go" title={`Let ${first(h.name)} come in again?`} body={`They were stopped for: ${h.blockedReason || 'no reason given'}. The guards see them as allowed from now on, and your name goes on record.`} yes="Let them in" busy={unblock.busy} onYes={() => void unblock.run({ helperId: h.id })} />
      <Confirm open={police} onClose={() => setPolice(false)} tone="enamel" title="Police check" body="Note it only when you have seen the paper yourself. Residents see this date." yes="Note it" busy={verify.busy} onYes={() => void verify.run({ id: h.id, name: h.name, kind: h.kind, verifiedOn: on })}>
        <Field label="Date on the paper" className="mt-4"><Input type="date" max={istDay()} value={on} onChange={(e) => setOn(e.target.value)} /></Field>
      </Confirm>
      <Sheet open={card} onClose={() => setCard(false)} title={`${first(h.name)}'s card`} width={480}><GateCard helper={h} /><div className="h-2" /></Sheet>
      <HelperFormSheet open={edit} onClose={() => setEdit(false)} helper={h} />
    </div>
  )
}

const at = (usualAt: string) => (usualAt ? `Usually ${usual(usualAt)}` : 'No usual time given')
/** A cook has two or three flats, and each gets a line. The milk goes to thirty: those are plates, in the order they are visited. */
function WorksIn({ flats }: { flats: Helper['flats'] }) {
  const base = useBase()
  if (flats.length <= 4) return <Rows>{flats.map((f) => <Row key={f.unitId} lead={<Plate label={f.unit} />} title={<span className="font-[540] text-ink-2">{at(f.usualAt)}</span>} to={`${base}/people/${f.unitId}`} />)}</Rows>
  const times = [...new Set(flats.map((f) => f.usualAt))].sort((a, b) => (a || '99').localeCompare(b || '99'))
  return (
    <div className="card ruled">
      {times.map((time) => (
        <div key={time} className="px-4 pb-2 pt-3">
          <p className="t-label text-ink-2">{at(time)}</p>
          <ul className="-mx-1.5 mt-0.5 flex flex-wrap">
            {flats.filter((f) => f.usualAt === time).map((f) => (
              <li key={f.unitId}><Link to={`${base}/people/${f.unitId}`} viewTransition onClick={() => goto('push')} aria-label={`Open ${f.unit}`} className="grid min-h-11 place-items-center rounded-xl px-1.5 hover:bg-slab active:scale-95"><Plate label={f.unit} /></Link></li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}
