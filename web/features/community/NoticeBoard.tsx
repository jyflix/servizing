import { CheckCircle, Megaphone, Paperclip, PushPin } from '@phosphor-icons/react'
import { useRef } from 'react'
import { Link } from 'react-router'
import { TopActions } from '@/app/Shell'
import { useMe } from '@/app/me'
import { useApiClient, usePages } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { goto, useParam } from '@/lib/nav'
import { Button } from '@/ui/Button'
import { Await, Empty, Skeleton } from '@/ui/Feedback'
import { Lamp } from '@/ui/Lamp'
import { Page } from '@/ui/Page'
import { Section } from '@/ui/Surface'
import { DateLeaf } from './NoticePaper'
import { NoticeReader } from './NoticeReader'
import { asksOf, noticeFace, useHere, type Notice } from './words'

/** Everything pinned up for this person: what asks something of them first, then the rest as it was put up. */
export function NoticeBoard() {
  const client = useApiClient()
  const { t } = useWords()
  const wide = useWide()
  const here = useHere()
  const resident = useMe().active.role === 'resident'
  const [id, setId] = useParam('id')
  const { query, items, more, loadMore, loadingMore } = usePages('community', 'notices', { view: 'mine' }, (before) => client.community.notices.query({ before }), (n) => n.createdAt)
  // What was urgent when the board was opened stays on top while it is being read, so nothing jumps under the finger.
  const first = useRef(new Set<string>())
  for (const n of items) if (asksOf(n)) first.current.add(n.id)
  const top = items.filter((n) => first.current.has(n.id))
  const rest = items.filter((n) => !first.current.has(n.id))
  const open = wide ? (items.find((n) => n.id === id)?.id ?? id ?? top[0]?.id ?? rest[0]?.id ?? null) : null
  const row = (n: Notice) => <NoticeItem key={n.id} notice={n} to={`${here}/notices/${n.id}`} on={open === n.id} onPick={wide ? () => setId(n.id) : undefined} />

  return (
    <Page title={t('Notice board', 'सूचना पट्ट')} back={resident ? here : undefined} actions={resident ? undefined : <TopActions />} wide={wide}>
      <Await
        query={query}
        isEmpty={() => !items.length}
        skeleton={<BoardSkeleton />}
        empty={<Empty icon={Megaphone} title={t('Nothing on the board', 'अभी कोई सूचना नहीं')}>{t('Water cuts, meetings and festivals are put up here, and you get an alert.', 'पानी बंद होने, बैठक और त्योहार की सूचना यहां लगेगी, और आपको अलर्ट मिलेगा।')}</Empty>}
      >
        {() => (
          <div className={wide ? 'grid grid-cols-[18rem_minmax(0,1fr)] items-start gap-7 min-[1280px]:grid-cols-[minmax(20rem,26rem)_minmax(0,44rem)]' : undefined}>
            <div className="space-y-6">
              {top.length > 0 && (
                <Section title={t('Read these first', 'पहले ये पढ़ें')}>
                  <ul className="ruled card overflow-clip border-2 border-stop">{top.map(row)}</ul>
                </Section>
              )}
              {rest.length > 0 && (
                <Section title={top.length ? t('Also on the board', 'बोर्ड पर और') : undefined}>
                  <ul className="ruled card overflow-clip">{rest.map(row)}</ul>
                </Section>
              )}
              {more && <Button tone="slab" full busy={loadingMore} onClick={loadMore}>{t('Show older', 'और पुरानी')}</Button>}
            </div>
            {open && <div className="sticky top-[calc(5rem+var(--strip,0px))] -mt-1 max-h-[calc(100dvh-6rem)] overflow-y-auto rounded-card pb-4"><NoticeReader key={open} id={open} bar={false} /></div>}
          </div>
        )}
      </Await>
    </Page>
  )
}

/** One notice in the list. Short ones can be read without opening them; long ones show how they start. */
function NoticeItem({ notice: n, to, on, onPick }: { notice: Notice; to: string; on: boolean; onPick?: () => void }) {
  const { t, day } = useWords()
  const face = noticeFace[n.kind]
  const asks = asksOf(n)
  const fresh = !n.readAt
  const text = n.body.replace(/\s*\n\s*/g, ' ').trim()
  const body = (
    <>
      <span className="flex items-center gap-1.5 text-ink-3 t-small">
        <face.icon size={16} weight={n.kind === 'urgent' ? 'fill' : 'duotone'} className={n.kind === 'urgent' ? 'text-stop-text' : undefined} aria-hidden />
        <span className={n.kind === 'urgent' ? 'font-[680] text-stop-text' : undefined}>{t(face.en, face.hi)}</span>
        <span aria-hidden>·</span>
        <span>{day(n.createdAt)}</span>
        {n.pinned && <PushPin size={14} weight="fill" className="ml-0.5" aria-label={t('Kept at the top', 'सबसे ऊपर')} />}
        {n.file && <Paperclip size={14} weight="bold" aria-label={t('Has an attachment', 'फ़ाइल लगी है')} />}
      </span>
      <span className="mt-1.5 flex items-start gap-3.5">
        <span className="min-w-0 flex-1">
          <span className={cx('block text-[1.0625rem] leading-[1.25] [overflow-wrap:anywhere]', fresh ? 'font-[740]' : 'font-[620]')}>
            {fresh && <Lamp tone="enamel" size={10} className="mr-2 -translate-y-px" />}
            {fresh && <span className="sr-only">{t('New.', 'नई।')} </span>}
            {n.title}
          </span>
          <span className="mt-1 line-clamp-3 text-[0.9375rem] leading-[1.45] text-ink-2 [overflow-wrap:anywhere]">{text}</span>
          {asks === 'confirm' && <span className="mt-2 block font-[680] text-stop-text t-label">{t('Please confirm you have read it', 'कृपया पढ़कर पुष्टि करें')}</span>}
          {n.asksRsvp && n.canAnswer && !n.myAnswer && !asks && <span className="mt-2 block font-[660] text-enamel-text t-label">{t('Are you coming?', 'क्या आप आ रहे हैं?')}</span>}
          {(n.ackAt || n.myAnswer) && (
            <span className="mt-2 flex items-center gap-1.5 text-go-text t-small">
              <CheckCircle size={15} weight="fill" aria-hidden />
              {n.myAnswer === 'yes' ? t(`Coming, ${n.myPeople === 1 ? 'just you' : `${n.myPeople} of you`}`, `आ रहे हैं, ${n.myPeople} लोग`) : n.myAnswer === 'no' ? t('Not coming', 'नहीं आ रहे') : t('You confirmed it', 'आपने पुष्टि की')}
            </span>
          )}
        </span>
        {n.startsAt && <DateLeaf at={n.startsAt} size="s" className="mt-0.5" />}
      </span>
    </>
  )
  const look = cx('block w-full px-4 py-3.5 text-left transition-colors duration-100', on ? 'bg-enamel-soft' : 'hover:bg-slab/50 active:bg-slab')
  return (
    <li>
      {onPick ? <button type="button" aria-pressed={on} onClick={onPick} className={look}>{body}</button> : <Link to={to} viewTransition onClick={() => goto('push')} className={look}>{body}</Link>}
    </li>
  )
}

const BoardSkeleton = () => (
  <div className="card ruled max-w-2xl" aria-hidden>
    {[0, 1, 2, 3].map((i) => (
      <div key={i} className="space-y-2.5 px-4 py-4">
        <Skeleton className="h-3 w-28" />
        <Skeleton className="h-4 w-3/5" />
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-4/5" />
      </div>
    ))}
  </div>
)
