import { DownloadSimple, Printer, ShareNetwork, WhatsappLogo } from '@phosphor-icons/react'
import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { rupees } from '@shared/money'
import { fmtDate } from '@shared/time'
import { sayError } from '@/lib/api'
import { download, print } from '@/lib/download'
import { useMedia } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { toast } from '@/lib/toast'
import { Spinner } from '@/ui/Button'
import { BillPaper } from './BillPaper'
import { ReceiptPaper } from './ReceiptPaper'
import { readable, type Invoice, type Receipt } from './words'

/**
 * What goes on paper when somebody prints: this and nothing else, whatever menus, sheets and tabs are around it.
 * It never shows on the screen.
 */
function PrintArea({ children }: { children: ReactNode }) {
  return createPortal(
    <div data-print className="hidden print:block">
      {children}
      {/* Everything is in rem. At this size even a bill with late charges and three payments stays on one sheet. */}
      <style>{'@media print { html { font-size: 13.5px !important } body > :not([data-print]) { display: none !important } @page { margin: 12mm } }'}</style>
    </div>,
    document.body,
  )
}

type Doc = { kind: 'bill'; bill: Invoice } | { kind: 'receipt'; receipt: Receipt }

/** The PDF, made on this device the first time it is asked for. */
async function make(doc: Doc): Promise<{ name: string; file: Blob }> {
  const pdf = await import('./pdf')
  return doc.kind === 'bill' ? { name: pdf.billFile(doc.bill), file: await pdf.billPdf(doc.bill) } : { name: pdf.receiptFile(doc.receipt), file: await pdf.receiptPdf(doc.receipt) }
}

/** Words to go with a receipt, for a chat. */
export const receiptText = (r: Receipt): string =>
  [`${r.society.name}: received ${rupees(r.amountPaise)} from ${r.from}, ${r.unit}, on ${fmtDate(r.paidOn, { year: true })} by ${r.method === 'upi' ? 'UPI' : r.methodLabel.toLowerCase()}${r.reference ? ` (${readable(r.reference)})` : ''}.`, `Receipt ${r.receiptNo}.`].join('\n')

/** Save, print, send. The same three things for every document, in the same order. `phone` puts the chat straight to that person. */
export function DocActions({ doc, phone }: { doc: Doc; phone?: string | null }) {
  const { t } = useWords()
  const [busy, setBusy] = useState<'save' | 'send' | null>(null)
  const touch = useMedia('(pointer: coarse)')
  const run = async (what: 'save' | 'send', act: (d: { name: string; file: Blob }) => Promise<void> | void) => {
    setBusy(what)
    try {
      await act(await make(doc))
    } catch (e) {
      // Closing the share sheet is a choice, not a failure.
      if ((e as Error).name !== 'AbortError') toast(sayError(e), { tone: 'bad' })
    } finally {
      setBusy(null)
    }
  }
  const save = () =>
    run('save', ({ name, file }) => {
      download(name, file)
      toast(t('Saved as a PDF', 'PDF सेव हो गया'), { tone: 'good' })
    })
  const send = () =>
    run('send', async ({ name, file }) => {
      const files = [new File([file], name, { type: 'application/pdf' })]
      if (navigator.canShare?.({ files })) await navigator.share({ files, title: name })
      else {
        download(name, file)
        toast(t('Saved as a PDF. You can send it from there.', 'PDF सेव हो गया। वहां से भेज सकते हैं।'), { tone: 'good' })
      }
    })
  // On a phone the PDF goes through the phone's own share sheet. A computer has none, so a receipt goes as words in a chat.
  const chat = doc.kind === 'receipt' && !touch
  const tile = 'flex min-h-[4.25rem] flex-col items-center justify-center gap-1.5 rounded-control bg-slab px-2 text-center t-label font-[640] transition-[transform,background-color] duration-100 hover:bg-slab-2 active:scale-[0.98] disabled:opacity-60'
  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        <button type="button" className={tile} disabled={busy !== null} aria-busy={busy === 'save'} onClick={() => void save()}>
          {busy === 'save' ? <Spinner size={22} /> : <DownloadSimple size={22} weight="bold" aria-hidden />}
          {t('Save PDF', 'PDF सेव करें')}
        </button>
        <button type="button" className={tile} onClick={print}>
          <Printer size={22} weight="bold" aria-hidden />
          {t('Print', 'प्रिंट')}
        </button>
        {chat ? (
          <a href={`https://wa.me/${phone ? `91${phone}` : ''}?text=${encodeURIComponent(receiptText(doc.receipt))}`} target="_blank" rel="noreferrer" className={tile}>
            <WhatsappLogo size={22} weight="bold" aria-hidden />
            {t('WhatsApp', 'व्हाट्सऐप')}
          </a>
        ) : (
          <button type="button" className={tile} disabled={busy !== null} aria-busy={busy === 'send'} onClick={() => void send()}>
            {busy === 'send' ? <Spinner size={22} /> : <ShareNetwork size={22} weight="bold" aria-hidden />}
            {t('Send', 'भेजें')}
          </button>
        )}
      </div>
      <PrintArea>{doc.kind === 'bill' ? <BillPaper bill={doc.bill} /> : <ReceiptPaper receipt={doc.receipt} />}</PrintArea>
    </>
  )
}
