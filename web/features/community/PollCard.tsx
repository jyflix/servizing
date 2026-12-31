import { CheckCircle, EyeSlash, LockSimple } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { plural } from '@shared/money'
import { HOUR } from '@shared/time'
import { useMe } from '@/app/me'
import { useAct, useApi, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useNow } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { fade } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Meter } from '@/ui/charts'
import { Status } from '@/ui/Lamp'
import { Ticker } from '@/ui/Moments'
import { Plate } from '@/ui/Plate'
import { Confirm } from '@/ui/Sheet'
import { Prose } from './NoticePaper'
import { Tank } from './Tank'
import { onDay, onDayHi, type T } from './words'

export type Poll = Out['community']['polls']['open'][number]
const pct = (n: number) => `${Math.round(n)}%`

/** What a closed poll decided, in a line. */
export function outcome(p: Poll, t: T): string {
  if (!p.flatsVoted) return t('Nobody voted', 'किसी ने वोट नहीं दिया')
  const top = Math.max(...p.options.map((o) => o.votes ?? 0))
  const won = p.options.filter((o) => o.votes === top)
  return won.length > 1 ? t(`Tied: ${won.map((o) => o.label).join(' and ')}`, `बराबरी: ${won.map((o) => o.label).join(' और ')}`) : t(`${won[0]!.label}, with ${won[0]!.pct}%`, `${won[0]!.label}, ${won[0]!.pct}% के साथ`)
}

/**
 * One question. A flat answers by tapping, and the same rows it tapped fill up like the tanks on the roof with what everyone
 * has said so far. The vote can be moved until the poll closes.
 */
export function PollCard({ poll, bare }: { poll: Poll; bare?: boolean }) {
  const api = useApi()
  const me = useMe()
  const { t, day, time, length } = useWords()
  const now = useNow(60_000)
  // The server answers a vote with the fresh count, which beats waiting for the list to come round again.
  const [latest, setLatest] = useState<Poll | null>(null)
  useEffect(() => setLatest(null), [poll])
  const p = latest ?? poll
  const able = p.myFlats.filter((f) => f.canVote)
  const [unitId, setUnitId] = useState((able.find((f) => !f.optionId) ?? able[0] ?? p.myFlats[0])?.unitId ?? '')
  const flat = p.myFlats.find((f) => f.unitId === unitId)
  const [tapped, setTapped] = useState<string | null>(null)
  const [rise, setRise] = useState(false)
  const vote = useAct(api.community.vote.mutationOptions(), { touch: ['community'], feel: 'yes' })
  const resident = me.active.role === 'resident'
  const seen = !p.resultsHidden && (!resident || !p.open || Boolean(flat?.optionId) || !able.length)
  const chosen = tapped ?? flat?.optionId ?? null
  const left = p.closesAt.getTime() - now

  const choose = async (optionId: string) => {
    if (!flat?.canVote || vote.busy || optionId === flat.optionId) return
    haptic('light')
    setTapped(optionId)
    if (!seen) setRise(true)
    const next = await vote.run({ pollId: p.id, unitId: flat.unitId, optionId })
    if (next) setLatest(next)
    else setRise(false)
    setTapped(null)
  }

  return (
    <article className={cx(!bare && 'card overflow-hidden px-5 pb-5 pt-5')} aria-label={p.question}>
      <header>
        {!bare && <h2 className="text-[1.375rem] font-[760] leading-[1.18] [font-stretch:108%] [overflow-wrap:anywhere]">{p.question}</h2>}
        {p.detail && <Prose text={p.detail} className="mt-2 !space-y-2 !text-[0.9375rem] text-ink-2" />}
        {able.length > 1 && (
          <div role="radiogroup" aria-label={t('Voting for', 'किसका वोट')} className="mt-4 flex flex-wrap items-center gap-2">
            {p.myFlats.map((f) => (
              <button key={f.unitId} type="button" role="radio" aria-checked={f.unitId === unitId} disabled={!f.canVote} onClick={() => { setUnitId(f.unitId); setRise(false) }} className={cx('flex min-h-11 items-center gap-2 rounded-2xl px-2.5 disabled:opacity-45', f.unitId === unitId ? 'bg-enamel-soft shadow-[inset_0_0_0_2px_var(--enamel-text)]' : 'bg-slab')}>
                <Plate label={f.unit} size="s" />
                <span className="t-small">{f.optionId ? t('voted', 'वोट हो गया') : t('to vote', 'वोट बाकी')}</span>
              </button>
            ))}
          </div>
        )}
      </header>

      <div role={flat?.canVote ? 'radiogroup' : 'list'} aria-label={p.question} className="-mx-2 mt-4">
        {p.options.map((o, i) => {
          const mine = chosen === o.id
          const inner = (
            <>
              <Tank level={seen ? o.pct : null} mine={mine} rise={rise} order={i} size={p.options.length > 5 ? 44 : 54} />
              <span className="min-w-0 flex-1">
                <span className={cx('block text-[1.0625rem] leading-snug [overflow-wrap:anywhere]', mine ? 'font-[720]' : 'font-[600]')}>{o.label}</span>
                <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-ink-2 t-small">
                  {seen && <span>{t(plural(o.votes ?? 0, 'flat'), `${o.votes ?? 0} फ्लैट`)}</span>}
                  {mine && flat && <span className="flex items-center gap-1 font-[660] text-enamel-text"><CheckCircle size={15} weight="fill" aria-hidden />{t(`${flat.unit} chose this`, `${flat.unit} की पसंद`)}</span>}
                </span>
              </span>
              {seen && <Ticker value={o.pct ?? 0} format={pct} className={cx('shrink-0 text-[1.625rem] t-figure', !mine && 'text-ink-2')} />}
            </>
          )
          const look = 'flex w-full items-center gap-3.5 rounded-2xl px-2 py-2 text-left'
          return flat?.canVote ? (
            <button key={o.id} type="button" role="radio" aria-checked={mine} aria-busy={tapped === o.id || undefined} onClick={() => void choose(o.id)} className={cx(look, 'transition-[background-color,transform] duration-100 hover:bg-slab/50 active:scale-[0.99] active:bg-slab')}>{inner}</button>
          ) : (
            <div key={o.id} role="listitem" className={look}>{inner}</div>
          )
        })}
      </div>

      <footer className="mt-4 space-y-3 border-t border-line pt-4">
        {!resident && <Turnout poll={p} />}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-ink-2 t-label">
          {p.open && left < 48 * HOUR && <Status tone="bay">{t(`Closes in ${length(left)}`, `${length(left)} में बंद`)}</Status>}
          <p className="min-w-0 flex-1 basis-60">
            {p.open
              ? t(`${p.ownersOnly ? 'One vote for each flat, by its owner.' : 'One vote for each flat, by any adult living there or its owner.'} Open until ${day(p.closesAt)}, ${time(p.closesAt)}.`, `${p.ownersOnly ? 'हर फ्लैट का एक वोट, सिर्फ़ मालिक दे सकते हैं।' : 'हर फ्लैट का एक वोट, घर का कोई भी बड़ा दे सकता है।'} ${day(p.closesAt)}, ${time(p.closesAt)} तक खुला।`)
              : t(`Closed ${onDay(day(p.closesAt))}. ${plural(p.flatsVoted, 'flat')} voted, out of ${p.flatsOccupied}.`, `${onDayHi(day(p.closesAt))} बंद हुआ। ${p.flatsOccupied} में से ${p.flatsVoted} फ्लैट ने वोट दिया।`)}
          </p>
        </div>
        {resident && p.open && (
          <AnimatePresence mode="wait" initial={false}>
            <motion.p key={`${unitId}${Boolean(flat?.optionId)}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade} role="status" className="flex items-start gap-2 text-ink-2 t-label">
              {!flat?.canVote && flat?.why ? (
                <><LockSimple size={17} weight="fill" className="mt-px shrink-0 text-ink-3" aria-hidden />{whyNot(flat.why, flat.unit, t)}</>
              ) : p.resultsHidden ? (
                <><EyeSlash size={17} weight="bold" className="mt-px shrink-0 text-ink-3" aria-hidden />{flat?.optionId ? t('Your vote is in. The count opens for everyone when the poll closes.', 'आपका वोट हो गया। गिनती वोटिंग बंद होने पर सबको दिखेगी।') : t('Nobody sees the count until the poll closes.', 'वोटिंग बंद होने तक गिनती किसी को नहीं दिखेगी।')}</>
              ) : flat?.optionId ? (
                t(`${plural(p.flatsVoted, 'flat has', 'flats have')} voted so far. You can change yours until it closes.`, `अब तक ${p.flatsVoted} फ्लैट ने वोट दिया। बंद होने तक आप अपना वोट बदल सकते हैं।`)
              ) : p.flatsVoted ? (
                t(`${plural(p.flatsVoted, 'flat has', 'flats have')} voted so far. Tap your answer to see the count.`, `अब तक ${p.flatsVoted} फ्लैट ने वोट दिया। गिनती देखने के लिए अपना जवाब चुनें।`)
              ) : (
                t('Nobody has voted yet. Tap an answer to be the first.', 'अभी किसी ने वोट नहीं दिया। पहला वोट आपका हो सकता है।')
              )}
            </motion.p>
          </AnimatePresence>
        )}
        {me.can('poll.manage') && p.open && <CloseIt poll={p} />}
      </footer>
    </article>
  )
}

const whyNot = (why: string, unit: string, t: T) =>
  why.startsWith('Only the owner') ? t(why, `इस पर सिर्फ़ ${unit} के मालिक वोट दे सकते हैं।`) : why.startsWith('A grown-up') ? t(why, 'वोट घर के किसी बड़े को देना है।') : t(why, 'यह वोटिंग बंद हो चुकी है।')

function Turnout({ poll: p }: { poll: Poll }) {
  return (
    <div>
      <p className="mb-2 flex items-baseline justify-between gap-3 t-label"><span>{plural(p.flatsVoted, 'flat has', 'flats have')} voted, out of {p.flatsOccupied}</span><span className="font-[700] t-num">{p.turnoutPct}%</span></p>
      <Meter value={p.turnoutPct} label="Flats that have voted" />
      {p.resultsHidden && <p className="mt-2.5 flex items-center gap-2 text-ink-2 t-label"><EyeSlash size={17} weight="bold" className="shrink-0 text-ink-3" aria-hidden />The count stays hidden from everyone, you included, until it closes.</p>}
    </div>
  )
}

function CloseIt({ poll: p }: { poll: Poll }) {
  const api = useApi()
  const [ask, setAsk] = useState(false)
  const close = useAct(api.community.closePoll.mutationOptions(), { touch: ['community'], done: 'Closed. The result stands.', onDone: () => setAsk(false) })
  return (
    <>
      <Button size="s" tone="slab" onClick={() => setAsk(true)}>Close it now</Button>
      <Confirm open={ask} onClose={() => setAsk(false)} title="Close this poll now?" yes="Close it" busy={close.busy} onYes={() => void close.run({ pollId: p.id })} body={`${plural(p.flatsVoted, 'flat has', 'flats have')} voted out of ${p.flatsOccupied}. Nobody can vote or change a vote after this, and it cannot be opened again.`} />
    </>
  )
}
