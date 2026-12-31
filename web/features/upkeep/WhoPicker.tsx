import { UsersThree } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import type { Skill } from '@shared/catalog'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { arrowKeys, tabStop } from '@/lib/keys'
import { Avatar } from '@/ui/Avatar'
import { Button } from '@/ui/Button'
import { useUpkeepWords } from './words'

/** Anybody who knows the trade, or one person by name. People of that trade come first; the rest are one tap further. */
export function WhoPicker({ skill, value, onChange }: { skill: Skill; value: string | null; onChange: (userId: string | null) => void }) {
  const api = useApi()
  const { t, lang, skill: skillWord } = useUpkeepWords()
  const { data } = useQuery(api.team.staff.queryOptions())
  const crew = (data?.items ?? []).filter((p) => (p.role === 'technician' || p.role === 'supervisor') && p.status === 'active')
  const fits = crew.filter((p) => p.skills.includes(skill) || p.userId === value)
  const [all, setAll] = useState(false)
  const shown = all ? [...fits, ...crew.filter((p) => !fits.includes(p))] : fits
  const options: { id: string | null; name: string; sub: string; photoId?: string | null }[] = [
    { id: null, name: t(`Any ${skillWord(skill).toLowerCase()}`, `कोई भी ${skillWord(skill)}`), sub: t('Whoever is on duty and free', 'जो ड्यूटी पर हो') },
    ...shown.map((p) => ({ id: p.userId, name: p.name, sub: lang === 'hi' && p.skills.length ? p.skills.slice(0, 2).map(skillWord).join(', ') : p.title, photoId: p.photoId })),
  ]
  return (
    <div>
      <div role="radiogroup" aria-label={t('Who does it', 'कौन करेगा')} onKeyDown={arrowKeys} className="card ruled overflow-clip">
        {options.map((o, i) => {
          const on = o.id === value
          return (
            <button key={o.id ?? 'any'} type="button" role="radio" aria-checked={on} tabIndex={tabStop(on, i, true)} onClick={() => onChange(o.id)} className={cx('flex min-h-14 w-full items-center gap-3 px-3.5 py-2 text-left', on ? 'bg-enamel-soft' : 'hover:bg-slab/50')}>
              {o.id ? <Avatar name={o.name} photoId={o.photoId} size={36} /> : <span className="grid size-9 place-items-center rounded-[32%] bg-slab text-ink-2"><UsersThree size={20} weight="duotone" aria-hidden /></span>}
              <span className="min-w-0 flex-1">
                <span className={cx('block font-[640] leading-snug', on && 'text-enamel-text')}>{o.name}</span>
                <span className="block text-ink-2 t-small">{o.sub}</span>
              </span>
              <span className={cx('size-5 shrink-0 rounded-full', on ? 'shadow-[inset_0_0_0_6px_var(--enamel-text)]' : 'shadow-[inset_0_0_0_2px_var(--slab-2)]')} aria-hidden />
            </button>
          )
        })}
      </div>
      {!all && crew.length > fits.length && <Button size="s" tone="ghost" className="mt-1" onClick={() => setAll(true)}>{t('Someone of another trade', 'दूसरे काम वाला कोई')}</Button>}
    </div>
  )
}
