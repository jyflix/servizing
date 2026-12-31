import { MagnifyingGlass, Package } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { rupees } from '@shared/money'
import { itemHi, unitHi } from '@/features/upkeep/hindi'
import { useAct, useApi, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { Button } from '@/ui/Button'
import { Await, Empty } from '@/ui/Feedback'
import { SearchInput, Stepper } from '@/ui/Form'
import { Sheet } from '@/ui/Sheet'
import { useKeep } from './acts'
import { shelfFor } from './kit'
import type { Detail } from './words'

type Part = Out['stock']['items']['items'][number]

/** Taking a part from the store. The price shown is the price the resident sees on the same complaint a second later. */
export function PartsSheet({ ticket: x, open, onClose }: { ticket: Detail; open: boolean; onClose: () => void }) {
  const { t } = useWords()
  return (
    <Sheet open={open} onClose={onClose} title={t('Which part?', 'कौन सा पुर्ज़ा?')} sub={x.unit && !x.defect ? t(`It goes on the next bill for ${x.unit}.`, `${x.unit} के अगले बिल में जुड़ेगा।`) : t('Nobody is charged for this one.', 'इसका कोई पैसा नहीं लगेगा।')}>
      <Shelves ticket={x} onClose={onClose} />
    </Sheet>
  )
}

function Shelves({ ticket: x, onClose }: { ticket: Detail; onClose: () => void }) {
  const api = useApi()
  const { t } = useWords()
  const q = useQuery(api.stock.items.queryOptions())
  const [search, setSearch] = useState('')
  const [picked, setPicked] = useState<Part | null>(null)
  const [qty, setQty] = useState(1)
  const keep = useKeep()
  const add = useAct(api.tickets.addPart.mutationOptions(), { touch: ['tickets', 'stock'], feel: 'yes', done: t('Added', 'जोड़ दिया'), onDone: (now) => { keep(now); onClose() } })
  const free = !x.unitId || x.defect
  return (
    <Await query={q} isEmpty={(d) => !d.items.length} empty={<Empty icon={Package} title={t('The store list is empty', 'स्टोर की सूची खाली है')}>{t('Ask your supervisor to add the parts.', 'सुपरवाइज़र से पुर्ज़े जोड़ने को कहें।')}</Empty>}>
      {({ items }) => {
        const shelf = shelfFor(x.category)
        const words = search.trim().toLowerCase()
        const shown = (words ? items.filter((p) => `${p.name} ${itemHi(p.name)}`.toLowerCase().includes(words)) : [...items].sort((a, b) => Number(b.category === shelf) - Number(a.category === shelf) || Number(b.qty > 0) - Number(a.qty > 0))).slice(0, 60)
        return (
          <div className="pb-2">
            <SearchInput value={search} onChange={setSearch} placeholder={t('Search the store', 'स्टोर में खोजें')} />
            <ul role="radiogroup" aria-label={t('Parts', 'पुर्ज़े')} className="card ruled mt-3 max-h-[46dvh] overflow-y-auto">
              {shown.map((p) => {
                const on = picked?.id === p.id
                return (
                  <li key={p.id}>
                    <button type="button" role="radio" aria-checked={on} disabled={p.qty < 1} onClick={() => { setPicked(p); setQty(1) }} className={cx('flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left disabled:opacity-45', on ? 'bg-enamel-soft' : 'active:bg-slab')}>
                      <span className="min-w-0 flex-1">
                        <span className="block font-[620] leading-snug">{t(p.name, itemHi(p.name))}</span>
                        <span className={cx('t-small', p.qty < 1 ? 'text-stop-text' : 'text-ink-2')}>{p.qty < 1 ? t('Out of stock', 'स्टॉक खत्म') : t(`${p.qty} ${p.unit} in the store`, `स्टोर में ${p.qty} ${unitHi(p.unit)}`)}</span>
                      </span>
                      {!free && <span className="shrink-0 font-[660] t-num">{rupees(p.pricePaise)}</span>}
                    </button>
                  </li>
                )
              })}
              {!shown.length && <li><Empty compact icon={MagnifyingGlass} title={t('No such part in the store', 'स्टोर में ऐसा पुर्ज़ा नहीं')} /></li>}
            </ul>
            <div className="sticky bottom-0 -mx-5 mt-2 space-y-3 bg-paper px-5 pt-3">
              {picked && (
                <div className="flex items-center justify-between gap-3">
                  <Stepper value={qty} onChange={setQty} max={Math.min(100, picked.qty)} label={t('How many', 'कितने')} />
                  <p className="text-right leading-tight">
                    <span className="block t-small text-ink-2">{free ? t('No charge', 'कोई पैसा नहीं') : t('The resident pays', 'निवासी देंगे')}</span>
                    {!free && <span className="text-2xl t-figure t-num">{rupees(picked.pricePaise * qty)}</span>}
                  </p>
                </div>
              )}
              <Button size="xl" full disabled={!picked} busy={add.busy} onClick={() => picked && void add.run({ ticketId: x.id, itemId: picked.id, qty })}>
                {picked ? t('Add this part', 'पुर्ज़ा जोड़ें') : t('Choose a part', 'पुर्ज़ा चुनें')}
              </Button>
            </div>
          </div>
        )
      }}
    </Await>
  )
}
