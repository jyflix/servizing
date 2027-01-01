import { ArrowRight, CheckCircle, HouseLine } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { count, plural } from '@shared/money'
import { useAct, useApi, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useStored, useWide } from '@/lib/hooks'
import { useGo } from '@/lib/nav'
import { spring } from '@/motion/tokens'
import { Button, ButtonLink } from '@/ui/Button'
import { Ticker } from '@/ui/Moments'
import { BackButton } from '@/ui/Page'
import { blank, firstTowerWithTrouble, flatsOf, inputOf, isBlank, problemsOf, steps, type Draft, type Step } from './draft'
import { FirstSteps } from './FirstSteps'
import { JoinLink } from './JoinLink'
import { AdminStep, CheckStep, PlaceStep, TowersStep } from './newSteps'
import { Site } from './Site'
import { useTaken } from './taken'
import { showWrong } from './wrong'

type Made = Out['org']['createSociety']
const whole = (n: number) => count(Math.round(n))

/** Opens a society. The form is on one side, and on the other the society goes up as it is filled in. */
export function NewSociety() {
  const wide = useWide()
  const api = useApi()
  // Kept on this device, so that a closed tab or a phone call costs nothing.
  const [saved, setSaved] = useStored<Draft | null>('hq-new-society', null)
  const [d, setD] = useState<Draft>(() => ({ ...blank(), ...saved }))
  const [resumed, setResumed] = useState(() => saved !== null && !isBlank(saved))
  const [tried, setTried] = useState<Set<Step>>(new Set())
  const [made, setMade] = useState<Made | null>(null)
  const taken = useTaken()
  const create = useAct(api.org.createSociety.mutationOptions(), { touch: ['org'], feel: 'yes', quiet: true, done: (_, sent, here) => (here ? null : `${sent.name} is there now.`), about: d.name.trim() })
  const top = useRef<HTMLHeadingElement>(null)
  const wrong = problemsOf(d, taken)
  const step = d.step

  const set = (change: Partial<Draft> | ((now: Draft) => Draft)) => {
    if (create.error) create.reset()
    setD((now) => (typeof change === 'function' ? change(now) : { ...now, ...change }))
  }
  useEffect(() => {
    if (!made) setSaved(isBlank(d) && d.step === 0 ? null : d)
  }, [d, made, setSaved])

  const goTo = (next: Step) => {
    set({ step: next })
    setResumed(false)
    window.scrollTo({ top: 0 })
    // The page has turned, so a screen reader starts at its new heading. Fields that want the cursor take it themselves.
    requestAnimationFrame(() => document.activeElement?.tagName === 'INPUT' || top.current?.focus({ preventScroll: true }))
  }
  const next = () => {
    if (step === 3) return
    const mine = wrong[step]
    if (Object.keys(mine).length) {
      setTried(new Set([...tried, step]))
      const tower = step === 1 ? firstTowerWithTrouble(mine) : null
      if (tower !== null && !Object.keys(mine).some((k) => k.startsWith(`${d.at}.`))) set({ at: tower })
      requestAnimationFrame(showWrong)
      return
    }
    goTo((step + 1) as Step)
  }
  const ready = !wrong.some((w) => Object.keys(w).length)
  const make = async () => {
    const out = await create.run(inputOf(d))
    if (!out) return
    setSaved(null)
    setMade(out)
    if (!create.left()) window.scrollTo({ top: 0 })
  }
  const bad = (key: string) => {
    const p = wrong[step as 0 | 1 | 2]?.[key]
    return p && (p.now || tried.has(step)) ? p.text : null
  }
  const reached = (s: Step) => ([0, 1, 2] as const).slice(0, s).every((x) => !Object.keys(wrong[x]).length)
  const stage = made ? 'done' : step === 0 ? 'plot' : step === 1 ? 'towers' : 'rest'
  const total = flatsOf(d)

  const site = (
    <Site draft={d} stage={stage} onTower={step === 1 && !made ? (at) => set({ at }) : undefined} className="h-full">
      <AnimatePresence initial={false}>
        {stage !== 'plot' && (
          <motion.p initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={spring.calm} className="absolute left-[4.25rem] top-[1.05rem] flex items-baseline gap-2 min-[900px]:left-7 min-[900px]:top-6 min-[900px]:block">
            <Ticker value={total} format={whole} className="block text-[1.625rem] t-figure min-[900px]:text-[3.5rem]" />
            <span className="block t-label opacity-90 min-[900px]:mt-1.5 min-[900px]:text-base">{total === 1 ? 'flat' : 'flats'} in {plural(d.towers.length, 'tower')}</span>
          </motion.p>
        )}
      </AnimatePresence>
      {/* The gate that carries the name does not fit on a phone, so the sky does. */}
      {!wide && stage === 'plot' && <p className="absolute left-[4.25rem] right-4 top-3.5 truncate text-xl font-[780] [font-stretch:110%]">{d.name.trim() || <span className="opacity-50">New society</span>}</p>}
    </Site>
  )

  const form = made ? (
    <Finished made={made} name={d.name.trim()} again={() => { setMade(null); setD(blank()); setTried(new Set()) }} />
  ) : (
    <form onSubmit={(e) => { e.preventDefault(); if (step === 3) { if (ready) void make() } else next() }} noValidate>
      <Progress step={step} reached={reached} onPick={goTo} />
      <h1 ref={top} tabIndex={-1} className="mb-5 mt-6 t-title outline-none">{['Where is it?', 'What stands there?', 'Who runs it?', 'Ready to build?'][step]}</h1>
      {resumed && (
        <p className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-control bg-enamel-soft py-2 pl-4 pr-2 t-label text-enamel-text">
          <span className="flex-1 basis-40 py-1">This is where you stopped last time.</span>
          <button type="button" onClick={() => { setD(blank()); setResumed(false); setTried(new Set()) }} className="min-h-9 rounded-lg px-2.5 font-[660] underline underline-offset-2">Start again</button>
        </p>
      )}
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={step} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={spring.calm}>
          {step === 0 && <PlaceStep d={d} set={set} bad={bad} taken={taken} />}
          {step === 1 && <TowersStep d={d} set={set} bad={bad} taken={taken} trouble={(id) => Object.keys(wrong[1]).some((k) => k.startsWith(`${id}.`) && (wrong[1][k]!.now || tried.has(1)))} />}
          {step === 2 && <AdminStep d={d} set={set} bad={bad} taken={taken} />}
          {step === 3 && <CheckStep d={d} go={goTo} wrong={[wrong[0], wrong[1], wrong[2]]} />}
        </motion.div>
      </AnimatePresence>
      <div data-action-bar="wide" className="sticky bottom-[var(--tabbar)] z-10 -mx-4 mt-6 flex flex-wrap gap-3 bg-gradient-to-t from-paper from-75% to-transparent px-4 pb-3 pt-6 min-[900px]:bottom-0 min-[900px]:-mx-8 min-[900px]:px-8 min-[900px]:pb-6">
        {create.error && <p role="alert" className="w-full rounded-control bg-stop-soft p-3.5 t-label text-stop-text">{create.error}</p>}
        {step > 0 && <Button tone="slab" size="l" onClick={() => goTo((step - 1) as Step)}>Step back</Button>}
        {step < 3 ? <Button type="submit" size="l" after={ArrowRight} className="flex-1">{['Now the towers', 'Now the admin', 'Check it all'][step]}</Button> : <Button type="submit" size="l" busy={create.busy} disabled={!ready} className="flex-1">Create {d.name.trim() || 'the society'}</Button>}
      </div>
    </form>
  )

  if (!wide)
    return (
      <div>
        <div className="sticky top-[var(--strip,0px)] z-20 h-48">
          {site}
          <div className="absolute left-3 top-[calc(0.5rem+var(--safe-top))] rounded-full bg-card/85"><BackButton to="/hq" className="!ml-0" /></div>
        </div>
        <div className="px-4 pt-4">{form}</div>
      </div>
    )
  return (
    <div className="-mb-10 grid min-h-dvh grid-cols-[min(31rem,58%)_minmax(0,1fr)]">
      <div className="px-8 pt-5">
        <div className="mb-3 flex items-center gap-1 t-label text-ink-2"><BackButton to="/hq" />New society</div>
        {form}
      </div>
      <div className="sticky top-[var(--strip,0px)] h-[calc(100dvh-var(--strip,0px))]">{site}</div>
    </div>
  )
}

/** Four steps in a line. The ones already right can be gone back to, and forward to. */
function Progress({ step, reached, onPick }: { step: Step; reached: (s: Step) => boolean; onPick: (s: Step) => void }) {
  return (
    <ol className="flex gap-1.5" aria-label="Steps">
      {steps.map((name, i) => {
        const s = i as Step
        const on = s === step
        const past = s < step
        return (
          <li key={name} className="min-w-0 flex-1">
            <button type="button" disabled={on || !reached(s)} aria-current={on ? 'step' : undefined} onClick={() => onPick(s)} className="block w-full rounded-md pb-1 text-left disabled:cursor-default">
              <span className="relative block h-1.5 overflow-hidden rounded-full bg-slab-2"><motion.span initial={false} animate={{ scaleX: past || on ? 1 : 0 }} transition={spring.calm} className={cx('absolute inset-0 origin-left rounded-full', past ? 'bg-go' : 'bg-enamel')} /></span>
              <span className={cx('mt-1.5 block truncate t-small', on ? 'font-[680] text-ink' : past ? 'text-go-text' : 'text-ink-3')}>{name}{past && <span className="sr-only">, done</span>}</span>
            </button>
          </li>
        )
      })}
    </ol>
  )
}

/** It exists. Now the admin has to hear about it, and then the families. */
function Finished({ made, name, again }: { made: Made; name: string; again: () => void }) {
  const go = useGo()
  const inside = `/hq/society/${made.societyId}`
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus({ preventScroll: true }), [])
  return (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={spring.calm} className="pb-10">
      <p className="flex items-center gap-2 t-label font-[660] text-go-text"><CheckCircle size={22} weight="fill" aria-hidden />Created</p>
      <h1 ref={heading} tabIndex={-1} className="mt-2 text-[2.25rem] font-[800] leading-[1.02] outline-none [font-stretch:116%]">{name} is on the map</h1>
      <p className="mt-2 text-lg text-ink-2">{plural(made.flats, 'flat')} in {plural(made.towers, 'tower')}, all numbered. Residents cannot see it until you open it.</p>
      <section className="mt-6 rounded-card bg-card p-5 shadow-[inset_0_0_0_1px_var(--line)]">
        <h2 className="mb-3 t-heading">{made.admin.token ? `First, let ${made.admin.name.split(' ')[0]} in` : `${made.admin.name.split(' ')[0]} has it already`}</h2>
        <JoinLink seat={made.admin} society={name} />
      </section>
      <section className="mt-6">
        <h2 className="mb-2.5 px-1 t-heading">Then, in this order</h2>
        <FirstSteps societyId={made.societyId} />
      </section>
      <div className="mt-6 flex flex-wrap gap-3">
        <ButtonLink to={inside} size="l" icon={HouseLine} className="flex-1 basis-48">Go inside</ButtonLink>
        <Button tone="slab" size="l" onClick={() => { again(); window.scrollTo({ top: 0 }) }}>Set up another</Button>
        <Button tone="ghost" size="l" onClick={() => go(`/hq?society=${made.societyId}`, 'pop')}>See it on the street</Button>
      </div>
    </motion.div>
  )
}
