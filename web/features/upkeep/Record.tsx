import { CaretRight, Check, Prohibit, UserCheck, X } from '@phosphor-icons/react'
import { Link } from 'react-router'
import { daysBetween, istDay } from '@shared/time'
import { useBase } from '@/app/base'
import { cx } from '@/lib/cx'
import { useWide } from '@/lib/hooks'
import { goto, useMorph } from '@/lib/nav'
import { Photo } from '@/ui/Photo'
import { Facts } from '@/ui/Surface'
import { useMachine } from './known'
import { RangeBar } from './RangeBar'
import { Room } from './Room'
import { first, nameOf, useUpkeepWords, whereOf, withUnit, type Order, type Work } from './words'

/** How it ended and which machine it was. The list it was opened from knows that much already. */
export function RecordHead({ work: w, here }: { work: Pick<Work, 'status' | 'problems' | 'kind' | 'asset' | 'assetId' | 'title' | 'place'>; here: string }) {
  const words = useUpkeepWords()
  const { t } = words
  const base = useBase()
  const wide = useWide()
  const machine = useMachine(w.assetId)
  const morph = useMorph(here)
  const skipped = w.status === 'skipped'
  const n = w.problems.length
  return (
    <div style={morph} className="card overflow-clip">
      <Room kind={w.kind} height={wide ? 230 : 180} lamp={{ tone: skipped ? 'off' : n ? 'stop' : 'go' }} code={machine?.code} />
      <div className="p-5">
        <h2 className="t-title">{skipped ? t('Left out this time', 'इस बार छोड़ी गई') : n ? t(n === 1 ? 'One thing was not right' : `${n} things were not right`, n === 1 ? 'एक चीज़ ठीक नहीं थी' : `${n} चीज़ें ठीक नहीं थीं`) : t('All was well', 'सब ठीक था')}</h2>
        {w.asset ? (
          <Link to={`${base}/equipment/${w.assetId}`} viewTransition onClick={() => goto('push')} className="-mx-2 mt-1 flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-lg text-ink-2 hover:bg-slab/60">
            <span className="min-w-0">{nameOf(w, words)}, {whereOf(w, words)}</span>
            <CaretRight size={16} weight="bold" className="shrink-0 text-ink-3" aria-hidden />
          </Link>
        ) : (
          <p className="mt-1 text-lg text-ink-2">{whereOf(w, words)}</p>
        )}
      </div>
    </div>
  )
}

/** A check that is over: what every question was answered with, by whom and when. */
export function Record({ order: w, here, passed }: { order: Order; here: string; /** What this person had found wrong when somebody else ended the check, and null when that did not happen. */ passed: string[] | null }) {
  const words = useUpkeepWords()
  const { t, say, range, date, time, length } = words
  const wide = useWide()
  const skipped = w.status === 'skipped'
  const late = w.doneAt ? daysBetween(w.dueOn, istDay(w.doneAt)) : 0
  const took = w.startedAt && w.doneAt ? w.doneAt.getTime() - w.startedAt.getTime() : 0
  return (
    <div className={cx(wide ? 'grid grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] items-start gap-8' : 'space-y-5')}>
      <div className="space-y-5">
        {passed && (
          <div role="status" className="flex items-start gap-3 rounded-card bg-enamel-soft p-4 text-enamel-text">
            <UserCheck size={26} weight="fill" className="shrink-0" aria-hidden />
            <div className="min-w-0">
              <p className="font-[640] leading-snug">{skipped ? t('This one was left out while you were at it. There is nothing more to do.', 'आपके करते-करते यह जांच इस बार के लिए छोड़ दी गई। अब आपको कुछ नहीं करना।') : t(`${first(w.assignee ?? '')} handed this in while you were at it. There is nothing more to do.`, `आपके करते-करते ${first(w.assignee ?? '')} ने यह जांच जमा कर दी। अब आपको कुछ नहीं करना।`)}</p>
              {passed.length > 0 && <p className="mt-1.5">{t(`You had found: ${passed.join(', ')}. Tell your supervisor if it is not in the record below.`, `आपको मिला था: ${passed.join(', ')}। नीचे न लिखा हो तो सुपरवाइज़र को बताएं।`)}</p>}
            </div>
          </div>
        )}
        <RecordHead work={w} here={here} />
        <Facts
          className="px-1"
          items={[
            [t('What', 'क्या'), say(w.title)],
            [skipped ? t('Was with', 'किसके पास थी') : t('Done by', 'किसने की'), w.assignee],
            [skipped ? t('Left out', 'कब छोड़ी') : t('When', 'कब'), w.doneAt && `${date(istDay(w.doneAt))}, ${time(w.doneAt)}`],
            [t('Was due', 'कब की थी'), <span key="due" className={cx(late > 0 && 'text-bay-text')}>{date(w.dueOn)}{late > 0 && t(`, ${late} ${late === 1 ? 'day' : 'days'} late`, `, ${late} दिन देर से`)}</span>],
            [t('Took', 'समय लगा'), !skipped && took >= 60_000 ? length(took) : null],
          ]}
        />
      </div>
      <div className="space-y-5">
        {skipped ? (
          <p className="flex items-start gap-3 rounded-card bg-slab/70 p-4"><Prohibit size={26} weight="duotone" className="shrink-0 text-ink-2" aria-hidden /><span className="min-w-0"><span className="block text-ink-2 t-label">{t('The reason', 'कारण')}</span><span className="block text-[1.0625rem] font-[620]">{say(w.note) || t('None was given', 'नहीं लिखा')}</span></span></p>
        ) : (
          <ul className="card ruled">
            {w.checks.map((c) => (
              <li key={c.id} className="px-4 py-3">
                <div className="flex items-start gap-3">
                  <span className={cx('mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-white', c.ok === false ? 'bg-stop' : 'bg-go')} aria-hidden>{c.ok === false ? <X size={14} weight="bold" /> : <Check size={14} weight="bold" />}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-[620] leading-snug">{say(c.label)}</span>
                    {c.note && <span className="mt-0.5 block text-ink-2 t-label">{say(c.note)}</span>}
                  </span>
                  <span className={cx('shrink-0 text-right font-[700] t-num', c.ok === false && 'text-stop-text')}>{c.kind === 'number' && c.value !== null ? withUnit(c.value, c.unit) : c.ok === false ? t('Not OK', 'ठीक नहीं') : t('OK', 'ठीक')}</span>
                </div>
                {c.kind === 'number' && range(c) && (
                  <div className="mt-1 flex items-center gap-3 pl-9">
                    <RangeBar item={c} value={c.value} className="flex-1" />
                    <span className="shrink-0 text-ink-3 t-small t-num">{range(c)}</span>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {!skipped && w.note && <p className="border-l-[3px] border-slab-2 pl-3.5 text-[1.0625rem] [overflow-wrap:anywhere]">{w.note}</p>}
        {w.photoId && <Photo id={w.photoId} alt={t(`Photo of ${w.asset ?? w.title}`, `${nameOf(w, words)} की फ़ोटो`)} className="aspect-[4/3] w-full" />}
      </div>
    </div>
  )
}
