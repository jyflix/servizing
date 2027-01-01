import { HandHeart, Star } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { fmtMonth } from '@shared/time'
import { useBase } from '@/app/base'
import { TopActions } from '@/app/Shell'
import { useApi, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { Meter } from '@/ui/charts'
import { Await, Empty, Skeleton } from '@/ui/Feedback'
import { Ticker } from '@/ui/Moments'
import { Page } from '@/ui/Page'
import { Row, Rows, Section } from '@/ui/Surface'
import { asWritten } from './jobWords'
import { Stars } from './Rating'
import { ThankCard } from './ThankCard'

type Stats = Out['tickets']['myStats']
const MONTHS_HI = ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर']

/** How the month is going, in the same numbers the manager sees, and the cards people have sent. */
export function MyWork() {
  const api = useApi()
  const { t } = useWords()
  const wide = useWide()
  const stats = useQuery(api.tickets.myStats.queryOptions())
  const cards = useQuery(api.team.kudos.queryOptions())
  return (
    <Page className="min-[900px]:!max-w-[64rem]" title={t('My record', 'मेरा रिकॉर्ड')} actions={<TopActions />}>
      <Await query={stats} skeleton={<div className="space-y-4"><Skeleton className="h-64" /><Skeleton className="h-28" /></div>}>
        {(s) => (
          <div className={wide ? 'grid grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] items-start gap-6' : 'space-y-6'}>
            <div className="space-y-6">
              <Month stats={s} />
              <Reputation stats={s} />
            </div>
            <div className="min-w-0 space-y-6">
              <Section title={t('Thank-you cards', 'धन्यवाद कार्ड')} count={cards.data?.items.length || undefined}>
                <Await query={cards} isEmpty={(d) => !d.items.length} skeleton={<Skeleton className="h-64 w-72" />} empty={<div className="card"><Empty compact icon={HandHeart} title={t('Your first card will hang here', 'आपका पहला कार्ड यहां लगेगा')}>{t('Residents can send one when a job is closed.', 'काम बंद होने पर निवासी कार्ड भेज सकते हैं।')}</Empty></div>}>
                  {(d) => (
                    <ul tabIndex={wide ? undefined : 0} aria-label={t('Thank-you cards', 'धन्यवाद कार्ड')} className={wide ? 'grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-4' : 'scroll-x -mx-4 flex snap-x snap-mandatory gap-3.5 px-4 pb-5'}>
                      {d.items.slice(0, 24).map((c) => <li key={c.id} className={cx('flex', !wide && 'w-[17.5rem] shrink-0 snap-center')}><ThankCard card={c} className="w-full" /></li>)}
                    </ul>
                  )}
                </Await>
              </Section>
              <Said stats={s} />
            </div>
          </div>
        )}
      </Await>
    </Page>
  )
}

function Month({ stats: s }: { stats: Stats }) {
  const { t } = useWords()
  const month = t(fmtMonth(s.month).split(' ')[0]!, MONTHS_HI[Number(s.month.slice(5)) - 1]!)
  return (
    <section className="card p-5">
      <p className="flex items-end gap-3">
        <Ticker value={s.done} className="block text-[4.75rem] font-[820] leading-[0.76] [font-stretch:112%] [&>span]:leading-[0.76]" />
        <span className="text-lg font-[640] leading-tight">{s.done === 1 ? t(`job finished in ${month}`, `काम पूरा, ${month} में`) : t(`jobs finished in ${month}`, `काम पूरे, ${month} में`)}</span>
      </p>
      {s.onTimePct !== null && s.firstVisitPct !== null ? (
        <div className="mt-6 space-y-4">
          <Share label={t('In the promised time', 'वादे के समय में')} pct={s.onTimePct} />
          <Share label={t('Fixed on the first visit', 'पहली बार में ठीक')} pct={s.firstVisitPct} />
        </div>
      ) : (
        <p className="mt-4 text-ink-2">{t('Finish the first job of the month and your numbers start here.', 'महीने का पहला काम पूरा होते ही यहां आंकड़े दिखेंगे।')}</p>
      )}
    </section>
  )
}

function Share({ label, pct }: { label: string; pct: number }) {
  return (
    <div>
      <p className="flex items-baseline justify-between gap-3">
        <span className="font-[600]">{label}</span>
        <span className="text-xl t-figure t-num">{pct}%</span>
      </p>
      <Meter value={pct} tone={pct >= 80 ? 'go' : pct >= 60 ? 'bay' : 'stop'} label={`${label}, ${pct}%`} className="mt-2" />
    </div>
  )
}

/** No average until five people have rated: before that it says more about luck than about the person. */
function Reputation({ stats: s }: { stats: Stats }) {
  const { t } = useWords()
  const have = s.ratings
  const need = have + s.ratingsNeeded
  return (
    <section className="card flex items-center gap-4 p-5">
      {s.rating !== null ? (
        <>
          <span className="text-[2.75rem] t-figure t-num">{s.rating}</span>
          <div className="min-w-0">
            <Stars value={s.rating} label={t(`${s.rating} of 5`, `5 में से ${s.rating}`)} />
            <p className="mt-1 t-label text-ink-2">{t(`From ${s.ratings} residents`, `${s.ratings} निवासियों से`)}</p>
          </div>
        </>
      ) : (
        <div className="w-full">
          <p className="t-heading">{s.ratingsNeeded === 1 ? t('One more rating and your average shows', 'एक और रेटिंग के बाद औसत दिखेगा') : t(`${s.ratingsNeeded} more ratings and your average shows`, `${s.ratingsNeeded} और रेटिंग के बाद औसत दिखेगा`)}</p>
          <p className="mt-3 flex gap-2" role="img" aria-label={t(`${have} of ${need} ratings so far`, `अब तक ${need} में से ${have} रेटिंग`)}>
            {Array.from({ length: need }, (_, i) => <span key={i} className={cx('grid size-10 place-items-center rounded-xl', i < have ? 'bg-bay text-bay-ink' : 'bg-slab text-ink-3')}><Star size={22} weight={i < have ? 'fill' : 'regular'} aria-hidden /></span>)}
          </p>
        </div>
      )}
    </section>
  )
}

function Said({ stats: s }: { stats: Stats }) {
  const base = useBase()
  const { t, day } = useWords()
  if (!s.latestRatings.length) return null
  return (
    <Section title={t('What people said', 'लोगों ने क्या कहा')}>
      <Rows>
        {s.latestRatings.map((r) => <Row key={r.ticketId} to={`${base}/complaints/${r.ticketId}`} chevron={false} title={<span className="flex items-center justify-between gap-3"><Stars value={r.stars} size={18} label={t(`${r.stars} of 5 stars`, `5 में से ${r.stars} स्टार`)} /><span className="t-small text-ink-3">{r.resolvedAt && day(r.resolvedAt)}</span></span>} sub={<>{r.note && <span className="mb-0.5 block text-base text-ink">{r.note}</span>}{asWritten(r.title, t)}</>} />)}
      </Rows>
    </Section>
  )
}
