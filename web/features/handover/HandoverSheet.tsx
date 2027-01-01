import { CalendarBlank, Check, NotePencil, PencilSimple, Wrench } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useRef, useState, type ReactNode } from 'react'
import { HANDOVER_STAGES } from '@shared/catalog'
import { count, plural } from '@shared/money'
import { addDays, fmtDate, fmtDayName, istDay } from '@shared/time'
import { OPEN_STATUSES } from '@shared/tickets'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { TicketRow } from '@/features/tickets/face'
import { ApiProvider, useAct, useApi, useScope } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useLeft } from '@/lib/hooks'
import { LiveRefresh } from '@/lib/live'
import { spring } from '@/motion/tokens'
import { Button, ButtonLink } from '@/ui/Button'
import { CallButton } from '@/ui/Call'
import { Await, Skeleton } from '@/ui/Feedback'
import { Chips, Field, Input, Textarea } from '@/ui/Form'
import { Tag } from '@/ui/Lamp'
import { Stamp } from '@/ui/Moments'
import { Plate } from '@/ui/Plate'
import { Sheet } from '@/ui/Sheet'
import { Rows } from '@/ui/Surface'
import { useTick } from './data'
import { Where } from './Family'
import { keysWords, lateBy, lateWords, stageTitle, stuckFor, type Handover } from './words'

const NOTE_MOST = 500

/** Everything about one flat on its way to its owner: the twelve steps with their dates, what was said, and what is still broken. */
export function HandoverSheet({ handover, onClose, onEdit, society }: { handover: Handover | null; onClose: () => void; onEdit: (h: Handover) => void; society: boolean }) {
  // Kept while the sheet slides away, so its words do not vanish first.
  const [kept, setKept] = useState(handover)
  if (handover && handover !== kept) setKept(handover)
  const h = kept
  return (
    <Sheet
      careful
      open={Boolean(handover)}
      onClose={onClose}
      kind="side"
      width={540}
      title={h && <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5"><Plate label={h.unit} /><span>{h.ownerName}</span></span>}
      sub={h && <span className="flex flex-wrap items-center gap-x-3">{society && <Where handover={h} />}<span>{h.completedOn ? `Finished on ${fmtDate(h.completedOn)}` : keysWords(h)}</span><span>{h.layout}, {count(h.areaSqft)} sq ft</span></span>}
    >
      {h && <Details key={h.id} handover={h} onEdit={() => onEdit(h)} />}
    </Sheet>
  )
}

function Details({ handover: h, onEdit }: { handover: Handover; onEdit: () => void }) {
  const stuck = stuckFor(h)
  return (
    <div className="space-y-7 pb-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <CallButton phone={h.ownerPhone} name={h.ownerName} full className="!w-auto flex-1 basis-44" />
        <Button tone="slab" icon={PencilSimple} onClick={onEdit} className="flex-1 basis-40">Date and owner</Button>
        {!h.ownerPhone && <p className="w-full t-small text-ink-2">No number for this family yet. Add it with the date and owner.</p>}
      </div>
      {h.stage === 'done' ? (
        <div className="flex items-center gap-5"><Stamp>Handed over</Stamp><p className="text-ink-2">All {h.total} steps are done.</p></div>
      ) : (
        <p className="text-lg leading-snug">
          <b className="font-[720] t-num">{h.done} of {h.total}</b> steps done. {stuck === null ? `${stageTitle(h.stage)}.` : <span className="font-[660] text-stop-text">{h.late === 1 ? 'One is behind' : `${h.late} are behind`}{stuck > 0 && `, ${h.late === 1 ? '' : 'the oldest '}by ${plural(stuck, 'day')}`}.</span>}
        </p>
      )}
      <Steps handover={h} />
      <Notes handover={h} />
      <Defects handover={h} />
    </div>
  )
}

/** The checklist. A tap opens the step to be dated; one more tap ticks it. */
function Steps({ handover: h }: { handover: Handover }) {
  const [open, setOpen] = useState<string | null>(null)
  return (
    <div className="space-y-5">
      {HANDOVER_STAGES.map((stage) => {
        const now = h.stage === stage.id
        return (
          <section key={stage.id}>
            <h3 className={cx('mb-1 flex items-baseline gap-2 t-label', now ? 'font-[700] text-ink' : 'text-ink-2')}>
              {stage.label}
              {now && <span className="t-small font-[600] text-enamel-text">now</span>}
            </h3>
            <ul className="ruled border-y border-line">
              {h.steps.filter((s) => s.stage === stage.id).map((s) => (
                <Step key={s.id} handover={h} step={s} open={open === s.id} onOpen={() => setOpen(open === s.id ? null : s.id)} onDone={() => setOpen(null)} />
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

function Step({ handover: h, step: s, open, onOpen, onDone }: { handover: Handover; step: Handover['steps'][number]; open: boolean; onOpen: () => void; onDone: () => void }) {
  const late = lateBy(h, s)
  const form = useRef<HTMLDivElement>(null)
  return (
    <li>
      <button type="button" aria-expanded={open} onClick={onOpen} className="flex min-h-[3.25rem] w-full items-center gap-3 py-2 text-left">
        <span className={cx('grid size-7 shrink-0 place-items-center rounded-full transition-colors duration-100', s.doneOn ? 'bg-go text-white' : late === null ? 'shadow-[inset_0_0_0_2px_var(--slab-2)]' : 'shadow-[inset_0_0_0_2px_var(--stop)]')}>
          <motion.span initial={false} animate={{ scale: s.doneOn ? 1 : 0 }} transition={spring.lively}><Check size={16} weight="bold" /></motion.span>
        </span>
        <span className={cx('min-w-0 flex-1 font-[560] leading-snug', s.doneOn && 'text-ink-2')}>{s.label}<span className="sr-only">{s.doneOn ? ', done' : ', not done'}</span></span>
        <span className={cx('shrink-0 t-small t-num', late === null ? 'text-ink-2' : 'font-[680] text-stop-text')}>{s.doneOn ? fmtDate(s.doneOn) : late === null ? '' : lateWords(late)}</span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          // Near the foot of the sheet it would open out of sight, with the button that matters at its very end.
          <motion.div ref={form} onAnimationComplete={() => form.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })} initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0, transition: { duration: 0.12 } }} transition={spring.calm} className="overflow-hidden">
            {s.doneOn ? <TakeBack handover={h} step={s} onDone={onDone} /> : <TickForm handover={h} step={s} onDone={onDone} />}
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  )
}

function TickForm({ handover: h, step: s, onDone }: { handover: Handover; step: Handover['steps'][number]; onDone: () => void }) {
  const { tick, busy } = useTick()
  const save = useSaveNote(h)
  const today = istDay()
  const [on, setOn] = useState(today)
  const [other, setOther] = useState(false)
  const [note, setNote] = useState('')
  const line = note.trim() && `${fmtDate(on)}, ${s.label}: ${note.trim()}`
  const full = [line, h.note].filter(Boolean).join('\n')
  const tooLong = Boolean(line) && full.length > NOTE_MOST
  const since = useLeft()
  const submit = async () => {
    const left = since()
    // The note first: if it cannot be kept, nothing has been ticked and nothing is lost.
    if (line && !(await save.run(full))) return
    if ((await tick(h, s, true, on)) && !left()) onDone()
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (!tooLong && on && on <= today) void submit() }} className="space-y-3 pb-4 pl-10 pt-1">
      <div className="flex flex-wrap items-center gap-2">
        <Chips label="Done on" value={other ? 'other' : on} onChange={(v) => { if (v === 'other') setOther(true); else { setOther(false); setOn(v) } }} options={[{ value: today, label: 'Today' }, { value: addDays(today, -1), label: 'Yesterday' }, { value: 'other', label: 'Another day', icon: CalendarBlank }]} />
        {other && <Input type="date" aria-label="Done on" max={today} value={on} onChange={(e) => setOn(e.target.value)} className="!w-44" />}
      </div>
      <Field label="Note" optional error={tooLong ? 'The notes for this flat are full. Shorten the older ones first.' : null}>
        <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} autoComplete="off" />
      </Field>
      <Button type="submit" tone="go" icon={Check} busy={busy || save.busy} disabled={tooLong || !on || on > today} full>Done on {on === today ? 'this day' : fmtDayName(on)}</Button>
    </form>
  )
}

function TakeBack({ handover: h, step: s, onDone }: { handover: Handover; step: Handover['steps'][number]; onDone: () => void }) {
  const { tick, busy, left } = useTick()
  return (
    <div className="flex flex-wrap items-center gap-3 pb-3 pl-10">
      <p className="flex-1 basis-40 t-label text-ink-2">Ticked for {fmtDate(s.doneOn!, { weekday: true })}.{s.id === 'keys' && ' The five years for defects are counted from here.'}</p>
      <Button size="s" tone="slab" busy={busy} onClick={() => void tick(h, s, false).then((ok) => ok && !left() && onDone())}>Not done after all</Button>
    </div>
  )
}

function useSaveNote(h: Handover, open = true) {
  const api = useApi()
  const act = useAct(api.org.saveHandover.mutationOptions(), { touch: ['org'], open })
  return { busy: act.busy, left: act.left, run: (note: string) => act.run({ id: h.id, unitId: h.unitId, ownerName: h.ownerName, ownerPhone: h.ownerPhone, possessionOn: h.possessionOn, note }) }
}

function Notes({ handover: h }: { handover: Handover }) {
  const [text, setText] = useState<string | null>(null)
  const save = useSaveNote(h, text !== null)
  if (text === null)
    return (
      <section>
        <div className="flex items-center justify-between">
          <h3 className="t-heading">Notes</h3>
          <Button size="s" tone="ghost" icon={NotePencil} onClick={() => setText(h.note)}>{h.note ? 'Change' : 'Write one'}</Button>
        </div>
        {h.note ? <p className="whitespace-pre-line leading-relaxed">{h.note}</p> : <p className="t-label text-ink-2">Nothing yet. What the family said on the phone belongs here.</p>}
      </section>
    )
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void save.run(text.trim()).then((ok) => ok && !save.left() && setText(null)) }}>
      <Field label="Notes" error={text.length > NOTE_MOST ? `${text.length - NOTE_MOST} letters too many.` : null}><Textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} autoFocus /></Field>
      <div className="grid grid-cols-2 gap-2.5"><Button tone="slab" onClick={() => setText(null)}>Leave it</Button><Button type="submit" busy={save.busy} disabled={text.length > NOTE_MOST}>Save</Button></div>
    </form>
  )
}

/** What is still broken in the flat. A family should not be given keys to a list of repairs. */
function Defects({ handover: h }: { handover: Handover }) {
  const me = useMe()
  const base = useBase()
  const scope = useScope()
  // Head office looking across societies asks inside the one this flat is in.
  const across = me.active.role === 'hq' && !scope
  const inside = across ? `/hq/society/${h.societyId}` : base
  const body = <DefectList unitId={h.unitId} unit={h.unit} inside={inside} canRaise={me.can('ticket.raise')} />
  return across ? <Inside societyId={h.societyId}>{body}</Inside> : body
}
const Inside = ({ societyId, children }: { societyId: string; children: ReactNode }) => (
  <ApiProvider societyId={societyId}>
    <LiveRefresh />
    {children}
  </ApiProvider>
)

function DefectList({ unitId, unit, inside, canRaise }: { unitId: string; unit: string; inside: string; canRaise: boolean }) {
  const api = useApi()
  const q = useQuery(api.tickets.list.queryOptions({ unitId, status: [...OPEN_STATUSES] }))
  return (
    <section>
      <div className="mb-2 flex min-h-10 items-center justify-between gap-3">
        <h3 className="t-heading">Still to fix {q.data && q.data.total > 0 && <span className="ml-1 font-[500] text-ink-3 t-num">{q.data.total}</span>}</h3>
        {canRaise && <ButtonLink to={`${inside}/complaints/new?unit=${unitId}`} size="s" tone="ghost" icon={Wrench}>Report something</ButtonLink>}
      </div>
      <Await query={q} skeleton={<Skeleton className="h-16" />} isEmpty={(d) => !d.items.length} empty={<p className="t-label text-ink-2">Nothing is open for {unit}.</p>}>
        {(d) => (
          <>
            <Rows>
              {[...d.items].sort((a, b) => Number(b.defect) - Number(a.defect)).slice(0, 8).map((t) => (
                <TicketRow key={t.id} ticket={t} to={`${inside}/complaints/${t.id}`} sub={t.defect ? <><Tag tone="bay">Ours to pay for</Tag> <span className="ml-1">{t.assignee ? `${t.assignee.name} has it` : 'Nobody has it yet'}</span></> : undefined} />
              ))}
            </Rows>
            {d.total > 8 && <p className="mt-2 t-small text-ink-2">And {d.total - 8} more, under Complaints.</p>}
          </>
        )}
      </Await>
    </section>
  )
}
