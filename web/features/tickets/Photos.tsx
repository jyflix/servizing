import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { BeforeAfter, Photo } from '@/ui/Photo'
import type { Detail } from './words'

type WithPhotos = Pick<Detail, 'photos' | 'clockFrom'>
type Shot = Detail['photos'][number]

function Grid({ list, large }: { list: Shot[]; large?: boolean }) {
  const { t } = useWords()
  const words = { issue: t('The problem', 'दिक्कत की फ़ोटो'), before: t('Before the work', 'काम से पहले'), after: t('After the work', 'काम के बाद') }
  const one = large && list.length === 1
  return (
    <ul className={cx('grid gap-2', one ? 'grid-cols-1' : 'grid-cols-3')}>
      {list.map((p) => (
        <li key={p.id} className="relative">
          <Photo id={p.id} alt={words[p.stage]} className={cx('w-full', one ? 'aspect-[16/10]' : 'aspect-square')} />
          {p.stage !== 'issue' && <span className="pointer-events-none absolute bottom-1.5 left-1.5 rounded-md bg-black/60 px-1.5 py-0.5 text-white t-small">{p.stage === 'after' ? t('After', 'बाद में') : t('Before', 'पहले')}</span>}
        </li>
      ))}
    </ul>
  )
}

/** Photos of the finished work, since it was last opened. */
const afterShots = (x: WithPhotos): Shot[] => x.photos.filter((p) => p.stage === 'after' && p.createdAt >= x.clockFrom)

/** What was photographed before anybody touched it. Small once there is proof to look at instead. */
export function Shown({ ticket: x, className }: { ticket: WithPhotos; className?: string }) {
  const list = x.photos.filter((p) => p.stage !== 'after')
  if (!list.length) return null
  return (
    <div className={className}>
      <Grid list={list} large={afterShots(x).length === 0} />
    </div>
  )
}

/** The proof. With a photo from before to lay it over, the two can be compared with a finger. */
export function Proof({ ticket: x, className }: { ticket: WithPhotos; className?: string }) {
  const after = afterShots(x)
  const last = after[after.length - 1]
  if (!last) return null
  const before = x.photos.findLast((p) => p.stage === 'before' && p.createdAt >= x.clockFrom) ?? x.photos.find((p) => p.stage !== 'after')
  const rest = after.slice(0, -1)
  return (
    <div className={cx('space-y-2.5', className)}>
      {before ? <BeforeAfter before={before.id} after={last.id} /> : <Grid large list={[last]} />}
      {rest.length > 0 && <Grid list={rest} />}
    </div>
  )
}
