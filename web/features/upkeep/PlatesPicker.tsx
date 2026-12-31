import { useState } from 'react'
import { Button } from '@/ui/Button'
import { CheckRow } from '@/ui/Form'
import { Sheet } from '@/ui/Sheet'
import { RatingPlate } from './fittings'
import { useUpkeepWords, type Machine } from './words'

/** Which plates to print. All of them at the start, because that is what a new place needs. */
export function PlatesPicker({ open, machines, onClose, onPick }: { open: boolean; machines: Machine[]; onClose: () => void; onPick: (list: Machine[]) => void }) {
  const { t, name, place } = useUpkeepWords()
  const [off, setOff] = useState<ReadonlySet<string>>(new Set())
  const on = machines.filter((m) => !off.has(m.id))
  const places = [...new Set(machines.map((m) => m.place))].sort()
  const flip = (list: Machine[], want: boolean) => {
    const next = new Set(off)
    for (const m of list) if (want) next.delete(m.id); else next.add(m.id)
    setOff(next)
  }
  return (
    <Sheet
      open={open}
      onClose={onClose}
      kind="side"
      width={480}
      title={t('Which plates?', 'कौन सी प्लेट?')}
      sub={t('A plate goes on the machine. The crew scans it to open its checks.', 'प्लेट मशीन पर लगती है। टीम उसे स्कैन करके जांच खोलती है।')}
      footer={<Button size="l" full disabled={!on.length} onClick={() => onPick(on)}>{on.length ? t(`Next, ${on.length} ${on.length === 1 ? 'plate' : 'plates'}`, `आगे, ${on.length} प्लेट`) : t('Choose at least one', 'कम से कम एक चुनें')}</Button>}
    >
      <div className="mb-3 flex gap-2">
        <Button size="s" tone="slab" onClick={() => setOff(new Set())}>{t('All', 'सभी')}</Button>
        <Button size="s" tone="slab" onClick={() => flip(machines, false)}>{t('None', 'कोई नहीं')}</Button>
      </div>
      <div className="space-y-5 pb-2">
        {places.map((p) => {
          const here = machines.filter((m) => m.place === p)
          return (
            <section key={p}>
              <h3 className="mb-1.5 px-1 t-label">{p ? place(p) : t('No place given', 'जगह नहीं लिखी')}</h3>
              <div className="card ruled overflow-clip">
                {here.map((m) => <CheckRow key={m.id} checked={!off.has(m.id)} onChange={(v) => flip([m], v)} end={<RatingPlate code={m.code} />}>{name(m.name)}</CheckRow>)}
              </div>
            </section>
          )
        })}
      </div>
    </Sheet>
  )
}
