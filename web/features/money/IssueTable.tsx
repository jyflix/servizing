import { CaretLeft, CaretRight, MagnifyingGlass, WarningCircle } from '@phosphor-icons/react'
import { useMemo, useState } from 'react'
import { count, rupees } from '@shared/money'
import { fmtMonth, addMonths } from '@shared/time'
import { cx } from '@/lib/cx'
import { useWide } from '@/lib/hooks'
import { useParam, useSearchBox } from '@/lib/nav'
import { Button } from '@/ui/Button'
import { Empty } from '@/ui/Feedback'
import { Chips, SearchInput } from '@/ui/Form'
import { Plate } from '@/ui/Plate'
import { Sheet } from '@/ui/Sheet'
import { Table, type Column } from '@/ui/Table'
import { useKept, useKeys } from './hooks'
import { Kbd } from './Kbd'
import { oddity, type Draft, type Odd, type Preview } from './oddities'
import { Walk } from './Walk'
import { lineBasis } from './words'

type Row = Draft & { odd: Odd; at: number }
type Show = 'all' | 'new' | 'odd' | 'extras' | 'sent'
const en = (s: string) => s

const columnsFor = (before: string): Column<Row>[] => [
  { key: 'unit', head: 'Flat', sort: (r) => r.at, cell: (r) => <Plate label={r.unit} size="s" />, phone: 'title' },
  {
    key: 'note', head: `Against ${before}`, sort: (r) => -r.odd.score,
    cell: (r) =>
      !r.isNew ? <span className="text-go-text">Sent, {r.number}</span> : r.odd.score > 0 ? <span className="flex items-start gap-2 font-[600]"><WarningCircle size={18} weight="fill" className="mt-px shrink-0 text-bay" aria-label="Look at this" />{r.odd.words}</span> : r.odd.words ? <span>{r.odd.words}</span> : <span className="text-ink-3">{r.lastPaise === null ? 'First bill' : r.changePaise ? rupees(r.changePaise, { sign: true }) : 'The same'}</span>,
  },
  { key: 'area', head: 'Area', align: 'right', sort: (r) => r.areaSqft, cell: (r) => <span className="whitespace-nowrap">{r.areaSqft ? `${count(r.areaSqft)} sq ft` : 'None'}</span>, phone: 'hide' },
  { key: 'last', head: before, align: 'right', sort: (r) => r.lastPaise, cell: (r) => <span className="text-ink-2">{r.lastPaise === null ? 'None' : rupees(r.lastPaise)}</span>, phone: 'hide' },
  { key: 'gst', head: 'GST', align: 'right', sort: (r) => r.gstPaise, cell: (r) => <span className="text-ink-2">{rupees(r.gstPaise)}</span>, phone: 'hide' },
  { key: 'total', head: 'This bill', align: 'right', sort: (r) => r.totalPaise, cell: (r) => <span className="font-[680] t-num">{rupees(r.totalPaise)}</span>, phone: 'end' },
]

/** Every flat's bill for the month: those still to be sent first, and of them the strange ones. A row opens the bill it would get, line by line. */
export function IssueTable({ plan }: { plan: Preview }) {
  const [asked, setShow] = useParam('show')
  const show = (asked as Show | null) ?? 'all'
  const { text: search, setText: setSearch } = useSearchBox()
  const [picked, setPicked] = useState<string | null>(null)
  const before = fmtMonth(addMonths(plan.month, -1)).split(' ')[0]!
  const rows = useMemo(() => {
    const had = plan.totals.lastMonthPaise > 0
    return plan.flats.map((f, at): Row => ({ ...f, at, odd: f.isNew ? oddity(f, before, had) : { score: 0, words: '' } })).sort((a, b) => Number(b.isNew) - Number(a.isNew) || b.odd.score - a.odd.score || a.at - b.at)
  }, [plan, before])
  const columns = useMemo(() => columnsFor(before), [before])
  const odd = rows.filter((r) => r.odd.score > 0).length
  const extras = rows.filter((r) => r.extras > 0).length
  const s = search.trim().toUpperCase().replace(/[\s-]/g, '')
  const shown = rows.filter((r) => (show === 'odd' ? r.odd.score > 0 : show === 'extras' ? r.extras > 0 : show === 'sent' ? !r.isNew : show === 'new' ? r.isNew : true) && (!s || r.unit.toUpperCase().replace('-', '').includes(s)))

  return (
    <section className="space-y-3.5">
      <div className="flex flex-wrap items-center gap-3">
        <Chips<Show>
          label="Which bills"
          value={show}
          onChange={(v) => setShow(v === 'all' ? null : v)}
          options={[
            { value: 'all', label: 'Every flat', count: rows.length },
            ...(plan.totals.alreadyIssued && plan.totals.newBills ? [{ value: 'new' as const, label: 'Not sent yet', count: plan.totals.newBills }] : []),
            ...(odd ? [{ value: 'odd' as const, label: 'Look at these', count: odd }] : []),
            ...(extras ? [{ value: 'extras' as const, label: 'With extra charges', count: extras }] : []),
            ...(plan.totals.alreadyIssued && plan.totals.newBills ? [{ value: 'sent' as const, label: 'Sent already', count: plan.totals.alreadyIssued }] : []),
          ]}
        />
        <SearchInput value={search} onChange={setSearch} placeholder="Find a flat" className="w-full sm:ml-auto sm:w-56" />
      </div>
      <Walk>
        <Table rows={shown} columns={columns} rowKey={(r) => r.unitId} onRow={(r) => setPicked(r.unitId)} selected={picked} empty={<div className="card"><Empty compact icon={MagnifyingGlass} title="No flat matches" /></div>} />
      </Walk>
      {plan.more && <p className="t-small text-ink-3">Only the first 2,000 flats are listed. All of them are billed.</p>}
      <DraftSheet rows={shown} picked={picked} onPick={setPicked} plan={plan} />
    </section>
  )
}

function DraftSheet({ rows, picked, onPick, plan }: { rows: Row[]; picked: string | null; onPick: (id: string | null) => void; plan: Preview }) {
  const wide = useWide()
  const at = rows.findIndex((r) => r.unitId === picked)
  const r = useKept(rows[at])
  const step = (d: number) => rows[at + d] && onPick(rows[at + d]!.unitId)
  // Reading through the odd ones is a job of its own: the arrows go to the next bill without closing this one.
  useKeys({ ArrowDown: () => step(1), ArrowUp: () => step(-1), ArrowRight: () => step(1), ArrowLeft: () => step(-1) }, { inSheet: true, on: picked !== null })
  return (
    <Sheet
      open={picked !== null && at >= 0}
      onClose={() => onPick(null)}
      kind="side"
      width={460}
      title={r && <span className="flex items-center gap-3"><Plate label={r.unit} size="l" />{r.isNew ? 'would get this' : 'has this'}</span>}
      sub={r && `${plan.title}. ${r.isNew ? 'Not sent yet.' : `Sent as ${r.number}.`}`}
      footer={
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
          <Button tone="slab" icon={wide ? undefined : CaretLeft} disabled={at <= 0} onClick={() => step(-1)}>Before<Kbd>←</Kbd></Button>
          <span className="min-w-16 text-center t-label text-ink-2 t-num">{at + 1} of {rows.length}</span>
          <Button tone="slab" after={wide ? undefined : CaretRight} disabled={at >= rows.length - 1} onClick={() => step(1)}>Next<Kbd>→</Kbd></Button>
        </div>
      }
    >
      {r && (
        <div className="space-y-5 pb-4">
          {r.odd.score > 0 && <p className="flex items-start gap-2.5 rounded-card bg-bay-soft p-4 font-[620] text-bay-text"><WarningCircle size={22} weight="fill" className="shrink-0" aria-hidden />{r.odd.words}</p>}
          <ul className="card ruled px-4">
            {r.lines.map((l) => <DraftLine key={l.key} what={l.label} how={lineBasis(l.basis, en)} sum={rupees(l.amountPaise)} />)}
            {r.gstPaise > 0 && <DraftLine what="GST" how="18% of what is taxed" sum={rupees(r.gstPaise)} />}
            <li className="flex items-baseline justify-between gap-4 py-3.5"><span className="t-heading">In all</span><span className="text-2xl t-figure t-num">{rupees(r.totalPaise)}</span></li>
          </ul>
          <dl className="space-y-2 px-1 t-label">
            <Pair k="Month before" v={r.lastPaise === null ? 'No bill' : rupees(r.lastPaise)} />
            {r.fromAdvancePaise > 0 && <Pair k="Comes out of their advance" v={rupees(r.fromAdvancePaise)} />}
            {r.fromAdvancePaise > 0 && <Pair k="Left for them to pay" v={rupees(r.totalPaise - r.fromAdvancePaise)} />}
            <Pair k="Who lives there" v={{ owner: 'The owner', tenant: 'A tenant', vacant: 'Nobody now' }[r.occupancy]} />
          </dl>
        </div>
      )}
    </Sheet>
  )
}
const Pair = ({ k, v }: { k: string; v: string }) => <div className="flex justify-between gap-4"><dt className="text-ink-3">{k}</dt><dd className={cx('m-0 font-[640] t-num')}>{v}</dd></div>
const DraftLine = ({ what, how, sum }: { what: string; how: string; sum: string }) => (
  <li className="flex items-start justify-between gap-4 py-3">
    <span className="min-w-0"><span className="block font-[600] leading-snug [overflow-wrap:anywhere]">{what}</span><span className="mt-0.5 block t-small text-ink-2">{how}</span></span>
    <span className="shrink-0 font-[640] t-num">{sum}</span>
  </li>
)
