import { Star } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { useAct, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useWords } from '@/lib/i18n'
import { spring } from '@/motion/tokens'
import { Avatar } from '@/ui/Avatar'
import { Button } from '@/ui/Button'
import { Field, Textarea } from '@/ui/Form'
import { useKeep } from './acts'
import { ThankArt } from './ThankArt'
import { firstOf, starWords, thanksFace, type Detail, type Thanks } from './words'

/** Five stars, to give or to read. */
export function Stars({ value, onChange, size = 22, label }: { value: number; onChange?: (n: number) => void; size?: number; label: string }) {
  if (!onChange)
    return (
      <span role="img" aria-label={label} className="inline-flex gap-0.5">
        {[1, 2, 3, 4, 5].map((n) => <Star key={n} size={size} weight={n <= value ? 'fill' : 'regular'} className={n <= value ? 'text-bay' : 'text-ink-3'} aria-hidden />)}
      </span>
    )
  return (
    <div role="radiogroup" aria-label={label} className="flex justify-between">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={n === value} aria-label={`${n} / 5`} onClick={() => { haptic('light'); onChange(n) }} className="grid size-14 place-items-center rounded-2xl active:scale-90">
          <motion.span initial={false} animate={{ scale: n <= value ? 1 : 0.86 }} transition={{ ...spring.lively, delay: n <= value ? n * 0.025 : 0 }} className="grid">
            <Star size={44} weight={n <= value ? 'fill' : 'regular'} className={n <= value ? 'text-bay' : 'text-ink-3'} aria-hidden />
          </motion.span>
        </button>
      ))}
    </div>
  )
}

/** After the stamp: how was it, and would you like to thank them. A card reaches the person who did the work, by name. */
export function Rating({ ticket: x, onDone }: { ticket: Detail; onDone: () => void }) {
  const api = useApi()
  const { t } = useWords()
  const keep = useKeep()
  const [stars, setStars] = useState(0)
  const [thanks, setThanks] = useState<Thanks | null>(null)
  const [note, setNote] = useState('')
  const who = x.assignee ? firstOf(x.assignee.name) : null
  const glad = stars >= 4
  const send = useAct(api.tickets.rate.mutationOptions(), {
    touch: ['tickets'],
    feel: 'yes',
    done: (_, sent) => (sent.thanks && who ? t(`Your card is with ${who}`, `आपका कार्ड ${who} को मिल गया`) : t('Thank you for telling us', 'बताने के लिए धन्यवाद')),
    onDone: (now) => {
      keep(now)
      onDone()
    },
  })
  return (
    <section className="card p-5" aria-label={t('Rate the work', 'काम को रेट करें')}>
      <div className="flex items-center gap-3">
        {x.assignee && <Avatar name={x.assignee.name} size={44} />}
        <h2 className="t-title">{who ? t(`How did ${who} do?`, `${who} का काम कैसा रहा?`) : t('How was the work?', 'काम कैसा रहा?')}</h2>
      </div>
      <div className="mt-4">
        <Stars value={stars} onChange={(n) => { setStars(n); if (n < 4) setThanks(null) }} label={t('Stars', 'स्टार')} />
        <p className="mt-1 h-6 text-center font-[640]" aria-live="polite">{stars ? t(starWords[stars - 1]!.en, starWords[stars - 1]!.hi) : ''}</p>
      </div>
      <AnimatePresence initial={false}>
        {stars > 0 && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} transition={spring.calm} className="-mx-5 overflow-hidden px-5">
            {glad && who && (
              <div className="pt-3">
                <p className="mb-2 t-label">{t(`Send ${who} a card`, `${who} को एक कार्ड भेजें`)}</p>
                <div role="group" aria-label={t('Thank-you cards', 'धन्यवाद कार्ड')} className="scroll-x -mx-5 flex gap-2.5 px-5 pb-1">
                  {(Object.keys(thanksFace) as Thanks[]).map((k) => {
                    const f = thanksFace[k]
                    const on = thanks === k
                    return (
                      <button key={k} type="button" aria-pressed={on} onClick={() => { haptic('light'); setThanks(on ? null : k) }} className={cx('w-[9.25rem] shrink-0 overflow-hidden rounded-2xl text-left transition-[transform,box-shadow] duration-100 active:scale-[0.97]', on ? 'shadow-[0_0_0_3px_var(--enamel-text)]' : 'shadow-[0_0_0_1px_var(--line)]')}>
                        <ThankArt kind={k} className="block h-[4.75rem] w-full" />
                        <span className="block px-3 py-2 t-label" style={{ background: f.ink, color: '#fff' }}>{t(f.en, f.hi)}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
            <Field label={glad ? t('Add a line', 'कुछ लिखें') : t('What should have been better?', 'क्या बेहतर हो सकता था?')} optional className="pt-4">
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2} />
            </Field>
            <Button size="l" full className="mt-4" busy={send.busy} onClick={() => void send.run({ ticketId: x.id, stars, note, thanks: thanks ?? undefined })}>
              {thanks ? t('Send stars and card', 'स्टार और कार्ड भेजें') : t('Send', 'भेजें')}
            </Button>
          </motion.div>
        )}
      </AnimatePresence>
      <Button tone="ghost" full className="mt-1.5" onClick={onDone}>
        {t('Not now', 'अभी नहीं')}
      </Button>
    </section>
  )
}

/** What was said about the work, once it has been said. */
export function Rated({ ticket: x }: { ticket: Detail }) {
  const { t } = useWords()
  if (x.rating === null) return null
  const sent = x.events.findLast((e) => e.kind === 'rated')?.data?.thanks as Thanks | null | undefined
  const card = sent ? thanksFace[sent] : null
  return (
    <div className="card flex min-h-24 overflow-hidden">
      <div className="min-w-0 flex-1 self-center py-4 pl-5 pr-4">
        <Stars value={x.rating} label={t(`${x.rating} of 5 stars`, `5 में से ${x.rating} स्टार`)} />
        <p className="mt-1.5 t-label text-ink-2 [overflow-wrap:anywhere]">{x.ratingNote || t(starWords[x.rating - 1]!.en, starWords[x.rating - 1]!.hi)}</p>
      </div>
      {card && sent && <span className="relative w-32 shrink-0"><ThankArt kind={sent} className="absolute inset-0 size-full" /></span>}
    </div>
  )
}
