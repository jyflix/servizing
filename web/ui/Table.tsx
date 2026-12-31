import { ArrowDown, ArrowUp } from '@phosphor-icons/react'
import { useCallback, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useAsLeft } from '@/app/asLeft'
import { cx } from '@/lib/cx'
import { useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'

export interface Column<T> {
  key: string
  head: string
  cell: (row: T) => ReactNode
  /** Makes the column sortable. */
  sort?: (row: T) => string | number | null
  align?: 'left' | 'right'
  width?: string
  /**
   * Left out when the table has less than this many rem to itself: 46 is a tablet lying down, 60 a laptop with the page zoomed in.
   * For what can be spared, because the page behind the row says it too.
   */
  room?: keyof typeof ROOM
  /** On phones each row becomes a card. `title` leads it, `end` sits at the right, `hide` leaves it out. */
  phone?: 'title' | 'end' | 'hide'
}

const ROOM = { 46: '@max-[46rem]:hidden', 60: '@max-[60rem]:hidden' } as const

export interface Order {
  key: string
  dir: 1 | -1
}

/** Whatever has no value comes last, whichever way the rest runs. */
function inOrder<T>(rows: T[], columns: Column<T>[], order: Order | undefined): T[] {
  const by = columns.find((c) => c.key === order?.key)?.sort
  if (!by || !order) return rows
  return [...rows].sort((a, b) => {
    const [x, y] = [by(a), by(b)]
    if (x === y) return 0
    if (x === null) return 1
    if (y === null) return -1
    return (x < y ? -1 : 1) * order.dir
  })
}

/** Up and down arrows go from row to row, as they do in a spreadsheet. */
function walk(e: KeyboardEvent<HTMLElement>): void {
  const rows = [...e.currentTarget.parentElement!.querySelectorAll<HTMLElement>('tr[tabindex]')]
  const at = rows.indexOf(e.target as HTMLElement)
  const to = at < 0 ? undefined : { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[e.key]
  if (to === undefined || !rows[to]) return
  e.preventDefault()
  rows[to]!.focus()
}

/**
 * Whether the table is as wide as its box. Then its head can stay in sight while the rows run under it; a table that has to be
 * scrolled sideways takes its head along.
 */
function useFits() {
  const [fits, setFits] = useState(true)
  const ref = useCallback((table: HTMLTableElement | null) => {
    const box = table?.parentElement
    if (!table || !box) return
    const measure = () => setFits(table.offsetWidth <= box.clientWidth + 1)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(table)
    ro.observe(box)
    return () => ro.disconnect()
  }, [])
  return [ref, fits] as const
}

/** On a desk the second press shows the rest. More rows than this at once would make the page slow to answer. */
const REST = 400

/**
 * A table on a desk, cards on a phone. Rows open on click and with the keyboard. It sorts what it was given; a list that comes in
 * parts has to be sorted by whoever fetches it, who then says in which `order` it is and hears `onOrder`. How it was sorted and how
 * far it was opened up are still so when somebody comes back from one of its rows.
 */
export function Table<T>({ rows, columns, rowKey, onRow, initialSort, empty, limit = 60, selected, order, onOrder }: { rows: T[]; columns: Column<T>[]; rowKey: (row: T) => string; onRow?: (row: T) => void; initialSort?: Order; order?: Order; onOrder?: (next: Order) => void; empty?: ReactNode; limit?: number; selected?: string | null }) {
  const wide = useWide()
  const { t } = useWords()
  const [table, fits] = useFits()
  const name = `table ${columns.map((c) => c.key).join(' ')}`
  const [own, setOwn] = useAsLeft(`${name} order`, initialSort)
  const sort = onOrder ? order : own
  const setSort = onOrder ?? setOwn
  const [opened, setOpened] = useAsLeft(`${name} rows`, limit)
  // A list that comes in parts grows, and what has just been fetched is there to be seen.
  const shown = Math.max(opened, limit)
  const sorted = useMemo(() => (onOrder ? rows : inOrder(rows, columns, own)), [rows, columns, own, onOrder])
  if (!rows.length) return <>{empty}</>
  const page = sorted.slice(0, shown)
  const left = sorted.length - shown
  const step = wide && left <= REST ? left : Math.min(limit, left)
  const more = left > 0 && (
    <button type="button" className="w-full py-4 text-center font-[640] text-enamel-text hover:bg-slab/50" onClick={() => setOpened(shown + step)}>
      {step === left ? t(`Show all ${sorted.length}`, `सभी ${sorted.length} दिखाएं`) : t(`Show ${step} more of ${sorted.length}`, `${sorted.length} में से ${step} और दिखाएं`)}
    </button>
  )

  if (!wide) {
    const title = columns.find((c) => c.phone === 'title') ?? columns[0]!
    const end = columns.find((c) => c.phone === 'end')
    const rest = columns.filter((c) => c !== title && c !== end && c.phone !== 'hide')
    return (
      <div className="card ruled overflow-clip">
        {page.map((r) => {
          const body = (
            <>
              <span className="flex items-start justify-between gap-3">
                <span className="min-w-0 font-[640]">{title.cell(r)}</span>
                {end && <span className="shrink-0 text-right font-[640]">{end.cell(r)}</span>}
              </span>
              <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 t-small text-ink-2">
                {rest.map((c) => (
                  <span key={c.key}>{c.cell(r)}</span>
                ))}
              </span>
            </>
          )
          return onRow ? (
            <button key={rowKey(r)} type="button" onClick={() => onRow(r)} className="block w-full px-4 py-3.5 text-left active:bg-slab">
              {body}
            </button>
          ) : (
            <div key={rowKey(r)} className="px-4 py-3.5">
              {body}
            </div>
          )
        })}
        {more}
      </div>
    )
  }
  return (
    // The line round the card is drawn once more on top, because a head that stays in sight has to cover what runs under it.
    <div className={cx('card @container', fits ? 'relative overflow-clip after:pointer-events-none after:absolute after:inset-0 after:z-[11] after:rounded-[inherit] after:shadow-[inset_0_0_0_1px_var(--line)]' : 'overflow-x-auto')}>
      <table ref={table} className="w-full border-collapse text-[0.9375rem]">
        <thead>
          <tr>
            {columns.map((c) => {
              const on = sort?.key === c.key
              // Over a column of buttons there is nothing to name.
              const Head = c.head ? 'th' : 'td'
              return (
                <Head key={c.key} style={{ width: c.width }} aria-sort={on ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined} className={cx('px-3 py-3 align-bottom t-small @min-[46rem]:whitespace-nowrap font-[600] text-ink-3 first:pl-4 last:pr-4 @min-[46rem]:px-4 @min-[46rem]:first:pl-5 @min-[46rem]:last:pr-5', c.room && ROOM[c.room], fits && 'sticky top-[calc(4rem+var(--strip,0px))] z-10 bg-card shadow-[inset_0_-1px_0_var(--line)] print:static', c.align === 'right' ? 'text-right' : 'text-left')}>
                  {c.sort ? (
                    <button type="button" onClick={() => setSort(on ? { key: c.key, dir: sort.dir === 1 ? -1 : 1 } : { key: c.key, dir: c.align === 'right' ? -1 : 1 })} className={cx('inline-flex items-center gap-1 rounded-md text-left hover:text-ink', on && 'text-ink')}>
                      {c.head}
                      {on && (sort.dir === 1 ? <ArrowUp size={12} weight="bold" /> : <ArrowDown size={12} weight="bold" />)}
                    </button>
                  ) : (
                    c.head
                  )}
                </Head>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {page.map((r) => {
            const key = rowKey(r)
            return (
              <tr
                key={key}
                tabIndex={onRow ? 0 : undefined}
                onClick={onRow ? () => onRow(r) : undefined}
                onKeyDown={onRow ? (e) => (e.key === 'Enter' ? onRow(r) : walk(e)) : undefined}
                className={cx('border-t border-line', onRow && 'cursor-pointer hover:bg-slab/45 focus-visible:bg-slab/60', selected === key && 'bg-enamel-soft hover:bg-enamel-soft')}
              >
                {columns.map((c) => (
                  <td key={c.key} className={cx('px-3 py-3 align-middle first:pl-4 last:pr-4 @min-[46rem]:px-4 @min-[46rem]:first:pl-5 @min-[46rem]:last:pr-5', c.room && ROOM[c.room], c.align === 'right' && 'text-right t-num')}>
                    {c.cell(r)}
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
      {more}
    </div>
  )
}
