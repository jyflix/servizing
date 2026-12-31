import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { categoryOf } from '@shared/catalog'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { useApi, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { Avatar } from '@/ui/Avatar'
import { firstOf, type Item } from './words'

export type Person = Out['team']['staff']['items'][number]

/** Whoever can be given work and is here now, the least busy first within each trade. */
export function useOnDuty(items: Item[] | undefined): Person[] | undefined {
  const api = useApi()
  const staff = useQuery(api.team.staff.queryOptions())
  if (!staff.data) return undefined
  const seen = new Set<string>()
  return staff.data.items
    .filter((p) => (p.role === 'technician' || p.role === 'supervisor') && p.today?.state === 'on_duty' && !seen.has(p.userId) && seen.add(p.userId))
    .map((p) => ({ ...p, openJobs: items ? items.filter((x) => x.assignee?.id === p.userId && x.status !== 'resolved' && x.status !== 'closed').length : p.openJobs }))
    .sort((a, b) => Number(a.role === 'supervisor') - Number(b.role === 'supervisor') || (a.skills[0] ?? '').localeCompare(b.skills[0] ?? '') || a.openJobs - b.openJobs)
}

/** How well somebody suits a complaint: 2 for the trade it asks for, 1 for a multi-skilled hand, 0 for neither. */
export const suits = (p: Pick<Person, 'skills'>, x: Pick<Item, 'category'>): 0 | 1 | 2 => {
  const { skill } = categoryOf(x.category)
  return p.skills.includes(skill) ? 2 : p.skills.includes('multi_skill') ? 1 : 0
}

/**
 * The crew who are here now. Drop a complaint on a face to give it to them, or tap a face to bring what they have to the top.
 * While a card is in the air, the ones who do that kind of work stand out.
 */
export function CrewStrip({ people, carrying, over, only, onOnly }: { people: Person[]; carrying: Item | null; over: string | null; only: string | null; onOnly: (id: string | null) => void }) {
  const { t } = useWords()
  const base = useBase()
  const me = useMe()
  if (!people.length)
    return (
      <p className="flex min-h-16 items-center gap-2 text-ink-2 t-label">
        {t('Nobody has started duty yet.', 'अभी किसी ने ड्यूटी शुरू नहीं की।')}
        {me.can('attendance.manage') && <Link to={`${base}/attendance`} className="font-[640] text-enamel-text underline underline-offset-4">{t('See attendance', 'हाज़िरी देखें')}</Link>}
      </p>
    )
  // With nobody of that trade here, nobody is pushed into the background either: any of them may still take it.
  const some = carrying !== null && people.some((p) => suits(p, carrying) > 0)
  return (
    <ul className="scroll-x -mx-1 flex gap-1.5 px-1 py-1 after:w-[var(--panel)] after:shrink-0 after:content-['']" aria-label={t('On duty now', 'अभी ड्यूटी पर')}>
      {people.map((p) => {
        const fit = carrying ? (some ? suits(p, carrying) : 1) : 2
        const on = over === p.userId
        const picked = only === p.userId
        return (
          <li key={p.userId} data-person={p.userId} className="shrink-0">
            <button
              type="button"
              aria-pressed={picked}
              onClick={() => onOnly(picked ? null : p.userId)}
              title={`${p.name}, ${p.title}`}
              className={cx('flex min-h-14 items-center gap-2.5 rounded-2xl py-1.5 pl-1.5 pr-3.5 text-left transition-[transform,background-color,box-shadow,opacity] duration-100', on ? 'scale-[1.06] bg-enamel text-white shadow-lift' : carrying && fit === 2 ? 'bg-enamel-soft shadow-[inset_0_0_0_2px_var(--enamel-text)]' : carrying && fit === 1 ? 'bg-card shadow-[inset_0_0_0_1.5px_var(--slab-2)]' : carrying ? 'opacity-40' : picked ? 'bg-ink text-paper' : 'bg-card shadow-[inset_0_0_0_1px_var(--line)] hover:bg-slab')}
            >
              <Avatar name={p.name} photoId={p.photoId} size={40} />
              <span className="leading-tight">
                <span className="block max-w-32 truncate font-[660]">{firstOf(p.name)}</span>
                <span className={cx('mt-0.5 block t-small', on || picked ? 'opacity-80' : 'text-ink-2')}>{carrying && fit === 2 ? tradeOf(p) : p.openJobs === 0 ? t('Free', 'खाली') : p.openJobs === 1 ? t('1 job', '1 काम') : t(`${p.openJobs} jobs`, `${p.openJobs} काम`)}</span>
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
const tradeOf = (p: Person) => p.title || firstOf(p.name)
