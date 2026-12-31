import { FilePdf } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { useWords } from '@/lib/i18n'

interface Line {
  x: number
  y: number
  size: number
  bold: boolean
  text: string
}
const LINE = /BT \/F([12]) (\d+) Tf (\d+) (-?\d+) Td \(((?:\\.|[^\\)])*)\) Tj ET/g

/**
 * The demo page may not use the browser's own PDF reader, so it draws the sample papers itself: one page of plain text each,
 * as server/db/seed/pdf.ts writes them. A PDF somebody adds can only be named here.
 */
export default function Paper({ blob, title }: { blob: Blob; title: string }) {
  const { t } = useWords()
  const [lines, setLines] = useState<Line[] | null>(null)
  useEffect(() => {
    let on = true
    void blob.text().then((raw) => {
      if (on) setLines([...raw.matchAll(LINE)].map((m) => ({ bold: m[1] === '2', size: Number(m[2]), x: Number(m[3]), y: 842 - Number(m[4]), text: m[5]!.replace(/\\(.)/g, '$1') })))
    })
    return () => {
      on = false
    }
  }, [blob])
  if (!lines) return null
  if (!lines.length)
    return (
      <div className="grid min-h-72 place-items-center rounded-2xl bg-slab/60 p-8 text-center">
        <span>
          <FilePdf size={64} weight="duotone" className="mx-auto text-stop-text" aria-hidden />
          <span className="mt-3 block t-heading">{t('A PDF', 'एक PDF')}</span>
          <span className="mt-1 block text-ink-2 t-label">{t('This demo page cannot open it. The installed app can.', 'यह डेमो इसे नहीं खोल सकता। असली ऐप खोल देता है।')}</span>
        </span>
      </div>
    )
  return (
    <svg viewBox="0 0 595 842" role="img" aria-label={`${title}. ${lines.map((l) => l.text).join(' ')}`} className="block w-full rounded-lg bg-white shadow-[0_0_0_1px_var(--line),0_10px_24px_-14px_rgb(0_0_0/0.35)]">
      {lines.map((l, i) => (
        <text key={i} x={l.x} y={l.y} fontSize={l.size} fontWeight={l.bold ? 700 : 400} fill="#14201a" style={{ fontFamily: 'Helvetica, Arial, sans-serif' }}>{l.text}</text>
      ))}
    </svg>
  )
}
