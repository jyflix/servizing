import { ArrowRight, HandPalm, UserCheck } from '@phosphor-icons/react'
import { useMe, useSociety } from '@/app/me'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useWide } from '@/lib/hooks'
import { useMorph } from '@/lib/nav'
import { sound } from '@/lib/sound'
import { Button } from '@/ui/Button'
import { CallButton } from '@/ui/Call'
import { Status } from '@/ui/Lamp'
import { ActionBar } from '@/ui/Page'
import { HandedBack } from './HandedBack'
import { useLastTime } from './known'
import { Room } from './Room'
import { first, lampOf, nameOf, often, stateFace, useUpkeepWords, whereOf, type Order } from './words'

/** Before the first question: which machine, where it is, and how much there is to look at. */
export function Cover({ order: w, here, onStart, onStuck }: { order: Order; here: string; onStart: () => void; onStuck: () => void }) {
  const words = useUpkeepWords()
  const { t, say, range, due, on, skill } = words
  const me = useMe()
  const wide = useWide()
  const { helpdesk } = useSociety()
  const last = useLastTime(w)
  const morph = useMorph(here)
  // With a colleague, by name or because they have begun. It can be taken over, but not by accident.
  const other = w.mine || w.back ? null : w.assignee
  const start = () => {
    haptic('light')
    sound.unlock()
    onStart()
  }
  const facts = (
    <>
      <h2 className="t-title">{nameOf(w, words)}</h2>
      <p className="mt-1 text-lg text-ink-2">{w.asset ? `${say(w.title)}, ${whereOf(w, words)}` : whereOf(w, words)}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Status tone={w.late ? 'stop' : w.daysLeft === 0 ? 'bay' : 'off'}>{w.late ? due(w.daysLeft) : t(`Due ${due(w.daysLeft)}`, `${due(w.daysLeft)} करनी है`)}</Status>
        {w.assetStatus && w.assetStatus !== 'running' && <Status tone={stateFace[w.assetStatus].tone}>{t(stateFace[w.assetStatus].en, stateFace[w.assetStatus].hi)}</Status>}
      </div>
      {last && <p className={cx('mt-3 font-[580]', last.problems.length ? 'text-stop-text' : 'text-ink-2')}>{last.problems.length ? t(`Last time, ${on(last.doneAt!)}: ${words.problem(last.problems[0]!)}`, `पिछली बार, ${on(last.doneAt!)}: ${words.problem(last.problems[0]!)}`) : t(`Last time, ${on(last.doneAt!)}, all was well`, `पिछली बार, ${on(last.doneAt!)}, सब ठीक था`)}</p>}
    </>
  )
  const list = (
    <section>
      <h3 className="mb-2 px-1 t-heading">{t('What to look at', 'क्या-क्या देखना है')}</h3>
      <ol className="card ruled">
        {w.checks.map((c, i) => (
          <li key={c.id} className="flex min-h-14 items-center gap-3.5 px-4 py-2.5">
            <span className="w-5 shrink-0 text-center font-[700] text-ink-3 t-num">{i + 1}</span>
            <span className="min-w-0 flex-1 font-[600] leading-snug">{say(c.label)}</span>
            {c.kind === 'number' && range(c) && <span className="shrink-0 text-ink-2 t-label t-num">{range(c)}</span>}
          </li>
        ))}
      </ol>
    </section>
  )
  const action = w.canDo ? (
    <ActionBar>
      <Button size="xl" full tone={other || w.back ? 'slab' : 'go'} after={ArrowRight} onClick={start}>{other ? t('Take it over', 'आप कर लें') : w.back ? t('Do it after all', 'अब कर लें') : t('Start', 'शुरू करें')}</Button>
      {/* In sight at once: whoever needs it stands before a locked door, and has not come to read the list. */}
      {!w.back && !other && !me.can('asset.manage') && <Button tone="ghost" full icon={HandPalm} className="-mb-1.5 mt-1.5" onClick={onStuck}>{t('I cannot do this one', 'यह जांच नहीं हो पाएगी')}</Button>}
    </ActionBar>
  ) : !w.back && (
    <div className="flex items-start gap-3 rounded-card bg-slab/70 p-4 text-ink-2">
      <HandPalm size={26} weight="duotone" className="shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-[600]">{w.assignee ? t(`${w.assignee} has this one. ${w.everyDays ? `${often(w.everyDays, t)}.` : ''}`, `यह ${w.assignee} के पास है। ${w.everyDays ? `${often(w.everyDays, t)}।` : ''}`) : t(`Anyone who can do this trade may take it: ${skill(w.skill ?? '').toLowerCase()}.`, `इसे यही कर सकते हैं: ${skill(w.skill ?? '')}।`)}</p>
        {me.active.role === 'technician' && helpdesk.phone && <CallButton phone={helpdesk.phone} name={t('the office', 'ऑफिस')} full className="mt-3" />}
      </div>
    </div>
  )
  return (
    <div className={cx(wide ? 'grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-start gap-8' : 'space-y-5')}>
      {!wide && <HandedBack order={w} />}
      <div style={morph} className="card overflow-clip">
        <Room kind={w.kind} height={wide ? 250 : 200} lamp={{ tone: lampOf(w.assetStatus) }} code={w.assetCode} />
        <div className="p-5">{facts}</div>
      </div>
      <div className="space-y-5">
        {wide && <HandedBack order={w} />}
        {other && (w.canDo || w.status === 'in_progress') && <p className="flex items-center gap-3 rounded-card bg-enamel-soft p-4 font-[620] text-enamel-text"><UserCheck size={26} weight="fill" className="shrink-0" aria-hidden />{w.startedAt ? t(`${first(other)} started this ${on(w.startedAt)} at ${words.time(w.startedAt)}`, `${first(other)} ने यह ${on(w.startedAt)} ${words.time(w.startedAt)} पर शुरू की`) : w.status === 'in_progress' ? t(`${first(other)} is on this`, `यह ${first(other)} कर रहे हैं`) : t(`This one is with ${first(other)}`, `यह ${first(other)} के पास है`)}</p>}
        {list}
        {wide && action}
      </div>
      {/* On a phone it belongs to the whole page. Inside the list it could not rise above it, and would be cut off on a small screen. */}
      {!wide && action}
    </div>
  )
}
