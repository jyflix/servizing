import { subOf } from '@shared/catalog'
import { rupees } from '@shared/money'
import { isOpen } from '@shared/tickets'
import { X } from '@phosphor-icons/react'
import { lineName, partHi } from '@/features/money/lines'
import { useAct, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { Section } from '@/ui/Surface'
import { useKeep } from './acts'
import type { Detail } from './words'

/**
 * What the flat will pay, line by line, while the work is still going on. Nothing turns up on a bill that was not here first.
 * The person doing the job sees the same lines, and can take back what they added by mistake.
 */
export function Costs({ ticket: x, title = true }: { ticket: Detail; title?: boolean }) {
  const api = useApi()
  const { t } = useWords()
  const keep = useKeep()
  const undo = useAct(api.tickets.removePart.mutationOptions(), { touch: ['tickets', 'stock'], done: t('Taken back', 'वापस ले लिया'), always: keep })
  // Shared areas and builder defects cost the flat nothing; the parts still matter to whoever did the work.
  const free = !x.unitId || x.defect
  const labour = subOf(x.category, x.sub)?.labourPaise
  const lines = x.charges.map((c) => ({ id: c.id, label: lineName(c.label, t, true), paise: c.amountPaise, state: c.state }))
  const parts = free ? x.parts.filter((p) => !lines.some((l) => l.id === p.id)) : []
  const due = lines.filter((l) => l.state !== 'waived')
  const total = due.reduce((sum, l) => sum + l.paise, 0)
  const billed = due.length > 0 && due.every((l) => l.state === 'billed')
  if (!lines.length && !parts.length && (free ? !x.defect : !labour || !isOpen(x.status))) return null

  const body = (
    <div className="card px-4 py-3.5">
      {(lines.length > 0 || parts.length > 0) && (
        <ul className="ruled -my-1">
          {parts.map((p) => (
            <Line key={p.id} label={t(`${p.name}, ${p.qty} ${p.unit}`, partHi(`${p.name}, ${p.qty} ${p.unit}`))} onUndo={x.canAddParts ? () => void undo.run({ ticketId: x.id, id: p.id }) : undefined} busy={undo.busy} />
          ))}
          {lines.map((l) => (
            <Line key={l.id} label={l.label} paise={l.paise} off={l.state === 'waived'} onUndo={x.canAddParts && l.state === 'next_bill' ? () => void undo.run({ ticketId: x.id, id: l.id }) : undefined} busy={undo.busy} />
          ))}
        </ul>
      )}
      {!free && lines.length > 0 && (
        <p className="mt-2 flex items-baseline justify-between gap-3 border-t-2 border-ink pt-2.5">
          <span className="font-[650]">{billed ? t('Already on a bill', 'बिल में आ चुका है') : t('On the next bill', 'अगले बिल में')}</span>
          <span className="text-xl t-figure t-num">{rupees(total)}</span>
        </p>
      )}
      <p className={cx('t-label text-ink-2', (lines.length > 0 || parts.length > 0) && 'mt-2')}>
        {x.defect
          ? t('The builder pays for this one. Nothing is charged to the flat.', 'इसका खर्च बिल्डर देगा। फ्लैट से कुछ नहीं लिया जाएगा।')
          : free
            ? t('Work in shared areas is not charged to any flat.', 'साझा जगह का काम किसी फ्लैट के बिल में नहीं जुड़ता।')
            : lines.length
              ? null
              : t(`Labour is usually ${rupees(labour ?? 0)}. Parts are extra, and each one shows here with its price as it is used.`, `मज़दूरी आमतौर पर ${rupees(labour ?? 0)}। पुर्ज़े अलग से, और हर एक का दाम यहां दिखेगा।`)}
      </p>
    </div>
  )
  return title ? <Section title={free && !x.defect ? t('Parts used', 'लगे हुए पुर्ज़े') : t('What it costs', 'खर्च')}>{body}</Section> : body
}

function Line({ label, paise, off, onUndo, busy }: { label: string; paise?: number; off?: boolean; onUndo?: () => void; busy: boolean }) {
  const { t } = useWords()
  return (
    <li className="flex min-h-11 items-center gap-2 py-1.5">
      <span className={cx('min-w-0 flex-1 leading-snug [overflow-wrap:anywhere]', off && 'text-ink-3 line-through')}>{label}</span>
      {off && <span className="t-small text-ink-3">{t('not charged', 'नहीं लगेगा')}</span>}
      {paise !== undefined && <span className={cx('font-[650] t-num', off && 'text-ink-3 line-through')}>{rupees(paise)}</span>}
      {onUndo && (
        <button type="button" aria-label={t(`Take back ${label}`, `${label} वापस लें`)} disabled={busy} onClick={onUndo} className="-mr-2 grid size-11 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-slab active:scale-90 disabled:opacity-40">
          <X size={18} weight="bold" aria-hidden />
        </button>
      )}
    </li>
  )
}
