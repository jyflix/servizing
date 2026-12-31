import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useRef, useState, type ReactNode } from 'react'
import { lights } from '@/art/light'
import { useSociety } from '@/app/me'
import { useAct, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useWords } from '@/lib/i18n'
import { fade, spring } from '@/motion/tokens'
import { Button, ButtonLink } from '@/ui/Button'
import { Await } from '@/ui/Feedback'
import { BackButton } from '@/ui/Page'
import { nextAsk, onDay, onDayHi, ownWords, praise, trouble, useHere } from './words'

const night = lights.night
const LIT = '#ffd36e'

/**
 * One question, once a quarter. The answer is a building: run a thumb up it and the floors light, from nobody home to a full
 * house. Then why, then thanks.
 */
export function PulsePage() {
  const api = useApi()
  const here = useHere()
  const { t, day } = useWords()
  const q = useQuery(api.community.pulse.queryOptions())
  const [sent, setSent] = useState<number | null>(null)
  return (
    <div className="scheme-dark -mb-[calc(var(--tabbar)+0.5rem)] flex min-h-dvh flex-col overflow-clip pb-[var(--tabbar)] text-white min-[900px]:-mb-10 min-[900px]:pb-0" style={{ background: `linear-gradient(${night.sky[0]}, ${night.sky[1]} 58%, ${night.sky[2]})` }}>
      <header className="px-4 pt-[calc(0.75rem+var(--safe-top))] [&_button]:text-white [&_button:hover]:bg-white/15"><BackButton to={here} /></header>
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-6 pb-6">
        <Await query={q} skeleton={<span />}>
          {(p) =>
            sent !== null ? (
              <Thanks score={sent} />
            ) : p.due ? (
              <Ask onSent={setSent} />
            ) : (
              <Closed>
                {p.answer ? (
                  <>
                    <p className="text-[5.5rem] font-[800] leading-none t-num [font-stretch:112%]">{p.answer.score}</p>
                    <p className="mt-2 text-xl font-[680]">{t(`You answered ${onDay(day(p.answer.at))}`, `आपने ${onDayHi(day(p.answer.at))} जवाब दिया`)}</p>
                    {p.answer.comment && <p className="mx-auto mt-3 max-w-[34ch] text-white/80">“{ownWords(p.answer.comment, t)}”</p>}
                    <p className="mt-6 text-white/75">{t(`We ask once every three months. Next time is in ${nextAsk(p.quarter, t)}.`, `हम तीन महीने में एक बार पूछते हैं। अगली बार ${nextAsk(p.quarter, t)} में।`)}</p>
                  </>
                ) : p.asksFrom ? (
                  <>
                    <p className="text-xl font-[640]">{t('Settle in first', 'पहले आराम से बस जाइए')}</p>
                    <p className="mx-auto mt-3 max-w-[34ch] text-white/80">{t(`We ask how life is here once you have lived in the society for a month. For you that is ${onDay(day(p.asksFrom))}.`, `एक महीना यहां रहने के बाद हम पूछते हैं कि यहां रहना कैसा लग रहा है। आपसे ${onDayHi(day(p.asksFrom))} पूछेंगे।`)}</p>
                  </>
                ) : (
                  <p className="text-xl font-[640]">{t('This question is for the people who live here.', 'यह सवाल यहां रहने वालों के लिए है।')}</p>
                )}
              </Closed>
            )
          }
        </Await>
      </div>
    </div>
  )
}

function Closed({ children }: { children: ReactNode }) {
  const here = useHere()
  const { t } = useWords()
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-8 text-center">
      <div>{children}</div>
      <ButtonLink tone="slab" to={here} className="!bg-white/14 !text-white hover:!bg-white/20">{t('Back to the society', 'सोसाइटी पर वापस')}</ButtonLink>
    </div>
  )
}

function Ask({ onSent }: { onSent: (score: number) => void }) {
  const api = useApi()
  const { name } = useSociety()
  const { t, lang } = useWords()
  const [score, setScore] = useState<number | null>(null)
  const [step, setStep] = useState<'score' | 'why'>('score')
  const [picked, setPicked] = useState<string[]>([])
  const [words, setWords] = useState('')
  const send = useAct(api.community.answerPulse.mutationOptions(), { touch: ['community'], feel: 'yes' })
  const glad = (score ?? 0) >= 9
  const chips = glad ? praise : trouble
  const submit = async () => {
    if (score === null) return
    const why = picked.map((p, i) => (i ? p.charAt(0).toLowerCase() + p.slice(1) : p)).join(', ')
    const comment = [why, words.trim()].filter(Boolean).join('. ').slice(0, 500)
    if (await send.run({ score, comment })) onSent(score)
  }
  return (
    <AnimatePresence mode="wait" initial={false}>
      {step === 'score' ? (
        <motion.div key="score" exit={{ opacity: 0, y: -16, transition: { duration: 0.12 } }} className="flex flex-1 flex-col">
          <h1 className="text-center text-[1.75rem] font-[780] leading-[1.12] [font-stretch:110%]">{t(`Would you tell a friend to come and live at ${name}?`, `क्या आप किसी दोस्त को ${name} में रहने की सलाह देंगे?`)}</h1>
          <p className="mt-2 text-center text-white/75">{t('Slide up the building, or tap a floor.', 'उंगली इमारत पर ऊपर ले जाएं, या मंज़िल दबाएं।')}</p>
          <div className="mt-auto flex flex-col pt-5"><Floors value={score} onChange={setScore} onPick={(n) => { setScore(n); setTimeout(() => setStep('why'), 420) }} /></div>
        </motion.div>
      ) : (
        <motion.div key="why" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={spring.calm} className="flex flex-1 flex-col">
          <div className="flex items-end justify-center gap-3">
            <span className="text-[6.5rem] font-[800] leading-[0.82] t-num [font-stretch:110%]">{score}</span>
            <span className="pb-1 text-left leading-tight"><span className="block text-white/75">{t('out of 10', '10 में से')}</span><button type="button" onClick={() => { setStep('score'); setPicked([]) }} className="-ml-1 min-h-11 px-1 font-[680] underline decoration-white/40 underline-offset-4">{t('Change', 'बदलें')}</button></span>
          </div>
          <h1 className="mt-6 text-center text-[1.5rem] font-[760] leading-tight">{glad ? t('What do you like most?', 'सबसे अच्छा क्या लगता है?') : t('What should get better?', 'क्या बेहतर होना चाहिए?')}</h1>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5" role="group" aria-label={t('Reasons', 'कारण')}>
            {chips.map((c) => {
              const on = picked.includes(c.en)
              return <button key={c.en} type="button" aria-pressed={on} onClick={() => { haptic('tap'); setPicked(on ? picked.filter((x) => x !== c.en) : [...picked, c.en]) }} className={cx('min-h-12 rounded-full px-4.5 font-[620] transition-[transform,background-color] duration-100 active:scale-95', on ? 'bg-[#ffd36e] text-[#2a1f00]' : 'bg-white/14')}>{t(c.en, c.hi)}</button>
            })}
          </div>
          <textarea value={words} onChange={(e) => setWords(e.target.value)} maxLength={400} rows={3} lang={lang} aria-label={t('Anything to add', 'कुछ और कहना है')} placeholder={t('Say more, if you like', 'चाहें तो और बताएं')} className="mt-5 w-full resize-none rounded-2xl bg-white/12 px-4 py-3 leading-snug text-white outline-none placeholder:text-white/60 focus:shadow-[inset_0_0_0_2px_#fff]" />
          <Button size="l" full busy={send.busy} className="mt-4 !bg-white !text-[#14201a]" onClick={() => void submit()}>{t('Send', 'भेजें')}</Button>
          <p className="mt-3 text-center text-white/70 t-small">{t('The office sees your name, so it can call you back. Everyone else only sees the words.', 'ऑफिस को आपका नाम दिखेगा, ताकि वे फ़ोन कर सकें। बाकी लोगों को सिर्फ़ बात दिखेगी।')}</p>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/** Eleven floors to run a thumb over, the ground floor being zero. Works with arrow keys and a screen reader as one choice. */
function Floors({ value, onChange, onPick }: { value: number | null; onChange: (n: number) => void; onPick: (n: number) => void }) {
  const { t } = useWords()
  const box = useRef<HTMLDivElement>(null)
  const down = useRef(false)
  const floorAt = (y: number) => {
    const r = box.current!.getBoundingClientRect()
    return Math.min(10, Math.max(0, Math.floor((r.bottom - y) / (r.height / 11))))
  }
  const slide = (y: number) => {
    const n = floorAt(y)
    if (n === value) return
    haptic('tap')
    onChange(n)
  }
  const key = (e: React.KeyboardEvent, n: number) => {
    const next = { ArrowUp: n + 1, ArrowRight: n + 1, ArrowDown: n - 1, ArrowLeft: n - 1, Home: 0, End: 10 }[e.key]
    if (next === undefined) return
    e.preventDefault()
    const to = Math.min(10, Math.max(0, next))
    onChange(to)
    box.current!.querySelector<HTMLButtonElement>(`[data-floor="${to}"]`)?.focus()
  }
  return (
    <div className="relative">
      {/* The tank and the lift room on the roof. */}
      <div className="mx-auto flex w-[62%] items-end justify-between px-[12%]" aria-hidden><span className="h-3.5 w-8 rounded-t-md bg-[#0d1220]" /><span className="h-5 w-11 bg-[#3c4a78]" /></div>
      <div
        ref={box}
        role="radiogroup"
        aria-label={t('From 0, never, to 10, for sure', '0 यानी कभी नहीं, 10 यानी ज़रूर')}
        className="relative touch-none select-none"
        onPointerDown={(e) => { down.current = true; e.currentTarget.setPointerCapture(e.pointerId); slide(e.clientY) }}
        onPointerMove={(e) => down.current && slide(e.clientY)}
        onPointerUp={(e) => { if (!down.current) return; down.current = false; onPick(floorAt(e.clientY)) }}
        onPointerCancel={() => (down.current = false)}
      >
        {Array.from({ length: 11 }, (_, i) => 10 - i).map((n) => {
          const lit = value !== null && n <= value
          const here = value === n
          return (
            <button key={n} type="button" role="radio" data-floor={n} aria-checked={here} aria-label={t(`${n} out of 10`, `10 में से ${n}`)} tabIndex={here || (value === null && n === 5) ? 0 : -1} onKeyDown={(e) => key(e, n)} onClick={(e) => e.detail === 0 && onPick(n)} className="flex w-full items-stretch outline-none [&:focus-visible>span:nth-child(2)]:shadow-[inset_0_0_0_3px_#fff]" style={{ height: 'clamp(29px, calc((100dvh - 21.5rem) / 11), 46px)' }}>
              <span className={cx('grid w-[19%] place-items-center transition-[font-size,opacity] duration-100 t-num', here ? 'text-[1.75rem] font-[800]' : lit ? 'text-lg font-[700]' : 'text-lg font-[560] text-white/65')}>{n}</span>
              <span className={cx('relative grid w-[62%] grid-cols-4 items-center gap-[9%] px-[7%]', n === 0 ? 'bg-[#3a4874]' : 'bg-[#4a5a88]')} style={{ boxShadow: 'inset 0 -2px 0 #26335d, inset -14px 0 0 rgb(20 28 60 / 0.35)' }}>
                {[0, 1, 2, 3].map((w) => <span key={w} className={cx('block rounded-[2px] transition-colors duration-100', n === 0 ? 'h-[74%] self-end' : 'h-[56%]')} style={{ background: lit ? LIT : n === 0 ? '#131d42' : night.glass, transitionDelay: lit ? `${n * 9}ms` : '0ms' }} />)}
              </span>
              <span className="flex w-[19%] items-center pl-2.5 text-left font-[600] leading-[1.1] text-white/80 t-small">{n === 10 ? t('For sure', 'ज़रूर') : n === 0 ? t('Never', 'कभी नहीं') : null}</span>
            </button>
          )
        })}
      </div>
      {/* The ground runs to both edges of the screen and down to the tabs. */}
      <div className="-mx-[100vmax] -mb-6 h-9 border-t-[3px] border-[#182b23]" style={{ background: night.ground }} aria-hidden />
    </div>
  )
}

function Thanks({ score }: { score: number }) {
  const { t } = useWords()
  const low = score <= 6
  return (
    <Closed>
      <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={spring.lively}>
        <div className="mx-auto grid w-28 grid-cols-4 gap-1.5 rounded-t-xl bg-[#4a5a88] p-3 pt-4" aria-hidden>
          {Array.from({ length: 40 }, (_, i) => {
            const floor = 10 - Math.floor(i / 4)
            return <motion.span key={i} className="h-2.5 rounded-[1.5px]" initial={{ background: night.glass }} animate={{ background: floor <= score ? LIT : night.glass }} transition={{ ...fade, delay: 0.15 + floor * 0.028 }} />
          })}
        </div>
        <h1 className="mt-7 t-display" role="status">{t('Thank you', 'धन्यवाद')}</h1>
        <p className="mx-auto mt-3 max-w-[30ch] text-lg text-white/85">{low ? t('We want to put this right. Someone from the office will call you.', 'हम इसे ठीक करना चाहते हैं। ऑफिस से कोई आपको फ़ोन करेगा।') : score >= 9 ? t('Glad you like it here. The people who run it will hear that.', 'खुशी हुई कि आपको यहां अच्छा लगता है। संभालने वालों को यह बताएंगे।') : t('Noted. We will try to earn the last few points.', 'लिख लिया। बाकी के नंबर भी कमाने की कोशिश करेंगे।')}</p>
      </motion.div>
    </Closed>
  )
}
