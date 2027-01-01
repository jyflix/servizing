import { ArrowUUpLeft, ArrowUUpRight, CaretRight, CheckCircle, CopySimple, Moon, ShieldWarning, WarningCircle } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { plural } from '@shared/money'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useWide } from '@/lib/hooks'
import { arrowKeys, tabStop } from '@/lib/keys'
import { spring } from '@/motion/tokens'
import { Button, IconButton } from '@/ui/Button'
import { Select } from '@/ui/Form'
import { Sheet } from '@/ui/Sheet'
import { patchStyle } from './Days'
import type { Brush, Warning } from './roster'
import type { RosterDraft } from './useRosterDraft'
import { BRUSHES, first, hoursShort, shiftFace, startsAt, useDays } from './words'

/** The five things a day can be. The one that is picked up is what the next tap paints. */
export function Palette({ brush, onBrush, compact }: { brush: Brush; onBrush: (b: Brush) => void; compact?: boolean }) {
  const { t, pick, lang } = useDays()
  return (
    <div role="radiogroup" aria-label={t('Shift to paint', 'कौन सी शिफ्ट भरनी है')} onKeyDown={arrowKeys} className="grid min-w-0 flex-1 grid-cols-5 gap-1.5 min-[900px]:gap-2">
      {BRUSHES.map((s, i) => {
        const f = shiftFace[s]
        const on = brush.shift === s
        return (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={s === 'OFF' ? t('Day off', 'छुट्टी का दिन') : `${pick(f)}, ${hoursShort(s, lang)}`}
            aria-keyshortcuts={f.key}
            tabIndex={tabStop(on, i, true)}
            onClick={() => { haptic('tap'); onBrush({ ...brush, shift: s }) }}
            className={cx('relative flex min-w-0 items-center rounded-2xl text-left leading-tight outline-offset-2 transition-transform duration-100 active:scale-95', compact ? 'h-14 flex-col justify-center gap-0.5 px-0.5 text-center' : 'h-14 gap-2.5 px-3 @max-[57rem]:flex-col @max-[57rem]:justify-center @max-[57rem]:gap-0.5 @max-[57rem]:px-1 @max-[57rem]:text-center', on ? 'outline-[3px] outline-ink focus-visible:outline-offset-5 focus-visible:outline-enamel-text' : '')}
            style={patchStyle(s)}
          >
            <f.icon size={compact ? 20 : 22} weight="fill" className="shrink-0" aria-hidden />
            <span className="min-w-0 max-w-full">
              <span className={cx('block truncate font-[680]', compact ? 'text-[length:min(0.8125rem,3.4375vw)]' : '@max-[57rem]:text-[0.875rem]')}>{pick(f)}</span>
              {!compact && <span className="block truncate t-small @max-[57rem]:hidden">{s === 'OFF' ? t('No work', 'काम नहीं') : hoursShort(s, lang)}</span>}
              {compact && s !== 'OFF' && <span className="sr-only">{startsAt(s)}</span>}
            </span>
            {!compact && <kbd aria-hidden className="absolute right-2 top-1.5 font-sans text-[0.6875rem] font-[700] opacity-55 @max-[57rem]:hidden">{f.key}</kbd>}
          </button>
        )
      })}
    </div>
  )
}

/** Where the painted people stand. Mostly nobody touches this: everyone keeps their usual post. */
export function PostPick({ brush, onBrush, posts, className }: { brush: Brush; onBrush: (b: Brush) => void; posts: string[]; className?: string }) {
  const { t } = useDays()
  return (
    <div className={className}>
      <Select aria-label={t('Post', 'जगह')} value={brush.post ?? ''} onChange={(e) => onBrush({ ...brush, post: e.target.value || null })} className="!h-14">
        <option value="">{t('Usual post', 'आम जगह')}</option>
        {posts.map((p) => <option key={p} value={p}>{t(`At ${p}`, p)}</option>)}
      </Select>
    </div>
  )
}

export function HistoryButtons({ d, onCopy, copying }: { d: RosterDraft; onCopy: () => void; copying: boolean }) {
  const { t } = useDays()
  return (
    <div className="flex shrink-0 items-center gap-1">
      <IconButton icon={ArrowUUpLeft} label={t('Undo', 'वापस')} disabled={!d.canUndo} onClick={d.undo} />
      <IconButton icon={ArrowUUpRight} label={t('Redo', 'फिर करें')} disabled={!d.canRedo} onClick={d.redo} />
      <Button size="s" tone="line" icon={CopySimple} busy={copying} onClick={onCopy} title={t('Copy last week', 'पिछला हफ़्ता दोहराएं')} className="ml-1.5 whitespace-nowrap max-[1059px]:!gap-0"><span className="max-[1059px]:sr-only">{t('Copy last week', 'पिछला हफ़्ता दोहराएं')}</span></Button>
    </div>
  )
}

/** What was painted, who will hear of it, and one button that sends it. It is only there while something waits to be saved. */
export function SaveBar({ d, told, busy, undo, onSave, onDiscard, className }: { d: RosterDraft; told: number; busy: boolean; undo?: boolean; onSave: () => void; onDiscard: () => void; className?: string }) {
  const { t } = useDays()
  const n = d.draft.size
  return (
    <AnimatePresence initial={false}>
      {n > 0 && (
        <motion.div initial={{ opacity: 0, y: 28 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 28, transition: { duration: 0.12 } }} transition={spring.calm} className={className}>
          <div className="scheme-dark flex items-center gap-3 rounded-[1.25rem] bg-raised p-2.5 pl-4 shadow-lift">
            <p className="min-w-0 flex-1 leading-snug" aria-live="polite">
              <span className="block font-[680]">{t(plural(n, 'change'), `${n} बदलाव`)}</span>
              <span className="block t-small text-ink-2">{told ? t(`${plural(told, 'person', 'people')} will be told`, told === 1 ? '1 व्यक्ति को खबर जाएगी' : `${told} लोगों को खबर जाएगी`) : t('Nobody’s hours change', 'किसी का समय नहीं बदलता')}</span>
            </p>
            {undo && <IconButton icon={ArrowUUpLeft} label={t('Undo', 'वापस')} disabled={!d.canUndo || busy} onClick={d.undo} />}
            <Button tone="slab" size="s" disabled={busy} onClick={onDiscard}>{t('Discard', 'हटाएं')}</Button>
            <Button busy={busy} onClick={onSave}>{t('Save', 'सेव करें')}</Button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

const face = { night: Moon, gate: ShieldWarning, rest: WarningCircle, off: shiftFace.OFF.icon }

/**
 * Things a supervisor would rather hear now than at two in the morning. None of them stops the roster from being saved. The
 * strip is always there and always one line tall, because the chart below must not move while somebody paints on it.
 */
export function Checks({ list, gate, onGo }: { list: Warning[]; gate: string; onGo: (w: Warning) => void }) {
  const wide = useWide()
  const { t, date, pick } = useDays()
  const [all, setAll] = useState(false)
  const say = (w: Warning) => {
    if (w.kind === 'night') return t(`${date(w.day)}: no guard at night`, `${date(w.day)}: रात में कोई गार्ड नहीं`)
    if (w.kind === 'off') return w.people === 1 ? t(`${first(w.name!)} has no day off`, `${first(w.name!)} की कोई छुट्टी नहीं`) : t(`${w.people} people have no day off`, `${w.people} लोगों की कोई छुट्टी नहीं`)
    if (w.kind === 'gate') return w.shift === 'C' ? t(`${date(w.day)}: nobody at ${gate} at night`, `${date(w.day)}: रात में ${gate} पर कोई नहीं`) : t(`${date(w.day)}: nobody at ${gate} in the ${shiftFace[w.shift!].en.toLowerCase()}`, `${date(w.day)}: ${pick(shiftFace[w.shift!])} में ${gate} पर कोई नहीं`)
    return w.shift === 'A'
      ? t(`${date(w.day)}: ${first(w.name!)}, morning after a night`, `${date(w.day)}: ${first(w.name!)}, रात के बाद सुबह`)
      : t(`${date(w.day)}: ${first(w.name!)}, 3 h rest after a night`, `${date(w.day)}: ${first(w.name!)}, रात के बाद 3 घंटे आराम`)
  }
  if (!list.length)
    return <p className="flex h-12 items-center gap-2.5 rounded-control bg-go-soft px-4 t-label font-[620] text-go-text"><CheckCircle size={20} weight="fill" className="shrink-0" aria-hidden /><span className="truncate">{wide ? t(`${gate} is covered, and everyone gets rest.`, `${gate} पर दिन-रात कोई है, और सबको आराम मिलता है।`) : t('The gate and the rest days are fine.', 'गेट और छुट्टियां, सब ठीक है।')}</span></p>
  const line = (w: Warning, sheet?: boolean) => {
    const I = face[w.kind]
    return (
      <button key={`${w.kind}${w.day}${w.userId ?? w.shift ?? ''}`} type="button" title={say(w)} onClick={() => { setAll(false); onGo(w) }} className={cx('flex min-w-0 items-center gap-2 rounded-[0.7rem] px-2.5 text-left t-label font-[640] hover:bg-bay/25 active:bg-bay/30', sheet ? 'min-h-13 w-full' : wide ? 'h-9 flex-[0_1_auto]' : 'h-11 flex-1')}>
        <I size={18} weight="fill" className="shrink-0" aria-hidden /><span className={sheet ? 'min-w-0 flex-1' : 'truncate'}>{say(w)}</span>{sheet && <CaretRight size={14} weight="bold" className="shrink-0 opacity-60" aria-hidden />}
      </button>
    )
  }
  const shown = wide ? list.slice(0, 3) : list.length === 1 ? list : []
  const more = list.length - shown.length
  return (
    <section aria-label={t('Worth a look', 'ध्यान दें')} className="flex h-12 items-center gap-1 rounded-control bg-bay-soft px-1.5 text-bay-text">
      {shown.map((w) => line(w))}
      {more > 0 && (
        <button type="button" onClick={() => setAll(true)} className={cx('flex min-w-0 items-center gap-2 rounded-[0.7rem] px-2.5 t-label font-[720] hover:bg-bay/25 active:bg-bay/30', wide ? 'ml-auto h-9 shrink-0' : 'h-11 flex-1')}>
          {!wide && <WarningCircle size={19} weight="fill" className="shrink-0" aria-hidden />}
          <span className="truncate">{wide ? t(`${more} more`, `${more} और`) : t(`${more === 1 ? 'One thing' : `${more} things`} to look at`, more === 1 ? '1 बात पर ध्यान दें' : `${more} बातों पर ध्यान दें`)}</span>
          <CaretRight size={14} weight="bold" className={cx('shrink-0 opacity-60', !wide && 'ml-auto')} aria-hidden />
        </button>
      )}
      <Sheet open={all} onClose={() => setAll(false)} title={t('Worth a look', 'ध्यान दें')} sub={t('The roster can be saved all the same.', 'रोस्टर फिर भी सेव हो सकता है।')} width={460}>
        <div className="space-y-1 rounded-card bg-bay-soft p-1.5 text-bay-text">{list.map((w) => line(w, true))}</div>
      </Sheet>
    </section>
  )
}
