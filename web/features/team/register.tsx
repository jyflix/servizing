import { useEffect, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { roleInfo } from '@shared/roles'
import { fmtMonth, fmtWeekday, istDay } from '@shared/time'
import { useSociety } from '@/app/me'
import { download } from '@/lib/download'
import type { MonthView } from './marks'
import { MARKS, markFace } from './words'

const quote = (v: string | number) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v))
const hours = (minutes: number) => Math.round(minutes / 6) / 10
type Totals = MonthView['people'][number]['totals']
const totalOf = (t: Totals) => ({ present: t.present, late: t.late, half_day: t.halfDay, leave: t.leave, absent: t.absent, week_off: t.weekOff })

/** The month as a spreadsheet: one row for each person, one column for each day, and the totals a pay clerk needs. */
export function downloadMonth(m: MonthView, code: string): void {
  const head = ['Name', 'Title', 'Role', ...m.days.map((d) => d.slice(8)), ...MARKS.map((s) => markFace[s].en), 'Hours']
  const rows = m.people.map((p) => {
    const n = totalOf(p.totals)
    return [p.name, p.title, roleInfo[p.role].label, ...p.cells.map((c) => (c.status ? markFace[c.status].letter : '')), ...MARKS.map((s) => n[s]), hours(p.totals.minutes)]
  })
  download(`${code}-attendance-${m.month}.csv`, [head, ...rows].map((r) => r.map(quote).join(',')).join('\r\n'))
}

/** Whenever this page is printed, from its button or from the browser, the paper gets the register and nothing else. */
export function usePrintMonth(m: MonthView | undefined) {
  const [on, setOn] = useState(false)
  useEffect(() => {
    // The browser takes its picture as soon as this returns, so the sheet has to be there by then.
    const before = () => flushSync(() => setOn(true))
    const after = () => setOn(false)
    window.addEventListener('beforeprint', before)
    window.addEventListener('afterprint', after)
    return () => {
      window.removeEventListener('beforeprint', before)
      window.removeEventListener('afterprint', after)
    }
  }, [])
  return on && m ? createPortal(<Sheet month={m} />, document.body) : null
}

/** The register on paper: letters rather than colours, and a line to sign on. */
function Sheet({ month: m }: { month: MonthView }) {
  const society = useSociety()
  const today = istDay()
  const edge = 'border border-[#8a948d]'
  return (
    <div className="print-only bg-white text-black">
      <style>{'@page{size:A4 landscape;margin:9mm}@media screen{.print-only{display:none}}@media print{body>*:not(.print-only){display:none!important}}'}</style>
      <div className="flex items-end justify-between pb-2">
        <p className="text-[15pt] font-[760]">Attendance, {fmtMonth(m.month)}</p>
        <p className="text-[9pt]">{society.name}, {society.city}</p>
      </div>
      <table className="w-full table-fixed border-collapse text-[7pt] leading-tight">
        <thead>
          <tr>
            <th className={`${edge} w-[34mm] px-1 py-0.5 text-left`}>Name</th>
            {m.days.map((d) => <th key={d} className={`${edge} py-0.5 font-[600]`}>{fmtWeekday(d, false).slice(0, 1)}<br />{Number(d.slice(8))}</th>)}
            {MARKS.map((s) => <th key={s} className={`${edge} w-[7mm] py-0.5`}>{markFace[s].letter}</th>)}
            <th className={`${edge} w-[9mm] py-0.5`}>Hours</th>
          </tr>
        </thead>
        <tbody>
          {m.people.map((p) => {
            const n = totalOf(p.totals)
            return (
              <tr key={p.userId} className="break-inside-avoid">
                <td className={`${edge} px-1 py-[1.1mm]`}><b>{p.name}</b><br />{p.title}</td>
                {p.cells.map((c) => <td key={c.day} className={`${edge} text-center`}>{c.status ? markFace[c.status].letter : c.day < today ? '–' : ''}</td>)}
                {MARKS.map((s) => <td key={s} className={`${edge} text-center font-[600]`}>{n[s] || ''}</td>)}
                <td className={`${edge} text-center font-[600]`}>{hours(p.totals.minutes) || ''}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <div className="flex items-end justify-between pt-3 text-[8pt]">
        <p>{MARKS.map((s) => `${markFace[s].letter} ${markFace[s].en.toLowerCase()}`).join(', ')}, – not written down</p>
        <p className="w-[60mm] border-t border-black pt-1">Checked by</p>
      </div>
    </div>
  )
}
