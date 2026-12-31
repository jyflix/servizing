import { MagnifyingGlass, Star } from '@phosphor-icons/react'
import { can, roleInfo } from '@shared/roles'
import { useBase } from '@/app/base'
import { cx } from '@/lib/cx'
import { useWide } from '@/lib/hooks'
import { useGo, useSearchBox } from '@/lib/nav'
import { Avatar } from '@/ui/Avatar'
import { Empty } from '@/ui/Feedback'
import { SearchInput } from '@/ui/Form'
import { Tag } from '@/ui/Lamp'
import { Rows, Section } from '@/ui/Surface'
import { Table, type Column } from '@/ui/Table'
import { ShiftPatch } from './Days'
import { PersonRow } from './PersonRow'
import type { Staff } from './ShiftRibbon'
import { jobTitle, skillWord, useDays } from './words'

/** Averages need five ratings to say anything about a person. Until then only the count is shown. */
export function RatingWord({ rating, ratings, className }: { rating: number | null; ratings: number; className?: string }) {
  const { t } = useDays()
  if (rating !== null) return <span className={cx('inline-flex items-center gap-1 font-[680] t-num', className)}><Star size={15} weight="fill" className="text-bay" aria-hidden />{rating.toFixed(1)}<span className="font-[500] text-ink-3">({ratings})</span></span>
  return ratings ? <span className={cx('text-ink-3', className)}>{t(`${ratings} so far`, `अभी ${ratings}`)}</span> : null
}

const StandingTag = ({ person: p }: { person: Staff }) => {
  const { t } = useDays()
  if (p.status === 'suspended') return <Tag tone="stop">{t('Suspended', 'निलंबित')}</Tag>
  return p.joined ? null : <Tag tone="bay">{t('Not joined yet', 'अभी जुड़े नहीं')}</Tag>
}

const works = (p: Staff) => can(p.role, 'ticket.work')

const columnsIn = ({ t, lang, pick, shift }: ReturnType<typeof useDays>): Column<Staff>[] => {
  // Guards stand somewhere, the crew can do something.
  const postOf = (p: Staff) => p.post || p.skills.map((k) => pick(skillWord(k))).join(', ')
  return [
    {
      key: 'name', head: t('Name', 'नाम'), sort: (p) => p.name,
      cell: (p) => <span className="flex items-center gap-3"><Avatar name={p.name} photoId={p.photoId} size={36} /><span className="min-w-0"><span className="flex items-center gap-2 font-[640]">{p.name}<StandingTag person={p} /></span><span className="block t-small text-ink-2">{jobTitle(p, lang)}</span></span></span>,
    },
    { key: 'shift', head: t('Shift', 'शिफ्ट'), sort: (p) => 'AGBC'.indexOf(p.shift), cell: (p) => <span className="flex items-center gap-2"><ShiftPatch shift={p.shift} size={15} className="size-7 !rounded-lg" />{shift(p.shift)}</span> },
    { key: 'post', head: t('Post or skills', 'जगह या हुनर'), sort: (p) => postOf(p) || null, cell: (p) => <span className="block max-w-56 text-ink-2">{postOf(p)}</span> },
    { key: 'open', head: t('Open jobs', 'बाकी काम'), align: 'right', room: 46, sort: (p) => (works(p) ? p.openJobs : null), cell: (p) => (works(p) ? p.openJobs : null) },
    { key: 'done', head: t('Done this month', 'इस महीने पूरे'), align: 'right', room: 60, sort: (p) => (works(p) ? p.done : null), cell: (p) => (works(p) ? p.done : null) },
    { key: 'onTime', head: t('On time', 'समय पर'), align: 'right', sort: (p) => p.onTimePct, cell: (p) => (works(p) && p.onTimePct !== null ? `${p.onTimePct}%` : null) },
    { key: 'rating', head: t('Rating', 'रेटिंग'), align: 'right', sort: (p) => p.rating, cell: (p) => <RatingWord rating={p.rating} ratings={p.ratings} /> },
  ]
}

/** Everybody, working today or not, with how this month is going. */
export function StaffAll({ staff }: { staff: Staff[] }) {
  const wide = useWide()
  const base = useBase()
  const go = useGo()
  const words = useDays()
  const { t, lang, shift } = words
  const { text, setText } = useSearchBox()
  const s = text.trim().toLowerCase()
  const list = s ? staff.filter((p) => [p.name, p.title, p.phone, p.post, roleInfo[p.role].label, roleInfo[p.role].labelHi, ...p.skills.flatMap((k) => Object.values(skillWord(k)))].some((x) => x.toLowerCase().includes(s))) : staff
  return (
    <Section title={wide ? t('Everyone', 'सभी लोग') : undefined} count={wide ? staff.length : undefined} action={wide ? <SearchInput value={text} onChange={setText} placeholder={t('Name, skill or number', 'नाम, हुनर या नंबर')} className="w-72" /> : undefined}>
      {!wide && <SearchInput value={text} onChange={setText} placeholder={t('Name, skill or number', 'नाम, हुनर या नंबर')} className="mb-4" />}
      {!list.length ? (
        <Empty compact icon={MagnifyingGlass} title={t('Nobody matches', 'कोई नहीं मिला')} />
      ) : wide ? (
        <Table rows={list} columns={columnsIn(words)} rowKey={(p) => p.id} initialSort={{ key: 'name', dir: 1 }} onRow={(p) => go(`${base}/team/${p.id}`)} />
      ) : (
        <Rows>
          {list.map((p) => (
            <PersonRow
              key={p.id}
              id={p.id}
              name={p.name}
              photoId={p.photoId}
              phone={p.status === 'active' ? p.phone : undefined}
              faded={p.status === 'suspended'}
              title={<>{jobTitle(p, lang)}<span className="text-ink-3">{' · '}</span>{p.status === 'suspended' ? t('Suspended', 'निलंबित') : p.joined ? shift(p.shift) : t('Not joined yet', 'अभी जुड़े नहीं')}</>}
              end={p.rating !== null && <RatingWord rating={p.rating} ratings={p.ratings} className="t-small" />}
            />
          ))}
        </Rows>
      )}
    </Section>
  )
}
