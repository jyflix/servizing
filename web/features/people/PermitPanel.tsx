import { CheckCircle, HouseLine, Prohibit } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { fmtSpan } from '@shared/duty'
import { fmtPhone, fmtVehicle } from '@shared/format'
import { rupees } from '@shared/money'
import { fmtDate, fmtWhen, istDay } from '@shared/time'
import { useBase } from '@/app/base'
import { useAct, useApi } from '@/lib/api'
import { Button, ButtonLink } from '@/ui/Button'
import { CallButton } from '@/ui/Call'
import { Empty } from '@/ui/Feedback'
import { Chips, Field, Textarea } from '@/ui/Form'
import { Confirm, Sheet } from '@/ui/Sheet'
import { Facts } from '@/ui/Surface'
import type { Flat } from './FlatPage'
import { PermitSlip } from './PermitSlip'
import { everyone, type Permit } from './words'

const towerOf = (unit: string) => (unit.includes('-') ? unit.slice(0, unit.lastIndexOf('-')) : '')
/** Two families cannot use one lift on one day. Says so before the office says yes. */
export function sameLift(p: Pick<Permit, 'kind' | 'unit' | 'fromDay' | 'toDay'> & { id?: string }, all: readonly Permit[]): string | null {
  const moves = (x: Pick<Permit, 'kind'>) => x.kind === 'move_in' || x.kind === 'move_out'
  const tower = towerOf(p.unit)
  if (!moves(p) || !tower) return null
  const other = all.find((x) => x.id !== p.id && moves(x) && towerOf(x.unit) === tower && x.fromDay <= p.toDay && x.toDay >= p.fromDay)
  if (!other) return null
  return `${other.unit} ${other.status === 'approved' ? 'is' : 'has also asked about'} moving ${other.kind === 'move_in' ? 'in' : 'out'} on ${fmtSpan(other.fromDay, other.toDay)}, with the same lift.`
}

/** One permit in full, with whatever can be done about it now. */
export function PermitPanel({ permit, all, missing, onClose }: { permit: Permit | null; all: Permit[]; missing: boolean; onClose: () => void }) {
  const [kept, setKept] = useState(permit)
  if (permit && permit !== kept) setKept(permit)
  return (
    <Sheet careful open={Boolean(permit) || missing} onClose={onClose} title={missing ? 'Permit not found' : 'Permit'} kind="side" width={480}>
      {missing ? <Empty compact icon={HouseLine} title="This permit is not on the list">It may be older than the list goes back. Scroll down and choose Show older.</Empty> : kept && <Body key={kept.id} permit={kept} all={all} />}
    </Sheet>
  )
}

/** A family that moves in may be on the list already, and the one before it should not be there any more. */
function whoIsThere(flat: Flat, p: Permit): string {
  const here = flat.people.filter((x) => x.livesHere && !x.child)
  const before = here.filter((x) => !x.movedInOn || x.movedInOn < istDay(p.createdAt))
  const names = (list: typeof here) => everyone(list.slice(0, 3).map((x) => x.name), (en) => en)
  if (!here.length) return 'The flat is vacant at the moment.'
  return before.length ? `Somebody still lives here: ${names(before)}.` : `${names(here)} ${here.length > 1 ? 'are' : 'is'} on the list for this flat already.`
}

function Body({ permit: p, all }: { permit: Permit; all: Permit[] }) {
  const api = useApi()
  const base = useBase()
  const [no, setNo] = useState(false)
  const [undo, setUndo] = useState(false)
  const [over, setOver] = useState(false)
  const [note, setNote] = useState('')
  const flat = useQuery(api.people.flat.queryOptions({ unitId: p.unitId }))
  const yes = useAct(api.security.decidePermit.mutationOptions(), { touch: ['security'], feel: 'yes', done: `Approved. ${p.unit} has the code.` })
  const finish = useAct(api.security.finishPermit.mutationOptions(), { touch: ['security', 'people'], feel: 'yes', done: 'Marked as finished' })
  const clash = p.canDecide ? sameLift(p, all) : null
  const stillThere = p.kind === 'move_out' && p.status === 'done' && (flat.data?.people.some((x) => x.livesHere) ?? false)
  return (
    <div className="space-y-6 pb-4">
      <PermitSlip permit={p} office land={yes.last?.id === p.id} />
      {stillThere && (
        <div className="rounded-card bg-bay-soft p-4 text-bay-text">
          <p className="font-[700]">The truck has left, but the family is still on the list</p>
          <p className="mt-1 t-label">Until you record the move, they keep getting this flat's gate alerts.</p>
          <ButtonLink to={`${base}/people/${p.unitId}?move=out`} tone="bay" full className="mt-3.5">Record that they have left</ButtonLink>
        </div>
      )}
      {clash && <p className="rounded-control bg-bay-soft p-3.5 t-label text-bay-text">{clash}</p>}
      {Boolean(p.duesPaise) && <p className="rounded-control bg-slab p-3.5 t-label text-ink-2"><span className="font-[680] text-ink">{rupees(p.duesPaise!)} is unpaid.</span> For your information only. It stays on their bill, and is never a reason to refuse.</p>}
      <div className="flex items-start gap-3">
        <Facts className="flex-1" items={[['Asked by', p.askedBy], ['Asked', fmtWhen(p.createdAt)], ['Contractor', p.contractor], ['Their mobile', p.contractorPhone && fmtPhone(p.contractorPhone)], ['Vehicle', p.vehicleNo && fmtVehicle(p.vehicleNo)], ['Workers', p.workers || null], [p.status === 'rejected' ? 'Refused by' : 'Approved by', p.decidedBy], ['Note', p.status === 'approved' ? p.decisionNote : null]]} />
        <CallButton phone={p.contractorPhone} name={p.contractor || 'the contractor'} />
      </div>
      {p.canDecide && (
        <div className="space-y-3">
          <Field label="A note for the family" optional><Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={200} placeholder="Please use the service lift between 10 am and 5 pm" /></Field>
          <div className="grid grid-cols-2 gap-2.5">
            <Button tone="slab" size="l" onClick={() => setNo(true)}>Say no</Button>
            <Button tone="go" size="l" busy={yes.busy} onClick={() => void yes.run({ permitId: p.id, approve: true, note: note.trim() })}>Approve</Button>
          </div>
        </div>
      )}
      <div className="space-y-2.5">
        {p.canFinish && <Button tone="slab" full icon={CheckCircle} onClick={() => setOver(true)}>{p.kind === 'renovation' ? 'The work is finished' : 'It is done'}</Button>}
        <ButtonLink to={`${base}/people/${p.unitId}`} tone="slab" full icon={HouseLine}>{`Open ${p.unit}`}</ButtonLink>
        {p.status === 'approved' && p.canCancel && <Button tone="ghost" full icon={Prohibit} className="text-stop-text" onClick={() => setUndo(true)}>Take the approval back</Button>}
      </div>
      {flat.data && p.kind === 'move_in' && <p className="t-small text-ink-3">{whoIsThere(flat.data, p)}</p>}
      <RefuseSheet permit={no ? p : null} onClose={() => setNo(false)} />
      <RefuseSheet permit={undo ? p : null} undo onClose={() => setUndo(false)} />
      {/* The guard is asked the same: there is no way back, and the workers are at the gate tomorrow morning. */}
      <Confirm
        open={over}
        onClose={() => setOver(false)}
        tone="enamel"
        title={`Has ${p.unit} finished?`}
        body={p.toDay > istDay() ? `They have permission until ${fmtDate(p.toDay, { weekday: true })}. Say yes only if all the work is over, not just for today. Their code stops working.` : 'Their code stops working after this.'}
        yes="Yes, finished"
        busy={finish.busy}
        onYes={() => void finish.run({ permitId: p.id }).then(() => setOver(false))}
      />
    </div>
  )
}

const REFUSE = ['The lift is booked that day', 'Please choose a weekday', 'Tell us who will do the work', 'No drilling after 6 pm or on Sundays']
const UNDO = ['The lift is out of order', 'Water or power is off that day', 'The work is not what was agreed']
/** A no always comes with a reason, so that the family knows what to change. */
export function RefuseSheet({ permit, undo, onClose }: { permit: Permit | null; undo?: boolean; onClose: () => void }) {
  const api = useApi()
  const [why, setWhy] = useState('')
  const done = () => { setWhy(''); onClose() }
  const refuse = useAct(api.security.decidePermit.mutationOptions(), { touch: ['security'], done: 'They have been told, with your reason', onDone: done })
  const cancel = useAct(api.security.cancelPermit.mutationOptions(), { touch: ['security'], done: 'Taken back. The code no longer works.', onDone: done })
  const list = undo ? UNDO : REFUSE
  const busy = refuse.busy || cancel.busy
  return (
    <Sheet
      careful
      open={Boolean(permit)}
      onClose={onClose}
      title={undo ? 'Take the approval back?' : 'Say no, and why'}
      sub={permit ? `${permit.unit} sees exactly what you write.` : undefined}
      width={460}
      footer={<div className="grid grid-cols-2 gap-3"><Button tone="slab" onClick={onClose}>Go back</Button><Button tone="stop" busy={busy} disabled={why.trim().length < 3} onClick={() => permit && void (undo ? cancel.run({ permitId: permit.id, note: why.trim() }) : refuse.run({ permitId: permit.id, approve: false, note: why.trim() }))}>{undo ? 'Take it back' : 'Say no'}</Button></div>}
    >
      <Chips label="Usual reasons" value={why} onChange={setWhy} options={list.map((r) => ({ value: r, label: r }))} className="[&_button]:max-w-full [&_button]:whitespace-normal [&_button]:text-left" />
      <Field label="Your words" className="mt-4"><Textarea value={why} onChange={(e) => setWhy(e.target.value)} maxLength={200} rows={3} /></Field>
    </Sheet>
  )
}
