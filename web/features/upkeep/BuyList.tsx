import { Copy, WhatsappLogo } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { rupees } from '@shared/money'
import { useSociety } from '@/app/me'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { toast } from '@/lib/toast'
import { Button, buttonClass } from '@/ui/Button'
import { Field, Select } from '@/ui/Form'
import { Sheet } from '@/ui/Sheet'
import { toBuy, type Item } from './store'
import { useUpkeepWords } from './words'

/** What is running out, as a message to the shop. The numbers fill the shelves again and can be changed before it goes. */
export function BuyList({ open, items, onClose }: { open: boolean; items: Item[]; onClose: () => void }) {
  const { t } = useUpkeepWords()
  return (
    <Sheet open={open} onClose={onClose} kind="side" width={480} title={t('What to buy', 'क्या खरीदना है')} sub={t('Change the numbers, then send it to the shop.', 'गिनती बदलें, फिर दुकान को भेजें।')}>
      {items.length > 0 && <List items={items} />}
    </Sheet>
  )
}

function List({ items }: { items: Item[] }) {
  const api = useApi()
  const { t, item, counted } = useUpkeepWords()
  const { name } = useSociety()
  const [want, setWant] = useState<Record<string, number>>(() => Object.fromEntries(items.map((x) => [x.id, toBuy(x)])))
  const [shop, setShop] = useState('')
  const vendors = useQuery(api.assets.vendors.queryOptions()).data?.items.filter((v) => /^[5-9]\d{9}$/.test(v.phone)) ?? []
  const lines = items.filter((x) => (want[x.id] ?? 0) > 0)
  const cost = lines.reduce((n, x) => n + x.pricePaise * want[x.id]!, 0)
  const text = [`${name}, for the store:`, ...lines.map((x) => `${x.name}: ${want[x.id]} ${x.unit}`), 'Please send the price and the day it can come.'].join('\n')
  const phone = vendors.find((v) => v.id === shop)?.phone
  const copy = () => navigator.clipboard.writeText(text).then(() => toast(t('Copied', 'कॉपी हो गया'), { tone: 'good' }), () => toast(t('Could not copy. Select the text and copy it by hand.', 'कॉपी नहीं हुआ।'), { tone: 'bad' }))
  return (
    <div className="space-y-5 pb-2">
      <ul className="card ruled">
        {items.map((x) => (
          <li key={x.id} className="flex items-center gap-3 px-4 py-2.5">
            <span className="min-w-0 flex-1"><span className="block font-[640] leading-snug">{item(x.name)}</span><span className={cx('block t-small', x.qty ? 'text-ink-2' : 'text-stop-text')}>{x.qty ? t(`${x.qty} ${x.unit} left`, `${x.qty} ${counted(x.unit)} बाकी`) : t('None left', 'खत्म')}</span></span>
            <label className="flex shrink-0 items-center gap-2 text-ink-2 t-label">
              <input inputMode="numeric" value={want[x.id] ? String(want[x.id]) : ''} placeholder="0" aria-label={t(`How many of ${x.name}`, `${item(x.name)} कितने`)} onFocus={(e) => e.target.select()} onChange={(e) => setWant({ ...want, [x.id]: Math.min(9999, Number(e.target.value.replace(/\D/g, '')) || 0) })} className="h-11 w-16 rounded-control bg-paper text-center text-lg font-[720] text-ink shadow-[inset_0_0_0_1.5px_var(--slab-2)] outline-none t-num focus:shadow-[inset_0_0_0_2.5px_var(--enamel-text)]" />
              <span className="w-10">{counted(x.unit)}</span>
            </label>
          </li>
        ))}
      </ul>
      {cost > 0 && <p className="px-1 text-ink-2">{t('About', 'करीब')} <b className="font-[720] text-ink">{rupees(cost)}</b> {t('at the prices on record', 'दर्ज दाम के हिसाब से')}</p>}
      <Field label={t('Send it to', 'किसे भेजें')}>
        <Select value={shop} onChange={(e) => setShop(e.target.value)}>
          <option value="">{t('I choose in WhatsApp', 'व्हाट्सऐप में चुनेंगे')}</option>
          {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}, {v.service.toLowerCase()}</option>)}
        </Select>
      </Field>
      <div className="grid grid-cols-[1fr_auto] gap-3">
        <a href={`https://wa.me/${phone ? `91${phone}` : ''}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" aria-disabled={!lines.length} className={cx(buttonClass('go', 'l', true), !lines.length && 'pointer-events-none opacity-45')}>
          <WhatsappLogo size={24} weight="bold" className="shrink-0" aria-hidden />
          <span className="pt-[0.1em]">{t('Send on WhatsApp', 'व्हाट्सऐप पर भेजें')}</span>
        </a>
        <Button size="l" tone="slab" icon={Copy} disabled={!lines.length} onClick={() => void copy()}>{t('Copy', 'कॉपी')}</Button>
      </div>
    </div>
  )
}
