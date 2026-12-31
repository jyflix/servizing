import { ArrowDown, ArrowUp } from '@phosphor-icons/react'
import { useMemo, useState, type ReactNode } from 'react'
import { cx } from '@/lib/cx'
import { useWide } from '@/lib/hooks'

export interface Column<T> {
  key: string
  head: string
  cell: (row: T) => ReactNode
  /** Makes the column sortable. */
  sort?: (row: T) => string | number | null
  align?: 'left' | 'right'
  width?: string
  /** On phones each row becomes a card. `title` leads it, `end` sits at the right, `hide` leaves it out. */
  phone?: 'title' | 'end' | 'hide'
}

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

/**
 * A table on a desk, cards on a phone. Rows open on click and with the keyboard. It sorts what it was given; a list that comes in
 * parts has to be sorted by whoever fetches it, who then says in which `order` it is and hears `onOrder`.
 */
export function Table<T>({ rows, columns, rowKey, onRow, initialSort, empty, limit = 60, selected, order, onOrder }: { rows: T[]; columns: Column<T>[]; rowKey: (row: T) => string; onRow?: (row: T) => void; initialSort?: Order; order?: Order; onOrder?: (next: Order) => void; empty?: ReactNode; limit?: number; selected?: string | null }) {
  const wide = useWide()
  const [own, setOwn] = useState(initialSort)
  const sort = onOrder ? order : own
  const setSort = onOrder ?? setOwn
  const [shown, setShown] = useState(limit)
  const sorted = useMemo(() => (onOrder ? rows : inOrder(rows, columns, own)), [rows, columns, own, onOrder])
  if (!rows.length) return <>{empty}</>
  const page = sorted.slice(0, shown)
  const more = sorted.length > shown && (
    <button type="button" className="w-full py-4 text-center font-[640] text-enamel-text hover:bg-slab/50" onClick={() => setShown(shown + limit)}>
      Show {Math.min(limit, sorted.length - shown)} more of {sorted.length}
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
    <div className="card overflow-x-auto">
      <table className="w-full border-collapse text-[0.9375rem]">
        <thead>
          <tr>
            {columns.map((c) => {
              const on = sort?.key === c.key
              return (
                <th key={c.key} style={{ width: c.width }} aria-sort={on ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined} className={cx('whitespace-nowrap px-4 py-3 t-small font-[600] text-ink-3 first:pl-5 last:pr-5', c.align === 'right' ? 'text-right' : 'text-left')}>
                  {c.sort ? (
                    <button type="button" onClick={() => setSort(on ? { key: c.key, dir: sort.dir === 1 ? -1 : 1 } : { key: c.key, dir: c.align === 'right' ? -1 : 1 })} className={cx('inline-flex items-center gap-1 rounded-md hover:text-ink', on && 'text-ink')}>
                      {c.head}
                      {on && (sort.dir === 1 ? <ArrowUp size={12} weight="bold" /> : <ArrowDown size={12} weight="bold" />)}
                    </button>
                  ) : (
                    c.head
                  )}
                </th>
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
                onKeyDown={onRow ? (e) => e.key === 'Enter' && onRow(r) : undefined}
                className={cx('border-t border-line', onRow && 'cursor-pointer hover:bg-slab/45 focus-visible:bg-slab/60', selected === key && 'bg-enamel-soft hover:bg-enamel-soft')}
              >
                {columns.map((c) => (
                  <td key={c.key} className={cx('px-4 py-3 align-middle first:pl-5 last:pr-5', c.align === 'right' && 'text-right t-num')}>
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
