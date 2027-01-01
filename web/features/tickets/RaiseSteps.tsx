import { ArrowRight, CaretRight, Siren } from '@phosphor-icons/react'
import { useState } from 'react'
import type { Category, SubCategory } from '@shared/catalog'
import { rupees } from '@shared/money'
import { useMe } from '@/app/me'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useWords } from '@/lib/i18n'
import { Button } from '@/ui/Button'
import { Input } from '@/ui/Form'
import { Plate } from '@/ui/Plate'
import { Tag } from '@/ui/Lamp'
import { CategoryIcon } from './face'
import type { Place, placesFor } from './places'
import { TowerGrid } from './TowerGrid'

/** Your own door first, as its plate. Then the places people point at. */
export function Where({ homes, groups, onHome, onPlace, askTower }: { homes: { unitId: string; label: string }[]; groups: ReturnType<typeof placesFor>; onHome: (unitId: string) => void; onPlace: (place: string, first: string[]) => void; askTower?: boolean }) {
  const { t } = useWords()
  // With larger letters the largest plate would push the words beside it off their line.
  const large = useMe().user.largeText
  const [text, setText] = useState('')
  const towers = groups.slice(0, -1)
  const go = (p: Place) => {
    haptic('light')
    onPlace(p.name, p.first)
  }
  return (
    <div className="space-y-6">
      {homes.length > 0 && (
        <ul className="space-y-2.5">
          {homes.map((h) => (
            <li key={h.unitId}>
              <button type="button" onClick={() => { haptic('light'); onHome(h.unitId) }} className="flex min-h-28 w-full items-center gap-4 rounded-card bg-card px-4 py-4 text-left shadow-[inset_0_0_0_1.5px_var(--slab-2)] transition-transform duration-100 active:scale-[0.985]">
                <Plate label={h.label} size={large ? 'l' : 'xl'} />
                <span className="min-w-0 flex-1 t-heading">{t('Inside my flat', 'मेरे फ्लैट में')}</span>
                <CaretRight size={22} weight="bold" className="shrink-0 text-ink-3" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {towers.length > 1 && <TowerGrid big groups={towers} onPick={onPlace} />}
      {(towers.length > 1 ? groups.slice(-1) : groups).map((g) => (
        <section key={g.title}>
          <h2 className="mb-2 t-label text-ink-2">{t(g.title, g.hi)}</h2>
          <ul className="grid grid-cols-2 gap-2 @min-[32rem]:grid-cols-3">
            {g.list.map((p) => (
              <li key={p.name}>
                <button type="button" onClick={() => go(p)} className="flex min-h-14 w-full items-center gap-2.5 rounded-control bg-card px-3.5 py-2 text-left font-[600] leading-tight shadow-[inset_0_0_0_1.5px_var(--slab-2)] transition-transform duration-100 active:scale-[0.97]">
                  <p.icon size={22} weight="duotone" className="shrink-0 text-ink-2" aria-hidden />
                  <span className="min-w-0 [overflow-wrap:anywhere]">{t(p.en, p.hi)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim().length > 2) onPlace(text.trim(), []) }}>
        <label className="min-w-0 flex-1">
          <span className="mb-1.5 block t-label text-ink-2">{askTower ? t('Another place, with the tower', 'दूसरी जगह, टावर के साथ') : t('Somewhere else', 'कहीं और')}</span>
          <Input value={text} onChange={(e) => setText(e.target.value)} maxLength={80} autoComplete="off" placeholder={askTower ? t('Tower B lobby', 'टावर B लॉबी') : t('Pump room', 'पंप रूम')} />
        </label>
        <Button type="submit" tone="slab" disabled={text.trim().length < 3} aria-label={t('Next', 'आगे')} className="!min-h-[3.125rem]"><ArrowRight size={22} weight="bold" aria-hidden /></Button>
      </form>
    </div>
  )
}

/** Large tiles, because the picture is quicker than the word. */
export function What({ categories, onPick }: { categories: Category[]; onPick: (c: Category) => void }) {
  const { t } = useWords()
  const few = categories.length <= 8
  return (
    <ul className={cx('grid gap-2.5', few ? 'grid-cols-2 @min-[32rem]:grid-cols-3' : 'grid-cols-3 @min-[32rem]:grid-cols-4')}>
      {categories.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => { haptic('light'); onPick(c) }} className={cx('flex h-full w-full flex-col justify-between gap-3 rounded-card bg-card text-left shadow-[inset_0_0_0_1.5px_var(--slab-2)] transition-transform duration-100 active:scale-[0.97]', few ? 'min-h-32 p-4' : 'min-h-28 p-3')}>
              <CategoryIcon id={c.id} size={few ? 44 : 36} className="text-enamel-text" />
              <span className={cx('font-[660] leading-tight [overflow-wrap:anywhere]', few ? 'text-[1.0625rem]' : 't-label')}>{t(c.en, c.hi)}</span>
            </button>
          </li>
      ))}
    </ul>
  )
}

/** The exact problem. What cannot wait comes first and looks it; inside a flat each line says what the labour usually costs. */
export function Which({ category, priced, known, onPick }: { category: Category; priced: boolean; known: Map<string, number>; onPick: (s: SubCategory) => void }) {
  const { t } = useWords()
  const list = [...category.subs].sort((a, b) => Number(b.priority === 'emergency') - Number(a.priority === 'emergency'))
  return (
    <div>
      <ul className="card ruled overflow-clip">
        {list.map((s) => {
          const urgent = s.priority === 'emergency'
          const people = known.get(s.id)
          return (
            <li key={s.id}>
              <button type="button" onClick={() => { haptic(urgent ? 'heavy' : 'light'); onPick(s) }} className={cx('flex min-h-[3.75rem] w-full items-center gap-3 px-4 py-2.5 text-left', urgent ? 'bg-stop-soft text-stop-text active:brightness-95' : 'active:bg-slab')}>
                {urgent && <Siren size={26} weight="fill" className="shrink-0" aria-hidden />}
                <span className="min-w-0 flex-1">
                  <span className="block text-[1.0625rem] font-[640] leading-snug">{t(s.en, s.hi)}</span>
                  {people !== undefined && <span className="mt-0.5 block t-small text-bay-text">{t('Somebody has already reported this', 'किसी ने पहले ही बताया है')}</span>}
                </span>
                {priced && s.labourPaise ? <span className="shrink-0 font-[640] text-ink-2 t-num">{rupees(s.labourPaise)}</span> : s.priority === 'high' ? <Tag tone="bay">{t('Within 4 hours', '4 घंटे में')}</Tag> : null}
                <CaretRight size={16} weight="bold" className={cx('-mr-1 shrink-0', urgent ? '' : 'text-ink-3')} aria-hidden />
              </button>
            </li>
          )
        })}
      </ul>
      {priced && list.some((s) => s.labourPaise) && <p className="mt-2.5 px-1 t-small text-ink-2">{t('The price is the usual labour. Parts are extra, and you see each one before it goes on a bill.', 'यह आमतौर पर लगने वाली मज़दूरी है। पुर्ज़े अलग से, और बिल से पहले हर दाम दिखेगा।')}</p>}
    </div>
  )
}
