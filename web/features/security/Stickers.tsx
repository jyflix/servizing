import { Printer } from '@phosphor-icons/react'
import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useSociety } from '@/app/me'
import { print } from '@/lib/download'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { Button } from '@/ui/Button'
import { Qr } from '@/ui/Qr'
import { Sheet } from '@/ui/Sheet'
import type { Point } from './Points'

const PER_PAGE = 6
const pagesOf = (points: Point[]) => Array.from({ length: Math.ceil(points.length / PER_PAGE) }, (_, i) => points.slice(i * PER_PAGE, (i + 1) * PER_PAGE))
/** Easier to read out and to type: `CP-8F3K 2M9Q`. */
const spaced = (code: string) => (code.length === 11 ? `${code.slice(0, 7)} ${code.slice(7)}` : code)

/** What will come out of the printer, small, with the button that sends it there. */
export function PrintSheet({ points, onClose }: { points: Point[] | null; onClose: () => void }) {
  const { t } = useWords()
  const [kept, setKept] = useState(points)
  if (points && points !== kept) setKept(points)
  const n = kept?.length ?? 0
  return (
    <Sheet
      open={Boolean(points)}
      onClose={onClose}
      width={460}
      title={n === 1 ? t(`Sticker for ${kept![0]!.name}`, `${kept![0]!.name} का स्टिकर`) : t(`${n} stickers`, `${n} स्टिकर`)}
      sub={t('Print on A4, cut along the lines, and cover them with clear tape.', 'A4 पर छापें, किनारों से काटें और ऊपर पारदर्शी टेप लगाएं।')}
      footer={
        <Button size="l" full icon={Printer} onClick={print}>
          {t('Print', 'छापें')}
        </Button>
      }
    >
      {kept && (
        <div className="pb-2">
          <Preview points={kept} />
          <PrintArea points={kept} />
        </div>
      )}
    </Sheet>
  )
}

/** The printed pages themselves, scaled down to fit. */
export function Preview({ points, className }: { points: Point[]; className?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.4)
  useLayoutEffect(() => {
    const el = box.current!
    const measure = () => setScale(el.clientWidth / PAGE_PX)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <div ref={box} className={cx('space-y-4', className)} aria-hidden>
      {pagesOf(points).map((page, i) => (
        <div key={i} className="overflow-hidden rounded-sm shadow-lift" style={{ height: scale * (PAGE_PX / 210) * (Math.ceil(page.length / 2) * 93 + (page.length > 4 ? 18 : 12)) }}>
          <div style={{ transform: `scale(${scale})`, transformOrigin: '0 0' }}>
            <A4 points={page} />
          </div>
        </div>
      ))}
    </div>
  )
}
/** 210 mm at the 96 dots an inch that CSS counts in. */
const PAGE_PX = (210 / 25.4) * 96

/** Lives outside the app, right under the page's body, and is the only thing there while something is being printed. */
export function PrintArea({ points }: { points: Point[] }) {
  return createPortal(
    <div data-print-only className="hidden print:block">
      <style>{'@media print { @page { size: A4 portrait; margin: 0 } html, body { background: #fff !important; min-height: 0 !important } body > :not([data-print-only]) { display: none !important } }'}</style>
      {pagesOf(points).map((page, i, all) => (
        <div key={i} style={{ breakAfter: i < all.length - 1 ? 'page' : 'auto' }}>
          <A4 points={page} />
        </div>
      ))}
    </div>,
    document.body,
  )
}

function A4({ points }: { points: Point[] }) {
  return (
    <div className="scheme-light grid content-start overflow-hidden bg-white" style={{ width: '210mm', height: '296.5mm', padding: '10mm', gridTemplateColumns: '93mm 93mm', gridAutoRows: '89mm', gap: '4mm', printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact' }}>
      {points.map((p) => <Sticker key={p.id} point={p} />)}
    </div>
  )
}

/** The enamel plate of a point: its name for people, its square for the phone, and its code for when the phone cannot see. */
function Sticker({ point: p }: { point: Point }) {
  const { name } = useSociety()
  return (
    <div className="flex flex-col overflow-hidden text-[#14201a]" style={{ border: '0.7mm solid #1d3ba8', borderRadius: '4mm' }}>
      <div className="flex shrink-0 flex-col justify-center bg-[#1d3ba8] text-white" style={{ height: '21mm', padding: '0 5mm', printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact' }}>
        <p className="line-clamp-2 font-[800] leading-[1.05] [font-stretch:104%]" style={{ fontSize: p.name.length > 22 ? '14pt' : '19pt' }}>{p.name}</p>
        {p.place && <p className="truncate font-[560] opacity-90" style={{ fontSize: '9.5pt', marginTop: '0.8mm' }}>{p.place}</p>}
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center" style={{ gap: '4mm' }}>
        {p.code && <Qr text={p.code} size={170} label={p.code} />}
        <p className="font-[660] leading-[1.25] text-[#47564d]" style={{ fontSize: '10pt', width: '24mm' }}>
          गश्त पर यहां स्कैन करें
          <span className="block font-[560]" style={{ marginTop: '2mm', fontSize: '9pt' }}>Scan here on every round</span>
        </p>
      </div>
      <div className="flex shrink-0 items-end justify-between" style={{ padding: '0 5mm 3.5mm' }}>
        <p className="font-[760] leading-none tracking-[0.04em] t-num" style={{ fontSize: '15pt' }}>{p.code && spaced(p.code)}</p>
        <p className="truncate font-[560] leading-none text-[#47564d]" style={{ fontSize: '8pt', maxWidth: '36mm' }}>{name}</p>
      </div>
    </div>
  )
}
