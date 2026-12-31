import { CheckCircle, Plus, Truck } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { fmtSpan } from '@shared/duty'
import { rupees } from '@shared/money'
import { PERMIT_KINDS, type PermitKind } from '@shared/security'
import { istDay } from '@shared/time'
import { TopActions } from '@/app/Shell'
import { FlatPicker } from '@/features/gate/FlatPicker'
import { useAct, useApi, useApiClient, usePages } from '@/lib/api'
import { useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { useParam } from '@/lib/nav'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { CallButton } from '@/ui/Call'
import { Await, Empty, Skeleton, SkeletonRows } from '@/ui/Feedback'
import { Choice, Field } from '@/ui/Form'
import { Status } from '@/ui/Lamp'
import { Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { Sheet } from '@/ui/Sheet'
import { Row, Rows, Section, Tile } from '@/ui/Surface'
import { Fortnight } from './Fortnight'
import { PermitForm } from './PermitForm'
import { PermitPanel, RefuseSheet, sameLift } from './PermitPanel'
import { crewLine, DayLeaf } from './PermitSlip'
import { low, permitFace, permitState, type Permit } from './words'

const waiting = (p: Permit) => p.canDecide
/** Who is moving, who is hammering, what is leaving. First what needs an answer, then today, then the fortnight on one sheet. */
export function PermitDesk() {
  const api = useApi()
  const client = useApiClient()
  const wide = useWide()
  const today = istDay()
  const [id, setId] = useParam('id')
  const [asking, setAsking] = useState(false)
  const open = useQuery(api.security.permits.queryOptions({ only: 'open' }))
  const past = usePages('security', 'permits', { only: 'all' }, (before) => client.security.permits.query({ only: 'all', before }), (p) => p.createdAt)
  const items = open.data?.items ?? []
  const picked = id ? (items.find((p) => p.id === id) ?? past.items.find((p) => p.id === id) ?? null) : null
  const old = past.items.filter((p) => !items.some((o) => o.id === p.id))
  return (
    <Page title="Moving and works" wide actions={<><Button icon={Plus} size={wide ? 'm' : 's'} className="min-h-11" onClick={() => setAsking(true)}>{wide ? 'Write a permit' : 'New'}</Button><TopActions /></>}>
      <Await query={open} skeleton={<div className="space-y-6"><Skeleton className="h-52 rounded-card" /><SkeletonRows /></div>}>
        {({ items: list }) => {
          const toDecide = list.filter(waiting)
          const now = list.filter((p) => p.status === 'approved' && p.fromDay <= today)
          return (
            <>
              <div className="grid items-start gap-6 min-[1100px]:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
                <Section title="Waiting for your answer" count={toDecide.length || undefined}>
                  {toDecide.length ? (
                    <ul className="space-y-3">
                      <AnimatePresence initial={false} mode="popLayout">
                        {toDecide.map((p) => (
                          <motion.li key={p.id} layout="position" exit={{ opacity: 0, x: 60, transition: { duration: 0.16 } }} initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} transition={spring.calm}>
                            <Decide permit={p} all={list} onOpen={() => setId(p.id)} />
                          </motion.li>
                        ))}
                      </AnimatePresence>
                    </ul>
                  ) : (
                    <p className="card flex items-center gap-3 p-5 text-ink-2"><CheckCircle size={26} weight="duotone" className="shrink-0 text-go-text" aria-hidden />Every request has been answered.</p>
                  )}
                </Section>
                <Section title="Today" count={now.length || undefined}>
                  {now.length ? <Rows>{now.map((p) => <NowRow key={p.id} permit={p} onOpen={() => setId(p.id)} />)}</Rows> : <p className="card p-5 text-ink-2">Nobody is moving, and no work is booked for today.</p>}
                </Section>
              </div>
              {list.length > 0 && <Section title="The next two weeks"><Fortnight permits={list} onPick={(p) => setId(p.id)} /></Section>}
            </>
          )
        }}
      </Await>
      <Section title="Earlier">
        <Await query={past.query} isEmpty={() => !old.length} empty={<Empty compact icon={Truck} title="Nothing earlier">Finished, refused and cancelled permits are kept here.</Empty>}>
          {() => (
            <div className="space-y-3">
              <Rows>
                {old.map((p) => {
                  const s = permitState(p)
                  return <Row key={p.id} lead={<Plate label={p.unit} />} title={permitFace[p.kind].en} sub={[fmtSpan(p.fromDay, p.toDay), p.contractor].filter(Boolean).join(' · ')} end={<Status tone={s.tone} bare>{s.en}</Status>} onClick={() => setId(p.id)} />
                })}
              </Rows>
              {past.more && <Button tone="slab" full busy={past.loadingMore} onClick={past.loadMore}>Show older</Button>}
            </div>
          )}
        </Await>
      </Section>
      <PermitPanel permit={picked} all={items} missing={Boolean(id) && !picked && open.isSuccess && past.query.isSuccess} onClose={() => setId(null)} />
      <WriteSheet open={asking} onClose={() => setAsking(false)} all={items} />
    </Page>
  )
}

/** Everything needed to say yes or no, without opening anything. */
function Decide({ permit: p, all, onOpen }: { permit: Permit; all: Permit[]; onOpen: () => void }) {
  const api = useApi()
  const { t, ago } = useWords()
  const [no, setNo] = useState(false)
  const yes = useAct(api.security.decidePermit.mutationOptions(), { touch: ['security'], feel: 'yes', done: `Approved. ${p.unit} has the code.` })
  const face = permitFace[p.kind]
  const clash = sameLift(p, all)
  return (
    <article className="card p-4">
      <div className="flex flex-wrap items-start gap-x-5 gap-y-4">
        <div className="flex gap-1.5"><DayLeaf day={p.fromDay} />{p.toDay !== p.fromDay && <DayLeaf day={p.toDay} />}</div>
        <div className="min-w-0 flex-1 basis-60">
          <button type="button" onClick={onOpen} className="flex flex-wrap items-center gap-2.5 rounded-lg text-left hover:underline">
            <Plate label={p.unit} />
            <span className="t-heading">{face.en}</span>
          </button>
          <p className="mt-1.5 t-label text-ink-2">{`${p.askedBy} asked ${low(ago(p.createdAt))}.`}{crewLine(p, t) && ` ${crewLine(p, t)}.`}</p>
          {p.detail && <p className="mt-1.5 line-clamp-2 t-label [overflow-wrap:anywhere]">{p.detail}</p>}
          {clash && <p className="mt-2 t-label text-bay-text">{clash}</p>}
          {Boolean(p.duesPaise) && <p className="mt-2 t-label text-ink-2">{rupees(p.duesPaise!)} is unpaid. It stays on their bill and is no reason to refuse.</p>}
        </div>
        <div className="flex w-full gap-2.5 min-[560px]:w-auto min-[560px]:flex-col">
          <Button tone="go" className="flex-1" busy={yes.busy} onClick={() => void yes.run({ permitId: p.id, approve: true })}>Approve</Button>
          <Button tone="slab" className="flex-1" onClick={() => setNo(true)}>Say no</Button>
        </div>
      </div>
      <RefuseSheet permit={no ? p : null} onClose={() => setNo(false)} />
    </article>
  )
}

function NowRow({ permit: p, onOpen }: { permit: Permit; onOpen: () => void }) {
  const { t } = useWords()
  const face = permitFace[p.kind]
  return (
    <li className="flex items-center gap-1 pr-3">
      <button type="button" onClick={onOpen} className="flex min-h-16 min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left hover:bg-slab/50 active:bg-slab">
        <Tile icon={face.icon} tone="go" />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2 font-[620]"><Plate label={p.unit} size="s" />{face.en}</span>
          <span className="mt-1 block t-small text-ink-2 [overflow-wrap:anywhere]">{[crewLine(p, t), p.toDay > istDay() ? `until ${fmtSpan(p.toDay, p.toDay)}` : 'last day today'].filter(Boolean).join(' · ')}</span>
        </span>
      </button>
      <CallButton phone={p.contractorPhone} name={p.contractor || 'the contractor'} />
    </li>
  )
}

/** For families who phone or walk in. */
function WriteSheet({ open, onClose, all }: { open: boolean; onClose: () => void; all: Permit[] }) {
  return (
    <Sheet open={open} onClose={onClose} title="Write a permit" sub="For a family that phoned or came by" width={560}>
      <Write onDone={onClose} all={all} />
    </Sheet>
  )
}
function Write({ onDone, all }: { onDone: () => void; all: Permit[] }) {
  const wide = useWide()
  const [flat, setFlat] = useState<{ id: string; label: string } | null>(null)
  const [kind, setKind] = useState<PermitKind | null>(null)
  return (
    <div className="space-y-5 pb-2">
      <Choice<PermitKind> label="What for" columns={wide ? 4 : 2} value={kind} onChange={setKind} options={(Object.keys(PERMIT_KINDS) as PermitKind[]).map((k) => ({ value: k, label: permitFace[k].en, icon: permitFace[k].icon }))} />
      {flat ? (
        <div className="flex items-center gap-3"><Plate label={flat.label} size="l" /><Button size="s" tone="ghost" onClick={() => setFlat(null)}>Another flat</Button></div>
      ) : (
        <Field label="Which flat"><FlatPicker picked={[]} onPick={(f) => setFlat({ id: f.id, label: f.label })} /></Field>
      )}
      {flat && kind && <PermitForm key={kind} kind={kind} flats={[flat]} onDone={onDone} office={all} />}
    </div>
  )
}
