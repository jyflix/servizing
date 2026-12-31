import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useApiClient } from '@/lib/api'
import { haptic } from '@/lib/haptics'
import { toast } from '@/lib/toast'
import { spring } from '@/motion/tokens'
import { isSettled, markOf, useAnswers, useHandIn, type Given } from './answers'
import { HandIn } from './HandIn'
import { useLastTime } from './known'
import { NumberQuestion, TickQuestion } from './Question'
import { Room } from './Room'
import { Strip } from './Strip'
import { lampOf, nameOf, useUpkeepWords, whereOf, type Order } from './words'
import { Wrong } from './Wrong'

const END = 'end'
/** The keys follow the height of the screen, and the picture or the dial takes what is left, so that nothing under them needs scrolling. */
const sizes = { '--key': 'clamp(2.75rem, 7.4dvh, 4rem)' } as CSSProperties

/** One question at a time, for somebody standing in front of the machine with one hand free. */
export function Checking({ order: w }: { order: Order }) {
  const words = useUpkeepWords()
  const { t } = words
  const { answers, give, set, snap, unsnap } = useAnswers(w.id)
  const handIn = useHandIn()
  const last = useLastTime(w)
  const { given } = answers
  const client = useApiClient()
  // Tells the others that somebody is on it. It does not have to arrive: the check itself is what counts. Once is enough, because a check
  // that turns due again under an open page has been handed back from somewhere else, and that has to stand.
  const told = useRef(false)
  useEffect(() => {
    if (told.current) return
    told.current = true
    if (w.status === 'due') void client.assets.startWork.mutate({ workId: w.id, after: w.back !== null }).catch(() => {})
  }, [client, w.id, w.status, w.back])
  const after = (now: Record<string, Given>, from: string): string => {
    const start = w.checks.findIndex((c) => c.id === from)
    const order = [...w.checks.slice(start + 1), ...w.checks.slice(0, start + 1)]
    return order.find((c) => !isSettled(c, now[c.id]))?.id ?? END
  }
  // Coming back after a closed page: straight to the first thing that still needs an answer.
  const [step, setStep] = useState(() => ({ at: after(given, ''), back: false, turn: 0 }))
  const check = w.checks.find((c) => c.id === step.at)
  const [explaining, setExplaining] = useState(() => Boolean(check && markOf(check, given[check.id]) === 'wrong'))
  const go = (at: string, back = false) => {
    setExplaining(false)
    setStep((s) => ({ at, back, turn: s.turn + 1 }))
  }
  const box = useRef<HTMLDivElement>(null)
  const moved = useRef(false)
  // Each new question is read out, and the page starts at its top.
  useEffect(() => {
    if (moved.current) box.current?.focus({ preventScroll: true })
    moved.current = true
    window.scrollTo(0, 0)
  }, [step.turn, explaining])

  const answer = (g: Given) => {
    if (!check) return
    const wrong = markOf(check, g) === 'wrong'
    // What was said about a wrong answer goes when the answer is put right.
    const kept = wrong ? { ...g, note: given[check.id]?.note, shot: given[check.id]?.shot } : g
    give(check.id, kept)
    haptic(wrong ? 'warn' : 'light')
    if (wrong) setExplaining(true)
    else go(after({ ...given, [check.id]: kept }, check.id))
  }
  const send = async () => {
    const out = await handIn(w.id, { name: nameOf(w, words), place: whereOf(w, words) })
    if (typeof out === 'object') toast(out.no, { tone: 'bad' })
  }
  const before = check && last?.checks.find((c) => c.id === check.id)?.value
  return (
    <div className="flex min-h-full flex-1 flex-col" style={sizes}>
      <Strip checks={w.checks} given={given} at={step.at} onOpen={(id) => go(id, true)} />
      {/* The machine stays in view while one yes-or-no question follows another. A reading needs its room for the gauge. */}
      {check?.kind === 'tick' && !explaining && <Room kind={w.kind} height={0} className="mx-auto mt-2 max-h-[min(27dvh,15rem)] min-h-[4.75rem] w-full max-w-lg grow-[3] basis-0 rounded-card" lamp={{ tone: lampOf(w.assetStatus) }} code={w.assetCode} />}
      <AnimatePresence mode="wait" initial={false} custom={step.back}>
        <motion.div
          key={`${step.turn}${explaining ? 'why' : ''}`}
          ref={box}
          tabIndex={-1}
          initial={{ opacity: 0, x: step.back ? -32 : 32 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: step.back ? 20 : -20, transition: { duration: 0.08 } }}
          transition={spring.base}
          className="mx-auto flex w-full max-w-lg flex-1 flex-col pt-2 outline-none"
        >
          {!check ? (
            <HandIn order={w} answers={answers} set={set} onTake={(file) => snap(null, file)} onDrop={() => unsnap(null)} onOpen={(id) => go(id, true)} onSend={send} />
          ) : explaining && given[check.id] ? (
            <Wrong check={check} given={given[check.id]!} onTake={(file) => snap(check.id, file)} onDrop={() => unsnap(check.id)} onBack={() => setExplaining(false)} onDone={(g) => { give(check.id, g); go(after({ ...given, [check.id]: g }, check.id)) }} />
          ) : check.kind === 'number' ? (
            <NumberQuestion check={check} given={given[check.id]} last={before ?? null} onAnswer={(value) => answer({ value })} />
          ) : (
            <TickQuestion check={check} given={given[check.id]} onAnswer={(ok) => answer({ ok })} />
          )}
        </motion.div>
      </AnimatePresence>
      <p className="sr-only" aria-live="polite">{check ? t(`Question ${w.checks.indexOf(check) + 1} of ${w.checks.length}`, `सवाल ${w.checks.indexOf(check) + 1}, कुल ${w.checks.length}`) : t('All answered', 'सब जवाब दे दिए')}</p>
    </div>
  )
}
