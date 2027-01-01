import { Check, X } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { fmtSpan } from '@shared/duty'
import { fmtPhone } from '@shared/format'
import { DAY, fmtDuration, HOUR } from '@shared/time'
import { useBase } from '@/app/base'
import { useAct, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { goto } from '@/lib/nav'
import { sound } from '@/lib/sound'
import { spring } from '@/motion/tokens'
import { Button, ButtonLink } from '@/ui/Button'
import { CallButton } from '@/ui/Call'
import { Chips, Field, Textarea } from '@/ui/Form'
import { Status } from '@/ui/Lamp'
import { Plate } from '@/ui/Plate'
import { Confirm, Sheet } from '@/ui/Sheet'
import { FlatCloseUp } from './FlatCloseUp'
import type { FacadeTower } from './Facade'
import type { FlatLine } from './Flats'
import type { Request } from './Requests'
import { claims, everyone, first, names, type Permit } from './words'

const english = (en: string) => en

/** What approving would change, said before it is done. `ask` marks the ones that move somebody else. */
function meaning(r: Request): { text: string; ask: boolean } {
  const who = first(r.name)
  const living = r.there.filter((p) => p.livesHere)
  const owner = r.there.find((p) => p.relation === 'owner')
  const tenants = living.filter((p) => p.relation === 'tenant')
  if (r.relation === 'tenant') {
    if (owner?.livesHere) return { text: `${owner.name}, the owner, is listed as living here. If you approve, ${who} takes over the gate and the owner keeps the bills.`, ask: true }
    if (tenants.length) return { text: `${everyone(tenants.map((p) => p.name), english)} already ${tenants.length === 1 ? 'rents' : 'rent'} it. Approve if they share the flat.`, ask: false }
    return { text: owner ? `It is vacant and belongs to ${owner.name}. Check with them, or ask for the rent agreement.` : 'It is vacant, and no owner is on record. Ask for the rent agreement.', ask: false }
  }
  if (r.relation === 'owner') return { text: owner ? `${owner.name} is the owner on record. Look at the papers before you add another.` : 'No owner is on record yet. Look at the possession letter or the last bill.', ask: false }
  if (!living.length) return { text: 'Nobody lives here yet, so there is no family to join. Ask if they own the flat or rent it.', ask: false }
  return { text: `${who} would answer the gate for ${names(living.map((p) => p.name), english)}. A quick call to them settles it.`, ask: false }
}

/** One person asking: who they say they are, who is there now, and the window that lights when you say yes. */
export function RequestCard({ request: r, tower, welcomed, pointed, moving, onWelcome }: { request: Request; tower: FacadeTower<FlatLine> | undefined; welcomed: boolean; pointed: boolean; moving?: Permit; onWelcome: (r: Request) => void }) {
  const api = useApi()
  const base = useBase()
  const card = useRef<HTMLElement>(null)
  const [no, setNo] = useState(false)
  const [sure, setSure] = useState(false)
  const decide = useAct(api.people.decideRequest.mutationOptions(), { touch: ['people', 'society'], feel: 'yes' })
  const living = r.there.filter((p) => p.livesHere)
  const away = r.there.filter((p) => !p.livesHere)
  const m = meaning(r)
  const homes = useMemo(() => new Set(tower?.flats.filter((f) => f.occupancy !== 'vacant').map((f) => `${f.floor}.${f.place}`)), [tower])
  const livedIn = useCallback((floor: number, place: number) => homes.has(`${floor}.${place}`), [homes])
  const at = tower?.flats.find((f) => f.id === r.unitId)
  useEffect(() => {
    if (pointed) card.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [pointed])

  // The buttons go away with the answer, and the focus would go with them. Whoever works down the list with the keyboard carries on
  // at the next card. Not at its button: a second press of Enter must not let somebody in.
  const goOn = () => {
    const here = card.current?.closest('li')
    const next = (here?.nextElementSibling ?? here?.previousElementSibling)?.querySelector<HTMLElement>('article') ?? card.current
    requestAnimationFrame(() => (document.activeElement === document.body || card.current?.contains(document.activeElement)) && next?.focus({ preventScroll: true }))
  }
  const approve = async () => {
    const out = await decide.run({ residentId: r.id, answer: 'approve' })
    setSure(false)
    if (!out) return
    onWelcome(r)
    if (decide.left()) return
    sound.yes()
    goOn()
  }
  return (
    <article ref={card} tabIndex={-1} className={cx('card grid grid-cols-[minmax(0,1fr)] overflow-hidden min-[760px]:grid-cols-[15.5rem_minmax(0,1fr)]', pointed && !welcomed && 'outline-[2.5px] outline-offset-2 outline-solid outline-enamel-text')} aria-label={`${r.name}, for ${r.unit}`}>
      <div className="relative h-44 min-[760px]:h-auto min-[760px]:min-h-[14.5rem]">
        {at && <FlatCloseUp tower={tower} floor={at.floor} place={at.place} lit={welcomed || living.length > 0} people={living.length + (welcomed ? 1 : 0)} livedIn={livedIn} className="absolute inset-0 size-full" />}
        <span className="absolute bottom-3 left-3"><Plate label={r.unit} size="l" /></span>
      </div>
      <div className="@container">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-4 p-5 @min-[33rem]:grid-cols-[minmax(0,1fr)_13rem]">
          <div className="min-w-0">
            <h2 className="t-title [overflow-wrap:anywhere]">{r.name}</h2>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-ink-2">
              <span>{claims[r.relation]}</span>
              {welcomed ? <Status tone="go">Approved</Status> : <Status tone={r.waitingMs > 2 * DAY ? 'stop' : r.waitingMs > DAY ? 'bay' : 'off'}>{r.waitingMs < HOUR / 60 ? 'Just asked' : `Waiting ${fmtDuration(r.waitingMs)}`}</Status>}
            </p>
            <dl className="mt-4 grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 gap-y-2.5 t-label">
              <dt className="text-ink-3">Mobile</dt>
              <dd className="m-0 select-all font-[600] t-num">{r.phone ? fmtPhone(r.phone) : 'Not given'}</dd>
              <dt className="text-ink-3">There now</dt>
              <dd className="m-0 font-[600]">{welcomed || living.length ? everyone([...living.map((p) => p.name), ...(welcomed ? [r.name] : [])], english) : 'Nobody, the flat is vacant'}{away.length > 0 && <span className="block font-[450] text-ink-2">{`Owner elsewhere: ${everyone(away.map((p) => p.name), english)}`}</span>}</dd>
              {moving && (
                <>
                  <dt className="text-ink-3">Permit</dt>
                  <dd className="m-0 font-[600]"><Link to={`${base}/permits?id=${moving.id}`} viewTransition onClick={() => goto('push')} className="text-enamel-text underline-offset-2 hover:underline">{`${moving.askedBy} has asked for moving in on ${fmtSpan(moving.fromDay, moving.toDay)}`}</Link></dd>
                </>
              )}
            </dl>
            <p className={cx('mt-4 border-l-[3px] border-slab-2 pl-3.5 t-label leading-snug text-ink-2 transition-opacity duration-150', welcomed && 'opacity-0')} aria-hidden={welcomed}>{m.text}</p>
          </div>
          <div className="flex flex-col justify-end gap-2.5" aria-live="polite">
            <AnimatePresence mode="wait" initial={false}>
              {welcomed ? (
                <motion.div key="yes" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring.lively, delay: 0.25 }} className="space-y-3">
                  <p className="flex items-center gap-2.5 t-heading text-go-text"><span className="grid size-8 shrink-0 place-items-center rounded-full bg-go text-white"><Check size={19} weight="bold" aria-hidden /></span>{first(r.name)} is home</p>
                  <ButtonLink to={`${base}/people/${r.unitId}`} tone="slab" full>{`Open ${r.unit}`}</ButtonLink>
                </motion.div>
              ) : (
                // Side by side where all three fit. Beside the words, and on the smallest phones, the answer most give has a line of its own.
                <motion.div key="ask" exit={{ opacity: 0, transition: { duration: 0.08 } }} className="grid grid-cols-[1fr_auto] gap-2.5 @min-[21rem]:@max-[33rem]:grid-cols-[auto_1fr_1fr]">
                  <span className="order-3 @min-[21rem]:@max-[33rem]:order-none"><CallButton phone={r.phone} name={r.name} className="!size-12" /></span>
                  <Button tone="slab" icon={X} disabled={decide.busy} className="order-2 whitespace-nowrap @max-[26rem]:!px-3 @min-[21rem]:@max-[33rem]:order-none" onClick={() => setNo(true)}>Say no</Button>
                  <Button tone="go" size="m" icon={Check} busy={decide.busy} className="order-1 col-span-2 min-h-14 whitespace-nowrap @max-[26rem]:!px-3 @min-[21rem]:@max-[33rem]:order-none @min-[21rem]:@max-[33rem]:col-span-1 @min-[21rem]:@max-[33rem]:min-h-0" onClick={() => (m.ask ? setSure(true) : void approve())}>Approve</Button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
      <Confirm open={sure} onClose={() => setSure(false)} tone="go" title={`Hand ${r.unit} to ${first(r.name)}?`} body={`${m.text} The owner's family is shown as living elsewhere. You can change this on the flat's page.`} yes="Approve" busy={decide.busy} onYes={() => void approve()} />
      <SayNo open={no} onClose={() => setNo(false)} onDone={goOn} request={r} />
    </article>
  )
}

function SayNo({ open, onClose, onDone, request: r }: { open: boolean; onClose: () => void; onDone: () => void; request: Request }) {
  const api = useApi()
  const [why, setWhy] = useState('')
  const decide = useAct(api.people.decideRequest.mutationOptions(), { touch: ['people', 'society'], done: `${first(r.name)} has been told why`, onDone: () => { onClose(); onDone() } })
  const owner = r.there.find((p) => p.relation === 'owner')
  const reasons = [
    owner && r.relation !== 'owner' ? `${owner.name} has not confirmed this` : null,
    'Please check the flat number',
    r.relation === 'tenant' ? 'Please bring the rent agreement to the office' : r.relation === 'owner' ? 'Please bring the possession letter to the office' : 'Please ask your family to add you from their app',
    'You are already listed under another number',
  ].filter((x): x is string => Boolean(x))
  return (
    <Sheet
      careful
      open={open}
      onClose={onClose}
      title={`Say no to ${first(r.name)}`}
      sub="They see exactly what you write, and can ask again."
      width={480}
      footer={<div className="grid grid-cols-2 gap-3"><Button tone="slab" onClick={onClose}>Go back</Button><Button tone="stop" busy={decide.busy} disabled={why.trim().length < 3} onClick={() => void decide.run({ residentId: r.id, answer: 'reject', reason: why.trim() })}>Say no</Button></div>}
    >
      <Chips label="Usual reasons" value={why} onChange={setWhy} options={reasons.map((x) => ({ value: x, label: x }))} className="[&_button]:max-w-full [&_button]:whitespace-normal [&_button]:py-2 [&_button]:text-left" />
      <Field label="Your words" className="mt-4"><Textarea value={why} onChange={(e) => setWhy(e.target.value)} maxLength={200} /></Field>
    </Sheet>
  )
}
