import { ArrowRight, CheckCircle } from '@phosphor-icons/react'
import { useBase } from '@/app/base'
import type { Out } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { Button, ButtonLink } from '@/ui/Button'
import { followWords, MeToo } from './Follow'
import { Track } from './Journey'
import { nearness, placeHi } from './places'
import { PromiseClock } from './PromiseClock'
import type { Problem } from './raise'
import { saysNow, titleOf } from './words'

type Common = Out['tickets']['common']['items'][number]

/** What neighbours have already reported that sounds like this, the same spot first. */
export const likeIt = (all: Common[], p: Problem, place: string): Common[] =>
  all
    .filter((x) => x.category === p.category.id && x.sub === p.sub.id && nearness(x.place, place) > 0)
    .sort((a, b) => nearness(b.place, place) - nearness(a.place, place))
    .slice(0, 3)

/** Somebody got here first. Joining them is one tap, tells the office how many people it troubles, and saves the crew two trips. */
export function Same({ list, onDifferent, onJoined }: { list: Common[]; onDifferent: () => void; onJoined: () => void }) {
  const base = useBase()
  const { t } = useWords()
  return (
    <div className="space-y-4">
      {list.map((x) => {
        const mine = x.raisedByMe
        return (
          <article key={x.id} className="card overflow-hidden p-5">
            <h2 className="t-title [overflow-wrap:anywhere]">{titleOf(x, t)}</h2>
            <p className="mt-1 t-label text-ink-2">{t(x.place, placeHi(x.place))}. {saysNow(x, t)}</p>
            <div className="mt-5"><Track ticket={x} small /></div>
            <PromiseClock ticket={x} className="mt-5 border-t border-line pt-4" />
            <p className="mt-4 font-[620]">{mine ? t('You reported this one yourself.', 'यह आपने ही बताया था।') : followWords(x.followers, t)}</p>
            <div className="mt-3">
              {mine ? (
                <ButtonLink to={`${base}/complaints/${x.id}`} size="l" full>{t('See how it is going', 'देखें कहां तक पहुंचा')}</ButtonLink>
              ) : x.following ? (
                <div className="grid gap-2.5">
                  <p className="flex items-center gap-2 font-[620] text-go-text"><CheckCircle size={22} weight="fill" aria-hidden />{t('You will hear when it is fixed.', 'ठीक होने पर आपको खबर मिलेगी।')}</p>
                  <ButtonLink to={`${base}/complaints/${x.id}`} size="l" full>{t('See how it is going', 'देखें कहां तक पहुंचा')}</ButtonLink>
                </div>
              ) : (
                <MeToo big ticketId={x.id} following={false} followers={x.followers} onDone={onJoined} />
              )}
            </div>
          </article>
        )
      })}
      <Button tone="ghost" size="l" full after={ArrowRight} onClick={onDifferent}>{t('Mine is a different problem', 'मेरी दिक्कत अलग है')}</Button>
    </div>
  )
}
