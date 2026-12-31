import { DownloadSimple } from '@phosphor-icons/react'
import { useState } from 'react'
import { count } from '@shared/money'
import type { Permission } from '@shared/roles'
import { useMe } from '@/app/me'
import { useAct, useApi, type In } from '@/lib/api'
import { download } from '@/lib/download'
import { useWords } from '@/lib/i18n'
import { toast } from '@/lib/toast'
import { Button } from '@/ui/Button'
import { Section } from '@/ui/Surface'
import type { Period } from './period'

type Report = In['reports']['csv']['report']
const lists: { report: Report; needs: Permission; en: string; hi: string }[] = [
  { report: 'tickets', needs: 'ticket.viewAll', en: 'Complaints', hi: 'शिकायतें' },
  { report: 'visits', needs: 'gate.log', en: 'Gate entries', hi: 'गेट की एंट्री' },
  { report: 'invoices', needs: 'bill.view', en: 'Bills', hi: 'बिल' },
  { report: 'payments', needs: 'bill.view', en: 'Payments', hi: 'भुगतान' },
  { report: 'expenses', needs: 'expense.view', en: 'Spending', hi: 'खर्च' },
]

/** Every list behind the reports, for a spreadsheet. Only the ones this person may see. */
export function Downloads({ period }: { period: Period }) {
  const api = useApi()
  const me = useMe()
  const { t } = useWords()
  const [which, setWhich] = useState<Report | null>(null)
  const csv = useAct(api.reports.csv.mutationOptions())
  const take = async (report: Report) => {
    setWhich(report)
    const out = await csv.run({ report, from: period.from, to: period.to })
    if (!out) return
    if (!out.rows) return toast(t('There is nothing in this list for these days.', 'इन दिनों की इस सूची में कुछ नहीं है।'))
    // `download` puts the mark for Excel in front of every CSV, and this file already has it. Two would spoil the first heading.
    download(out.filename, out.text.replace(/^\uFEFF/, ''))
    toast(out.more ? t(`The first ${count(out.rows)} lines are saved. Choose a shorter time for the rest.`, `पहली ${count(out.rows)} लाइनें सेव हुईं। बाकी के लिए कम समय चुनें।`) : t(`${count(out.rows)} lines saved`, `${count(out.rows)} लाइनें सेव हुईं`), { tone: 'good' })
  }
  const mine = lists.filter((l) => me.can(l.needs))
  if (!mine.length) return null
  return (
    <Section title={t('The lists behind this', 'इसके पीछे की सूचियां')}>
      <div className="flex flex-wrap gap-2.5">
        {mine.map((l) => (
          <Button key={l.report} tone="line" size="s" icon={DownloadSimple} busy={csv.busy && which === l.report} disabled={csv.busy} onClick={() => void take(l.report)}>
            {t(l.en, l.hi)}
          </Button>
        ))}
      </div>
      <p className="mt-2.5 px-1 t-small text-ink-3">{t('For Excel or Google Sheets. History keeps a note of who took which list, because they leave the building.', 'एक्सेल या गूगल शीट्स के लिए। किसने कौन सी सूची ली, यह रिकॉर्ड में रहता है।')}</p>
    </Section>
  )
}
