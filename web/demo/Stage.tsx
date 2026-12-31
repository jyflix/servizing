import { ArrowsClockwise, ArrowsInSimple, ArrowsOutSimple, CaretRight, Desktop, DeviceMobile, Plus, X } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { brand } from '@shared/brand'
import { PERSONAS, type Persona } from '@shared/personas'
import { roleInfo } from '@shared/roles'
import { Wordmark } from '@/art/Logo'
import { SocietyPortrait } from '@/art/Skyline'
import { useApi, useAct } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useMedia } from '@/lib/hooks'
import { spring } from '@/motion/tokens'
import { Avatar } from '@/ui/Avatar'
import { Spinner } from '@/ui/Button'
import { Empty } from '@/ui/Feedback'
import { useQuery } from '@tanstack/react-query'

const DESK = new Set(['helpdesk', 'accountant', 'admin', 'hq'])
interface Story {
  id: string
  title: string
  seats: string[]
  steps: string[]
}
const stories: Story[] = [
  { id: 'gate', title: 'Someone is at the gate', seats: ['guard', 'resident'], steps: ['Suresh: tap Delivery, Swiggy, tower B, then 904.', "Meera's phone rings. Let them in, or say no.", 'Suresh sees the answer and opens the gate.'] },
  { id: 'fix', title: 'A leak gets fixed', seats: ['resident', 'crew'], steps: ['Ramesh: open the job in B-904 and start work.', 'Add a photo, finish, and ask for the code.', 'Meera reads out the code, or confirms on her phone.'] },
  { id: 'sos', title: 'An SOS', seats: ['resident', 'guard', 'supervisor'], steps: ['Meera: tap SOS, then press and hold.', 'Every phone on duty sounds at once.', 'The first to tap "I am going" is named to Meera.'] },
  { id: 'money', title: 'A bill is paid', seats: ['resident', 'accountant'], steps: ['Meera: open Bills and pay by UPI. Enter any 12 digits.', 'Vikram: the payment waits in Payments. Confirm it.', "The stamp lands on Meera's bill."] },
  { id: 'hq', title: 'Eight societies at once', seats: ['hq'], steps: ['Each lit window is an open complaint. The red ones are late.', 'Switch what the windows show, then go inside a society.'] },
]

/**
 * Several people on one screen, each with their own phone, all on the same live system. It is the quickest way to see what
 * the app is for: do something on one phone and watch it happen on another.
 */
export function Stage() {
  const api = useApi()
  const status = useQuery(api.auth.status.queryOptions(undefined, { staleTime: Infinity }))
  const wide = useMedia('(min-width: 1080px)')
  const login = useAct(api.auth.demoLogin.mutationOptions(), { feel: 'none' })
  const [story, setStory] = useState<Story | null>(null)
  const [seats, setSeats] = useState<string[]>([])
  const [front, setFront] = useState<string | null>(null)
  const [opening, setOpening] = useState<string | null>(null)
  const [round, setRound] = useState(0)
  window.__stage ??= { seats: {} }

  const seat = async (id: string): Promise<boolean> => {
    if (window.__stage!.seats[id]) return true
    const out = await login.run({ persona: id })
    if (!out) return false
    window.__stage!.seats[id] = { persona: id, token: out.token }
    return true
  }
  const show = async (ids: string[], next: Story | null) => {
    setOpening(ids[0] ?? null)
    for (const id of ids) if (!(await seat(id))) return setOpening(null)
    setOpening(null)
    setStory(next)
    setSeats((s) => (next ? ids : [...s.filter((x) => !ids.includes(x)), ...ids].slice(wide ? -3 : -8)))
    setFront(ids[0]!)
  }
  const leave = (id: string) => {
    setSeats((s) => s.filter((x) => x !== id))
    setStory(null)
    setFront((f) => (f === id ? null : f))
  }
  const restart = () => {
    window.__stage!.seats = {}
    setSeats([])
    setStory(null)
    setFront(null)
    setRound((n) => n + 1)
  }
  if (status.data && !status.data.demo) return <Empty title="This is a real installation" action={<a href="/login" className="font-[650] text-enamel-text underline">Sign in</a>}>The demo stage only runs with sample data.</Empty>

  const people = PERSONAS.filter((p) => seats.includes(p.id)).sort((a, b) => seats.indexOf(a.id) - seats.indexOf(b.id))
  const pick = <Lobby seats={seats} opening={opening} onStory={(s) => void show(s.seats, s)} onPerson={(p) => void show([p.id], null)} compact={wide && people.length > 0} />

  if (!wide)
    return (
      <div className="min-h-dvh">
        <div className={cx(front && 'hidden')}>{pick}</div>
        {people.map((p) => (
          <iframe key={`${p.id}${round}`} name={p.id} title={`${p.name}, ${p.title}`} src={frameSrc} allow="camera; clipboard-write; autoplay" className={cx('fixed inset-0 w-screen border-0', story ? 'h-[calc(100dvh-7rem)]' : 'h-[calc(100dvh-3.75rem)]', front !== p.id && 'pointer-events-none invisible')} />
        ))}
        {story && front && <Hint key={story.id} steps={story.steps} />}
        {people.length > 0 && <Dock people={people} front={front} onFront={setFront} onHome={() => setFront(null)} />}
      </div>
    )

  return (
    <div className="flex min-h-dvh">
      <div className={cx('shrink-0 overflow-y-auto transition-[width] duration-300 [scrollbar-width:thin]', people.length ? 'h-dvh w-[21rem] border-r border-line bg-card' : 'w-full')}>{pick}</div>
      {people.length > 0 && (
        <main className="relative flex h-dvh min-w-0 flex-1 flex-col overflow-hidden bg-[light-dark(#cfd8cd,#070c0a)]">
          <header className="flex min-h-16 items-center gap-4 px-6">
            {story ? (
              <ol className="flex min-w-0 flex-1 gap-5 overflow-x-auto">
                {story.steps.map((s, i) => (
                  <li key={s} className="flex max-w-64 shrink-0 items-center gap-2.5 t-label leading-snug">
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-ink font-bold text-paper t-num">{i + 1}</span>
                    {s}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="flex-1 t-label text-ink-2">Everyone here is on the same live system. Do something on one screen and watch the others.</p>
            )}
            <button type="button" onClick={restart} className="flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-3 t-label hover:bg-black/10"><X size={17} weight="bold" />Clear the stage</button>
          </header>
          <div className="flex min-h-0 flex-1 items-center justify-center gap-7 px-6 pb-6">
            <AnimatePresence mode="popLayout">
              {people.map((p) => (
                <Device key={`${p.id}${round}`} persona={p} alone={people.length === 1} onClose={() => leave(p.id)} />
              ))}
            </AnimatePresence>
          </div>
        </main>
      )}
    </div>
  )
}

const frameSrc = __DEMO_BUILD__ ? './index.html' : '/'

function Lobby({ seats, opening, onStory, onPerson, compact }: { seats: string[]; opening: string | null; onStory: (s: Story) => void; onPerson: (p: Persona) => void; compact: boolean }) {
  return (
    <div>
      {!compact && (
        <div className="relative h-64 overflow-hidden sm:h-80">
          <SocietyPortrait className="absolute inset-0 size-full" tree="gulmohar" seed="lobby" towers={[12, 12, 10, 8].map((floors, i) => ({ name: 'ABCD'[i]!, floors, perFloor: 4 }))} />
        </div>
      )}
      <div className={cx('mx-auto', compact ? 'p-5' : 'max-w-5xl px-5 pb-16 pt-7 sm:px-8')}>
        <Wordmark size={compact ? 21 : 30} />
        {!compact && (
          <>
            <h1 className="mt-6 max-w-[18ch] t-display">One society, everyone in it</h1>
            <p className="mt-3 max-w-[56ch] text-lg text-ink-2">{brand.tagline} Try it as anyone: the names, flats and numbers here are made up.</p>
          </>
        )}
        <h2 className={cx('t-heading', compact ? 'mt-6' : 'mt-9')}>Watch it happen</h2>
        <ul className={cx('mt-3 grid gap-2.5', !compact && 'sm:grid-cols-2 lg:grid-cols-3')}>
          {stories.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => onStory(s)} className="card flex w-full items-center gap-3 p-3.5 text-left transition-transform hover:bg-slab/50 active:scale-[0.985]">
                <span className="flex -space-x-2.5">{s.seats.map((id) => <Avatar key={id} name={PERSONAS.find((p) => p.id === id)!.name} size={38} className="ring-2 ring-card" />)}</span>
                <span className="min-w-0 flex-1 font-[660] leading-snug">{s.title}</span>
                {opening === s.seats[0] && <Spinner />}
              </button>
            </li>
          ))}
        </ul>
        <h2 className={cx('t-heading', compact ? 'mt-6' : 'mt-9')}>{compact ? 'Add someone' : 'Or be one of them'}</h2>
        <ul className={cx('mt-3 grid gap-2.5', !compact && 'sm:grid-cols-2')}>
          {PERSONAS.map((p) => {
            const on = seats.includes(p.id)
            return (
              <li key={p.id}>
                <button type="button" disabled={on && compact} onClick={() => onPerson(p)} className={cx('card flex w-full items-center gap-3.5 text-left transition-transform hover:bg-slab/50 active:scale-[0.985] disabled:opacity-55', compact ? 'p-2.5' : 'p-4')}>
                  <Avatar name={p.name} size={compact ? 38 : 52} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-[680] leading-tight">{p.name}</span>
                    <span className="block t-label text-ink-2">{p.title}</span>
                    {!compact && <span className="mt-1 block t-small text-ink-3">{p.blurb}</span>}
                  </span>
                  {opening === p.id ? <Spinner /> : compact ? <Plus size={18} weight="bold" className="text-ink-3" /> : DESK.has(p.role) ? <Desktop size={22} weight="duotone" className="text-ink-3" aria-label="Best on a wide screen" /> : <DeviceMobile size={22} weight="duotone" className="text-ink-3" aria-label="A phone app" />}
                </button>
              </li>
            )
          })}
        </ul>
        {compact && <p className="mt-5 t-small text-ink-3">Names, flats and numbers are made up.</p>}
      </div>
    </div>
  )
}

/** A phone for people who work on their feet, a screen for people at a desk. Office screens are drawn at full size and scaled to fit. */
function Device({ persona: p, alone, onClose }: { persona: Persona; alone: boolean; onClose: () => void }) {
  const desk = DESK.has(p.role)
  const box = useRef<HTMLDivElement>(null)
  const [full, setFull] = useState(false)
  const [size, setSize] = useState({ w: 390, h: 760 })
  const [round, setRound] = useState(0)
  useEffect(() => {
    const el = box.current!
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const view = useMemo(() => {
    if (full) return { w: window.innerWidth, h: window.innerHeight - 56, k: 1 }
    if (!desk) {
      const k = Math.max(0.2, Math.min(1, size.h / 800, size.w / 390))
      return { w: 390, h: Math.min(844, size.h / k), k }
    }
    const w = 1320
    const k = Math.max(0.2, Math.min(1, size.w / w))
    return { w: k === 1 ? size.w : w, h: size.h / k, k }
  }, [desk, size, full])
  return (
    <motion.section layout initial={{ opacity: 0, y: 46, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 40, transition: { duration: 0.16 } }} transition={spring.calm} aria-label={`${p.name}, ${p.title}`} className={cx('flex h-full min-w-0 flex-col', full ? 'fixed inset-0 z-50 !h-dvh bg-[light-dark(#cfd8cd,#070c0a)]' : desk ? 'flex-[2.4]' : alone ? 'w-[26rem]' : 'flex-1', !full && !desk && 'max-w-[26rem]')}>
      <header className="flex min-h-14 items-center gap-2.5 px-2">
        <Avatar name={p.name} size={34} />
        <p className="min-w-0 flex-1 leading-tight">
          <span className="block truncate font-[680]">{p.name}</span>
          <span className="block truncate t-small text-ink-2">{roleInfo[p.role].label}</span>
        </p>
        <Small label={`Start ${p.name}'s screen again`} icon={ArrowsClockwise} onClick={() => setRound((n) => n + 1)} />
        <Small label={full ? 'Back to the stage' : 'Fill the screen'} icon={full ? ArrowsInSimple : ArrowsOutSimple} onClick={() => setFull(!full)} />
        {!full && <Small label={`Send ${p.name} away`} icon={X} onClick={onClose} />}
      </header>
      <div ref={box} className="relative min-h-0 flex-1">
        <div className={cx('absolute left-1/2 top-0 -translate-x-1/2 overflow-clip bg-[#10171a]', full ? 'inset-0 !left-0 !translate-x-0' : desk ? 'rounded-[1.1rem] shadow-[0_0_0_7px_#10171a,0_30px_60px_-24px_rgb(0_0_0/0.55)]' : 'rounded-[2.6rem] shadow-[0_0_0_9px_#10171a,0_0_0_10.5px_#3a4448,0_30px_60px_-24px_rgb(0_0_0/0.6)]')} style={full ? undefined : { width: view.w * view.k, height: view.h * view.k - 14, marginTop: 9 }}>
          <iframe key={round} name={p.id} title={`${p.name}, ${p.title}`} src={frameSrc} allow="camera; clipboard-write; autoplay" className="origin-top-left border-0 bg-paper" style={{ width: view.w, height: view.h - 14 / view.k, transform: `scale(${view.k})` }} />
        </div>
      </div>
    </motion.section>
  )
}

const Small = ({ label, icon: I, onClick }: { label: string; icon: typeof X; onClick: () => void }) => (
  <button type="button" aria-label={label} title={label} onClick={onClick} className="grid size-9 place-items-center rounded-lg text-ink-2 hover:bg-black/10 hover:text-ink active:scale-90">
    <I size={17} weight="bold" />
  </button>
)

/** What to do next in the story, one step at a time, just above the people. */
function Hint({ steps }: { steps: string[] }) {
  const [at, setAt] = useState(0)
  return (
    <button type="button" onClick={() => setAt((at + 1) % steps.length)} className="fixed inset-x-0 bottom-[3.75rem] z-50 flex h-[3.25rem] items-center gap-3 bg-bay px-4 text-left text-bay-ink">
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-bay-ink font-bold text-bay t-num">{at + 1}</span>
      <span aria-live="polite" className="line-clamp-2 min-w-0 flex-1 t-label font-[620] leading-tight">{steps[at]}</span>
      <CaretRight size={18} weight="bold" className="shrink-0" aria-label="Next step" />
    </button>
  )
}

/** On a phone the seats take turns. The bar at the foot hops between them, and each keeps its place. */
function Dock({ people, front, onFront, onHome }: { people: Persona[]; front: string | null; onFront: (id: string) => void; onHome: () => void }) {
  return (
    <nav aria-label="People on stage" className="scheme-dark fixed inset-x-0 bottom-0 z-50 flex h-[3.75rem] items-center gap-2 bg-[#10171a] px-3">
      <button type="button" onClick={onHome} aria-label="Everyone" className={cx('grid size-11 shrink-0 place-items-center rounded-2xl', front ? 'bg-white/10' : 'bg-enamel')}><Plus size={20} weight="bold" /></button>
      <div className="scroll-x flex min-w-0 flex-1 gap-2">
        {people.map((p) => {
          const on = p.id === front
          return (
            <button key={p.id} type="button" onClick={() => onFront(p.id)} aria-pressed={on} className={cx('flex h-11 shrink-0 items-center gap-2 rounded-2xl pl-1 pr-3', on ? 'bg-white text-[#14201a]' : 'bg-white/10 text-white')}>
              <Avatar name={p.name} size={34} />
              <span className="text-left leading-tight"><span className="block text-[0.875rem] font-[680]">{p.name.split(' ')[0]}</span><span className="block text-[0.75rem] opacity-75">{roleInfo[p.role].short}</span></span>
            </button>
          )
        })}
      </div>
    </nav>
  )
}
