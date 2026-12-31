import { HandPalm, Plus } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useMe } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useApi, useApiClient } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { useParam } from '@/lib/nav'
import { Button } from '@/ui/Button'
import { Await, Empty, Skeleton } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { Sheet } from '@/ui/Sheet'
import { Row, Rows, Section } from '@/ui/Surface'
import { AskPoll } from './AskPoll'
import { outcome, PollCard, type Poll } from './PollCard'
import { useHere } from './words'

/** Questions put to the flats. Residents answer them; the office asks and closes them. On a desk they stand in two columns, read across. */
export function Polls() {
  const api = useApi()
  const client = useApiClient()
  const me = useMe()
  const here = useHere()
  const wide = useWide()
  const { t, day } = useWords()
  const [id, setId] = useParam('id')
  const [asking, setAsking] = useState(false)
  const q = useQuery(api.community.polls.queryOptions({}))
  const [older, setOlder] = useState<{ list: Poll[]; more: boolean; busy: boolean } | null>(null)
  const resident = me.active.role === 'resident'
  const manage = me.can('poll.manage')
  const spot = useRef<HTMLLIElement>(null)
  const isOpen = Boolean(id && q.data?.open.some((p) => p.id === id))
  useEffect(() => {
    if (isOpen) spot.current?.scrollIntoView({ block: 'center' })
  }, [isOpen])
  const closed = [...(q.data?.closed ?? []), ...(older?.list ?? [])]
  const picked = closed.find((p) => p.id === id) ?? null
  const more = older ? older.more : (q.data?.more ?? false)
  const loadMore = async () => {
    const last = closed.at(-1)
    if (!last) return
    setOlder({ list: older?.list ?? [], more, busy: true })
    const next = await client.community.polls.query({ before: last.closesAt }).catch(() => null)
    setOlder({ list: [...(older?.list ?? []), ...(next?.closed ?? [])], more: next ? next.more : more, busy: false })
  }
  const none = Boolean(q.data && !q.data.open.length && !q.data.closed.length)
  const ask = manage && <Button icon={Plus} full={!wide} size={wide ? 'm' : 'l'} onClick={() => setAsking(true)}>Ask a question</Button>

  return (
    <Page title={t('Polls', 'वोटिंग')} back={resident ? here : undefined} wide={wide} actions={resident ? undefined : wide ? !none && ask : <TopActions />}>
      {!wide && Boolean(q.data?.open.length) && ask}
      <Await
        query={q}
        skeleton={<div className="card max-w-2xl space-y-4 p-5"><Skeleton className="h-6 w-4/5" />{[0, 1, 2].map((i) => <div key={i} className="flex items-center gap-4"><Skeleton className="h-14 w-12" /><Skeleton className="h-4 w-1/2" /></div>)}</div>}
        isEmpty={() => none}
        empty={<Empty icon={HandPalm} title={t('No votes yet', 'अभी कोई वोटिंग नहीं')} action={ask || undefined}>{manage ? 'Ask the flats something. Each one gets a single vote, and the count is there for all to see.' : !resident ? 'When the society asks its flats something, the question and the count stand here.' : t('When the office asks something, each flat gets one vote, and you get an alert.', 'ऑफिस कुछ पूछेगा तो हर फ्लैट एक वोट दे सकेगा, और आपको अलर्ट मिलेगा।')}</Empty>}
      >
        {(d) => (
          <div className={cx(wide && d.open.length < 2 && closed.length ? 'grid grid-cols-[minmax(0,1fr)_minmax(19rem,25rem)] items-start gap-8' : 'space-y-8', wide && d.open.length < 2 && !closed.length && 'max-w-3xl')}>
            {d.open.length ? (
              <div className={cx('grid items-start gap-5', wide && d.open.length > 1 && 'grid-cols-2')}>
                {(wide && d.open.length > 1 ? [0, 1] : [null]).map((side) => (
                  <ul key={side} className="min-w-0 space-y-5">
                    {d.open.filter((_, i) => side === null || i % 2 === side).map((p) => <li key={p.id} ref={p.id === id ? spot : undefined} className={cx('scroll-mt-20 rounded-card', p.id === id && d.open.length > 1 && 'shadow-[0_0_0_3px_var(--enamel-text)]')}><PollCard poll={p} /></li>)}
                  </ul>
                ))}
              </div>
            ) : (
              <div className="card"><Empty compact icon={HandPalm} title={resident ? t('Nothing to vote on now', 'अभी वोट करने को कुछ नहीं') : 'No vote is open now'} action={ask || undefined} /></div>
            )}
            {closed.length > 0 && (
              <Section title={t('Decided', 'जो तय हुआ')}>
                <Rows>
                  {closed.map((p) => <Row key={p.id} title={p.question} sub={<><span className="block text-ink t-label">{outcome(p, t)}</span>{day(p.closesAt)}</>} onClick={() => setId(p.id)} chevron />)}
                </Rows>
                {more && <Button tone="slab" full className="mt-3" busy={older?.busy} onClick={() => void loadMore()}>{t('Show older', 'और पुराने')}</Button>}
              </Section>
            )}
          </div>
        )}
      </Await>
      <Decided poll={picked} onClose={() => setId(null)} />
      {manage && <AskPoll open={asking} onClose={() => setAsking(false)} />}
    </Page>
  )
}

function Decided({ poll, onClose }: { poll: Poll | null; onClose: () => void }) {
  const [kept, setKept] = useState(poll)
  if (poll && poll !== kept) setKept(poll)
  return <Sheet open={Boolean(poll)} onClose={onClose} title={kept?.question}>{kept && <PollCard poll={kept} bare />}</Sheet>
}
