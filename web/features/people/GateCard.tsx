import { Printer } from '@phosphor-icons/react'
import { useRef } from 'react'
import type { HelperKind } from '@shared/visits'
import { useSociety } from '@/app/me'
import { inDemoFrame } from '@/lib/download'
import { useWords } from '@/lib/i18n'
import { Avatar } from '@/ui/Avatar'
import { Button } from '@/ui/Button'
import { Qr } from '@/ui/Qr'
import { helperWords } from './words'

/** Prints one thing from the page and nothing around it. */
function printOnly(node: HTMLElement, title: string) {
  if (inDemoFrame()) return
  const frame = document.createElement('iframe')
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
  frame.setAttribute('aria-hidden', 'true')
  document.body.append(frame)
  const doc = frame.contentDocument!
  doc.title = title
  doc.documentElement.style.cssText = 'color-scheme:light;background:#fff'
  for (const sheet of document.querySelectorAll('style, link[rel="stylesheet"]')) doc.head.append(sheet.cloneNode(true))
  const page = doc.createElement('style')
  page.textContent = '@page{margin:12mm}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}'
  doc.head.append(page)
  const copy = node.cloneNode(true) as HTMLElement
  copy.style.width = '86mm'
  doc.body.append(copy)
  const pictures = [...doc.images].map((i) => (i.complete ? null : new Promise((done) => { i.addEventListener('load', done); i.addEventListener('error', done) })))
  void Promise.all([...pictures, doc.fonts?.ready, new Promise((done) => setTimeout(done, 250))]).then(() => {
    frame.contentWindow!.addEventListener('afterprint', () => frame.remove())
    frame.contentWindow!.focus()
    frame.contentWindow!.print()
    setTimeout(() => frame.remove(), 60_000)
  })
}

/** The card a helper carries: a face, a name, and the code as digits and as a QR. */
export function GateCard({ helper: h }: { helper: { name: string; kind: HelperKind; code: string; photoId: string | null } }) {
  const society = useSociety()
  const card = useRef<HTMLDivElement>(null)
  const { t } = useWords()
  return (
    <div>
      <div ref={card} className="scheme-light overflow-hidden rounded-[1.125rem] bg-white shadow-[inset_0_0_0_1.5px_#cfd8cd,0_8px_22px_-10px_rgb(10_18_14/0.4)]">
        <div className="flex items-center justify-between gap-3 bg-[#1d3ba8] px-4 py-2.5 text-white">
          <span className="truncate font-[720] [font-stretch:108%]">{society.name}</span>
          <span className="shrink-0 t-small text-white/85">{society.gates[0] ?? 'Main gate'}</span>
        </div>
        <div className="flex items-center gap-3.5 px-4 pt-4">
          <Avatar name={h.name} photoId={h.photoId} size={92} className="!rounded-2xl" />
          <div className="min-w-0 flex-1">
            <p className="text-[1.375rem] font-[760] leading-tight text-[#14201a] [overflow-wrap:anywhere]">{h.name}</p>
            <p className="mt-1 t-label text-[#47564d]">{helperWords[h.kind].en}<span className="block">{helperWords[h.kind].hi}</span></p>
          </div>
        </div>
        {/* A line of its own: a guard reads the code from an arm's length away. */}
        <div className="flex items-center justify-between gap-3 px-4 pb-2.5 pt-1.5">
          <p className="select-all whitespace-nowrap text-[2.5rem] font-[800] leading-none tracking-[0.02em] text-[#14201a] [font-stretch:90%] t-num">{h.code.slice(0, 3)} {h.code.slice(3)}</p>
          <span className="-mr-2 shrink-0"><Qr text={h.code} size={92} label={t('The code as a QR', 'कोड का QR')} /></span>
        </div>
      </div>
      <Button tone="slab" full icon={Printer} className="mt-4" onClick={() => card.current && printOnly(card.current, `${h.name}, gate card`)}>{t('Print the card', 'कार्ड प्रिंट करें')}</Button>
    </div>
  )
}
