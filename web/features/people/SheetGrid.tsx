import { CaretDown, CheckCircle, Trash, WarningCircle } from '@phosphor-icons/react'
import { memo, useState, type KeyboardEvent } from 'react'
import { count } from '@shared/money'
import { cx } from '@/lib/cx'
import { Button } from '@/ui/Button'
import { Chips, Choice, Field, Select, Switch } from '@/ui/Form'
import { COLUMNS, columnWords, type Cells, type Column, type Editable, type Line, type Places } from './readSheet'
import { relationWords, type Relation } from './words'

export interface RowState {
  problem: string | null
  where: Editable | null
  readAs: string | null
}
const KEYS: Editable[] = ['flat', 'name', 'phone', 'relation']
const HEAD: Record<Editable, string> = { flat: 'Flat', name: 'Name', phone: 'Mobile', relation: 'They are' }
const MOST = 60

/** The sheet as we read it. Any cell can be changed, and each row says whether it can go. */
export function SheetGrid({ rows, states, onChange, onDrop }: { rows: Cells[]; states: RowState[]; onChange: (row: number, key: Editable, value: string) => void; onDrop: (row: number) => void }) {
  const wrong = states.filter((s) => s.problem).length
  const [only, setOnly] = useState<'all' | 'wrong'>('all')
  const [most, setMost] = useState(MOST)
  const list = rows.map((r, i) => ({ r, i })).filter(({ i }) => only === 'all' || !wrong || states[i]!.problem)
  return (
    <div>
      {wrong > 0 && wrong < rows.length && <Chips className="mb-3" label="Which rows" value={only} onChange={setOnly} options={[{ value: 'all', label: 'All rows', count: rows.length }, { value: 'wrong', label: 'Need a look', count: wrong }]} />}
      {/* `relative` keeps the words for screen readers inside the part that scrolls. Without it they make the whole page as wide as the sheet. */}
      <div className="card relative overflow-x-auto">
        <table className="w-full min-w-[58rem] table-fixed border-collapse text-[0.9375rem]">
          <colgroup><col className="w-12" /><col className="w-28" /><col /><col className="w-40" /><col className="w-32" /><col className="w-[30%]" /><col className="w-12" /></colgroup>
          <thead><tr className="t-small text-ink-3"><th className="py-2.5 font-[560]"><span className="sr-only">Row</span></th>{KEYS.map((k) => <th key={k} className="border-l border-line px-3 py-2.5 text-left font-[600]">{HEAD[k]}</th>)}<th className="border-l border-line px-3 py-2.5 text-left font-[600]">What we make of it</th><th><span className="sr-only">Leave out</span></th></tr></thead>
          <tbody>{list.slice(0, most).map(({ r, i }) => <GridRow key={r.line} row={r} i={i} state={states[i]!} onChange={onChange} onDrop={onDrop} />)}</tbody>
        </table>
        {list.length > most && <Button tone="ghost" full onClick={() => setMost(most + MOST)}>{`Show ${Math.min(MOST, list.length - most)} more of ${count(list.length)}`}</Button>}
      </div>
    </div>
  )
}

/** Enter and the arrow keys go down and up a column, as they do in the sheet it came from. */
function upAndDown(e: KeyboardEvent<HTMLInputElement>) {
  const step = e.key === 'Enter' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
  if (!step) return
  const column = [...e.currentTarget.closest('table')!.querySelectorAll<HTMLInputElement>(`[data-column="${e.currentTarget.dataset.column}"]`)]
  const to = column[column.indexOf(e.currentTarget) + step]
  if (!to) return
  e.preventDefault()
  to.focus()
}

const GridRow = memo(
  function GridRow({ row, i, state, onChange, onDrop }: { row: Cells; i: number; state: RowState; onChange: (row: number, key: Editable, value: string) => void; onDrop: (row: number) => void }) {
    const { problem, where, readAs } = state
    return (
      <tr className={cx('border-t border-line', problem && 'bg-bay-soft/60')}>
        <td className="text-center t-small text-ink-3 t-num">{row.line}</td>
        {KEYS.map((k) => (
          <td key={k} className="border-l border-line p-0">
            <input value={row[k]} data-column={k} onKeyDown={upAndDown} onChange={(e) => onChange(i, k, e.target.value)} aria-label={`${HEAD[k]}, row ${row.line}`} aria-invalid={where === k || undefined} autoComplete="off" spellCheck={false} className={cx('h-11 w-full bg-transparent px-3 text-[0.9375rem] outline-none focus:bg-card focus:shadow-[inset_0_0_0_2.5px_var(--enamel-text)]', k === 'phone' && 't-num', k === 'flat' && 'font-[680]', where === k && 'shadow-[inset_0_0_0_2px_var(--bay)]')} />
          </td>
        ))}
        <td className="border-l border-line px-3 py-1.5 t-label leading-snug">
          {problem ? <span className="flex items-start gap-1.5 text-bay-text"><WarningCircle size={18} weight="fill" className="mt-px shrink-0" aria-hidden />{problem}</span> : <span className="flex items-center gap-1.5 text-go-text"><CheckCircle size={18} weight="fill" className="shrink-0" aria-hidden />{readAs ? `Ready, read as ${readAs}` : 'Ready'}</span>}
        </td>
        <td><button type="button" onClick={() => onDrop(i)} aria-label={`Leave out row ${row.line}`} title="Leave this row out" className="grid size-11 place-items-center text-ink-3 hover:text-stop-text"><Trash size={17} weight="bold" /></button></td>
      </tr>
    )
  },
  (a, b) => a.row === b.row && a.i === b.i && a.state.problem === b.state.problem && a.state.where === b.state.where && a.state.readAs === b.state.readAs,
)

const letter = (i: number) => String.fromCharCode(65 + (i % 26))
/** Which column holds what. Shown by itself only when something could not be found. */
export function ColumnPicker({ raw, places, headed, everyoneIs, open, onOpen, onChange, locked }: { raw: Line[]; places: Places; headed: boolean; everyoneIs: Relation | null; open: boolean; onOpen: () => void; onChange: (next: Places, headed?: boolean, everyoneIs?: Relation | null) => void; locked: boolean }) {
  const width = Math.max(...raw.slice(0, 80).map((r) => r.cells.length))
  const sample = (i: number) => (headed ? raw[0]!.cells[i] : '') || raw.slice(headed ? 1 : 0).find((r) => r.cells[i])?.cells[i] || 'empty'
  const found = COLUMNS.filter((c) => places[c] !== null)
  const set = (c: Column, v: string) => onChange({ ...places, [c]: v === '' ? null : Number(v) })
  if (locked) return null
  return (
    <section className="card p-4">
      <button type="button" onClick={onOpen} aria-expanded={open} className="flex min-h-11 w-full items-center gap-3 text-left">
        <span className="min-w-0 flex-1">
          <span className="font-[660]">{count(raw.length - (headed ? 1 : 0))} rows read.</span>{' '}
          <span className="text-ink-2">{found.map((c) => `${columnWords[c]} from column ${letter(places[c]!)}`).join(', ')}.</span>
        </span>
        <span className="flex items-center gap-1 font-[640] text-enamel-text">Columns<CaretDown size={16} weight="bold" className={cx('transition-transform duration-150', open && 'rotate-180')} aria-hidden /></span>
      </button>
      {open && (
        <div className="mt-3 space-y-4 border-t border-line pt-4">
          <div className="grid gap-3 min-[600px]:grid-cols-3 min-[1000px]:grid-cols-5">
            {(['flat', 'tower', 'name', 'phone', 'relation'] as Column[]).map((c) => (
              <Field key={c} label={columnWords[c]} optional={c === 'tower' || c === 'phone'} error={places[c] === null && (c === 'flat' || c === 'name') ? 'Choose a column' : undefined}>
                <Select value={places[c] ?? ''} onChange={(e) => set(c, e.target.value)}>
                  <option value="">Not in the sheet</option>
                  {Array.from({ length: width }, (_, i) => <option key={i} value={i}>{`${letter(i)}: ${sample(i)}`.slice(0, 34)}</option>)}
                </Select>
              </Field>
            ))}
          </div>
          {places.relation === null && (
            <Field label="Everyone in this sheet is"><div className="max-w-md"><Choice<Relation> label="Everyone in this sheet is" columns={3} value={everyoneIs} onChange={(v) => onChange(places, headed, v)} options={(['owner', 'tenant', 'family'] as const).map((r) => ({ value: r, label: relationWords[r].en }))} /></div></Field>
          )}
          <div className="max-w-md"><Switch checked={headed} onChange={(v) => onChange(places, v)} label="The first row is headings" /></div>
        </div>
      )}
    </section>
  )
}
