import { Printer } from '@phosphor-icons/react'
import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useSociety } from '@/app/me'
import { print } from '@/lib/download'
import { Button } from '@/ui/Button'
import { Qr } from '@/ui/Qr'
import { Sheet } from '@/ui/Sheet'
import { useUpkeepWords } from './words'

export interface Labelled {
  id: string
  name: string
  code: string
  place: string
}
const PER_PAGE = 10
const pagesOf = (list: Labelled[]) => Array.from({ length: Math.ceil(list.length / PER_PAGE) }, (_, i) => list.slice(i * PER_PAGE, (i + 1) * PER_PAGE))
/** 210 mm at the 96 dots an inch that CSS counts in. */
const PAGE_PX = (210 / 25.4) * 96

/** The plates as they will come out of the printer, and the button that sends them there. */
export function PlatesSheet({ machines, onClose }: { machines: Labelled[] | null; onClose: () => void }) {
  const { t, name } = useUpkeepWords()
  const [kept, setKept] = useState(machines)
  if (machines && machines !== kept) setKept(machines)
  const n = kept?.length ?? 0
  const pages = Math.ceil(n / PER_PAGE)
  return (
    <Sheet
      open={Boolean(machines)}
      onClose={onClose}
      width={480}
      title={n === 1 ? t(`Plate for ${kept![0]!.name}`, `${name(kept![0]!.name)} की प्लेट`) : t(`${n} plates`, `${n} प्लेट`)}
      sub={t(`Print on A4${pages > 1 ? `, ${pages} pages` : ''}. Cut along the lines and cover each with clear tape.`, `A4 पर छापें${pages > 1 ? `, ${pages} पन्ने` : ''}। किनारों से काटें और ऊपर पारदर्शी टेप लगाएं।`)}
      footer={<Button size="l" full icon={Printer} onClick={print}>{t('Print', 'छापें')}</Button>}
    >
      {kept && (
        <div className="pb-2">
          <Preview machines={kept} />
          <PrintArea machines={kept} />
        </div>
      )}
    </Sheet>
  )
}

/** The printed pages themselves, scaled down to fit. */
function Preview({ machines }: { machines: Labelled[] }) {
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
    <div ref={box} className="space-y-4" aria-hidden>
      {pagesOf(machines).map((page, i) => (
        <div key={i} className="overflow-hidden rounded-sm shadow-lift" style={{ height: scale * (PAGE_PX / 210) * (Math.ceil(page.length / 2) * 56 + 14) }}>
          <div style={{ transform: `scale(${scale})`, transformOrigin: '0 0' }}>
            <A4 machines={page} />
          </div>
        </div>
      ))}
    </div>
  )
}

/** Lives outside the app, right under the page's body, and is the only thing there while something is being printed. */
function PrintArea({ machines }: { machines: Labelled[] }) {
  return createPortal(
    <div data-print-only className="hidden print:block">
      <style>{'@media print { @page { size: A4 portrait; margin: 0 } html, body { background: #fff !important; min-height: 0 !important } body > :not([data-print-only]) { display: none !important } }'}</style>
      {pagesOf(machines).map((page, i, all) => (
        <div key={i} style={{ breakAfter: i < all.length - 1 ? 'page' : 'auto' }}>
          <A4 machines={page} />
        </div>
      ))}
    </div>,
    document.body,
  )
}

function A4({ machines }: { machines: Labelled[] }) {
  return (
    <div className="scheme-light grid content-start overflow-hidden bg-white" style={{ width: '210mm', height: '296.5mm', padding: '10mm', gridTemplateColumns: '93mm 93mm', gridAutoRows: '52mm', gap: '4mm', printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact' }}>
      {machines.map((m) => <OnePlate key={m.id} machine={m} />)}
    </div>
  )
}

/** Black on white, because this is read by a phone in bad light and printed on whatever printer the office has. */
function OnePlate({ machine: m }: { machine: Labelled }) {
  const { name: society } = useSociety()
  const long = m.name.length > 20
  return (
    <div className="relative flex overflow-hidden text-[#111]" style={{ border: '0.5mm solid #111', borderRadius: '3mm' }}>
      {['top-[1.6mm] left-[1.6mm]', 'top-[1.6mm] right-[1.6mm]', 'bottom-[1.6mm] left-[1.6mm]', 'bottom-[1.6mm] right-[1.6mm]'].map((at) => <span key={at} className={`absolute rounded-full ${at}`} style={{ width: '1.8mm', height: '1.8mm', border: '0.35mm solid #111' }} />)}
      <div className="flex shrink-0 items-center justify-center" style={{ width: '45mm', paddingLeft: '2mm' }}>
        <Qr text={m.code} size={138} label={m.code} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col" style={{ padding: '5.5mm 5mm 4.5mm 1mm' }}>
        <p className="font-[800] leading-[1.04] tracking-[0.01em] [font-stretch:88%] t-num" style={{ fontSize: m.code.length > 11 ? '13pt' : m.code.length > 8 ? '17pt' : '21pt' }}>{m.code}</p>
        <p className="line-clamp-2 font-[700] leading-[1.12]" style={{ fontSize: long ? '10.5pt' : '12.5pt', marginTop: '1.6mm' }}>{m.name}</p>
        {m.place && <p className="line-clamp-2 leading-[1.15]" style={{ fontSize: '9pt', marginTop: '0.8mm' }}>{m.place}</p>}
        <p className="mt-auto font-[600] leading-[1.25]" style={{ fontSize: '7.5pt' }}>जांच या खराबी के लिए स्कैन करें<span className="block font-[500]">Scan to check it or report a fault</span></p>
        <p className="truncate" style={{ fontSize: '7pt', marginTop: '1mm' }}>{society}</p>
      </div>
    </div>
  )
}
