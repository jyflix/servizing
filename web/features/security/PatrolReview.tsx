import { CaretRight, ExclamationMark, Footprints, MapPinPlus } from '@phosphor-icons/react'
import { useMemo, type ReactNode } from 'react'
import { TopActions } from '@/app/Shell'
import { useApiClient, usePages, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useNow, useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { useParam } from '@/lib/nav'
import { Avatar } from '@/ui/Avatar'
import { Button } from '@/ui/Button'
import { Await, Empty, Skeleton } from '@/ui/Feedback'
import { Lamp, type Tone } from '@/ui/Lamp'
import { Page } from '@/ui/Page'
import { Photo } from '@/ui/Photo'
import { Segmented } from '@/ui/Segmented'
import { Row, Rows, Section } from '@/ui/Surface'
import { NightChart } from './NightChart'
import { byNight, type Night } from './nights'
import { Points } from './Points'
import { RoundPanel } from './RoundPanel'
import { first, sayAgain } from './words'

export type Round = Out['security']['patrols']['items'][number]
type Tab = 'rounds' | 'points'

/** Did the rounds happen last night? Said in words first, then shown by the hour, then one round at a time. */
export function PatrolReview() {
  const { t } = useWords()
  const wide = useWide()
  const [tabParam, setTab] = useParam('tab')
  const tab: Tab = tabParam === 'points' ? 'points' : 'rounds'
  const show = (v: Tab) => {
    // The tabs stay in the bar above, so the other one has to start at its top, and not halfway down where this one was left.
    window.scrollTo(0, 0)
    setTab(v === 'rounds' ? null : v)
  }
  const tabs = <Segmented<Tab> className={wide ? 'w-72' : undefined} label={t('Show', 'दिखाएं')} value={tab} onChange={show} options={[{ value: 'rounds', label: t('Rounds', 'गश्त') }, { value: 'points', label: t('Points', 'पॉइंट') }]} />
  return (
    <Page wide title={t('Patrols', 'गश्त')} actions={<>{wide && tabs}<TopActions /></>}>
      {!wide && tabs}
      {tab === 'points' ? <Points /> : <Rounds onPoints={() => show('points')} />}
    </Page>
  )
}

function Rounds({ onPoints }: { onPoints: () => void }) {
  const client = useApiClient()
  const { t } = useWords()
  const now = useNow(60_000)
  const [picked, setPicked] = useParam('round')
  const { query, items, more, loadMore, loadingMore } = usePages('security', 'patrols', {}, (before) => client.security.patrols.query({ before }), (r) => r.startedAt)
  const { nights, usualCount } = useMemo(() => byNight(items, now, more), [items, now, more])
  const last = nights[1]
  const walking = items.filter((r) => r.status === 'active')
  const found = useMemo(() => items.flatMap((r) => r.scans.filter((s) => !s.ok).map((s) => ({ ...s, round: r }))).sort((a, b) => b.at.getTime() - a.at.getTime()), [items])
  return (
    <Await
      query={query}
      skeleton={<Waiting />}
      isEmpty={() => !items.length}
      empty={
        <Empty icon={Footprints} title={t('No rounds yet', 'अभी कोई गश्त नहीं हुई')} action={<Button icon={MapPinPlus} onClick={onPoints}>{t('Set up the points', 'पॉइंट जोड़ें')}</Button>}>
          {t('Add the points, print their stickers and put them up. Guards then start a round from their own phone.', 'पॉइंट जोड़ें, स्टिकर छापकर लगाएं। फिर गार्ड अपने फ़ोन से गश्त शुरू करेंगे।')}
        </Empty>
      }
    >
      {() => (
        <div className="@container">
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-8 gap-y-7 @min-[59rem]:grid-cols-[minmax(0,1fr)_21rem]">
            <div className="min-w-0 space-y-6">
              {walking.map((r) => <Walking key={r.id} round={r} onOpen={() => setPicked(r.id)} />)}
              {last && <LastNight night={last} usual={usualCount} onOpen={setPicked} />}
              <section className="card px-4 pb-4 pt-4 md:px-5">
                <NightChart nights={nights} now={now} picked={picked} onPick={setPicked} />
                {more && <Button tone="ghost" size="s" className="mt-3 -mb-1 -ml-2" busy={loadingMore} onClick={loadMore}>{t('Earlier nights', 'पहले की रातें')}</Button>}
              </section>
            </div>
            {found.length > 0 && (
              <Section title={t('Found on rounds', 'गश्त में क्या मिला')}>
                <Rows>
                  {found.slice(0, 12).map((f) => (
                    <Row
                      key={`${f.patrolId}${f.name}`}
                      lead={f.photoId ? <Photo id={f.photoId} alt="" still className="size-12 rounded-xl" /> : <span className="grid size-8 place-items-center rounded-full bg-stop text-white" aria-hidden><ExclamationMark size={18} weight="bold" /></span>}
                      title={sayAgain(f.note, t)}
                      sub={<Where name={f.name} by={first(f.round.guard)} at={f.at} />}
                      onClick={() => setPicked(f.round.id)}
                    />
                  ))}
                </Rows>
              </Section>
            )}
          </div>
          <RoundPanel round={items.find((r) => r.id === picked) ?? null} id={picked} loading={query.isFetching} onClose={() => setPicked(null)} onPoints={() => { setPicked(null); onPoints() }} />
        </div>
      )}
    </Await>
  )
}

const Where = ({ name, by, at }: { name: string; by: string; at: Date }) => {
  const { ago } = useWords()
  return <>{name}<span className="block text-ink-3">{by}, {ago(at)}</span></>
}

/** Somebody is out there this minute. */
function Walking({ round: r, onOpen }: { round: Round; onOpen: () => void }) {
  const { t, time } = useWords()
  return (
    <button type="button" onClick={onOpen} className="flex w-full items-center gap-3.5 rounded-card bg-enamel-soft px-4 py-3 text-left text-enamel-text transition-transform duration-100 active:scale-[0.99]">
      <Avatar name={r.guard} photoId={r.guardPhotoId} size={44} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 font-[700]"><Lamp tone="enamel" live />{t(`${first(r.guard)} is on a round now`, `${first(r.guard)} अभी गश्त पर हैं`)}</span>
        <span className="block t-label">{t(`${r.done} of ${r.total} points since ${time(r.startedAt)}`, `${time(r.startedAt)} से ${r.total} में से ${r.done} पॉइंट`)}</span>
      </span>
      <CaretRight size={18} weight="bold" aria-hidden />
    </button>
  )
}

/** The question this page is opened for, answered before anything has to be read off a picture. */
function LastNight({ night: n, usual, onOpen }: { night: Night<Round>; usual: number | null; onOpen: (id: string) => void }) {
  const { t, time, length } = useWords()
  const count = n.late.length
  const cut = n.late.filter((r) => r.status === 'incomplete')
  const wrong = n.late.flatMap((r) => r.scans.filter((s) => !s.ok).map((s) => ({ ...s, id: r.id })))
  const list = (names: string[]) => (names.length > 2 ? t(`${names.slice(0, 2).join(', ')} and ${names.length - 2} more`, `${names.slice(0, 2).join(', ')} और ${names.length - 2}`) : names.join(t(' and ', ' और ')))
  return (
    <section>
      <h2 className="t-display text-[clamp(1.75rem,1.2rem+2vw,2.5rem)]">
        {count === 0 ? t('Nobody walked last night', 'कल रात कोई गश्त नहीं हुई') : count === 1 ? t('One round last night', 'कल रात एक गश्त हुई') : t(`${count} rounds last night`, `कल रात ${count} गश्त हुईं`)}
      </h2>
      <ul className="mt-3 space-y-1">
        {usual !== null && count < usual && <Said tone="bay">{t(`Usually there are ${usual}`, `आमतौर पर ${usual} होती हैं`)}</Said>}
        {n.gap && count > 0 && (n.long ? <Said tone="stop">{t(`Nobody walked from ${time(n.gap.from)} to ${time(n.gap.to)}, ${length(n.gap.to - n.gap.from)}`, `${time(n.gap.from)} से ${time(n.gap.to)} तक कोई नहीं गया, ${length(n.gap.to - n.gap.from)}`)}</Said> : <Said tone="go">{t(`Never more than ${length(n.gap.to - n.gap.from)} without a round`, `${length(n.gap.to - n.gap.from)} से ज़्यादा खाली नहीं रहा`)}</Said>)}
        {count > 0 && !cut.length && <Said tone="go">{t('Every point was checked each time', 'हर बार सभी पॉइंट देखे गए')}</Said>}
        {cut.map((r) => <Said key={r.id} tone="bay" onClick={() => onOpen(r.id)}>{t(`${list(r.missed)} left out at ${time(r.startedAt)}`, `${time(r.startedAt)} पर ${list(r.missed)} छूटा`)}{r.reason && `. ${sayAgain(r.reason, t)}`}</Said>)}
        {wrong.map((s) => <Said key={s.id + s.name} tone="stop" onClick={() => onOpen(s.id)}>{s.name}: {sayAgain(s.note, t)}</Said>)}
      </ul>
    </section>
  )
}

function Said({ tone, children, onClick }: { tone: Tone; children: ReactNode; onClick?: () => void }) {
  const inner = (
    <>
      <Lamp tone={tone} size={11} className="mt-[0.4em]" />
      <span className="min-w-0 text-left [overflow-wrap:anywhere]">{children}</span>
      {onClick && <CaretRight size={15} weight="bold" className="mt-[0.35em] shrink-0 text-ink-3" aria-hidden />}
    </>
  )
  const look = 'flex items-start gap-3 text-[1.0625rem] font-[580] leading-snug'
  return <li>{onClick ? <button type="button" onClick={onClick} className={cx(look, '-mx-2 min-h-10 rounded-xl px-2 py-1.5 hover:bg-slab/60')}>{inner}</button> : <p className={cx(look, 'py-1.5')}>{inner}</p>}</li>
}

const Waiting = () => (
  <div className="space-y-6">
    <Skeleton className="h-10 w-72" />
    <Skeleton className="h-6 w-96 max-w-full" />
    <Skeleton className="h-96 rounded-card" />
  </div>
)
