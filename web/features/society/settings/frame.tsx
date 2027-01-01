import { ArrowCounterClockwise } from '@phosphor-icons/react'
import { useQueryClient } from '@tanstack/react-query'
import { createContext, use, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useBlocker } from 'react-router'
import { same, together } from '@shared/together'
import { useAct, useApi, type In, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWide } from '@/lib/hooks'
import { Button } from '@/ui/Button'
import { Input } from '@/ui/Form'
import { ActionBar } from '@/ui/Page'
import { Confirm } from '@/ui/Sheet'

export type Saved = Out['society']['settings']
export type All = Saved['settings']

/**
 * A form over something that can change underneath it. Only what this person touched is held here, so when somebody else saves
 * another field meanwhile, or another box of the same group, it shows up at once and is not overwritten.
 */
export function useDraft<T extends object>(saved: T) {
  const [touched, setTouched] = useState<{ [K in keyof T]?: { was: T[K]; mine: T[K] } }>({})
  const v = { ...saved }
  const from = { ...saved }
  for (const key of Object.keys(touched) as (keyof T)[]) {
    const { was, mine } = touched[key]!
    // A list stays the way it is being typed: a line that moves away under the fingers helps nobody. What others have put in it since comes
    // together with this when it is saved, for which the server has to know where it began.
    const list = Array.isArray(mine) && !same(mine, was)
    v[key] = list ? mine : together(was, mine, saved[key], 1)
    if (list) from[key] = was
  }
  return {
    v,
    from,
    dirty: (Object.keys(touched) as (keyof T)[]).some((k) => !same(v[k], saved[k])),
    changed: (key: keyof T) => key in touched && !same(v[key], saved[key]),
    set: <K extends keyof T>(key: K, mine: T[K]) => setTouched((t) => ({ ...t, [key]: { was: from[key], mine } })),
    undo: () => setTouched({}),
  }
}

/** Puts what has just been saved into the page. Reading it again takes a while on a slow line, and next to "Saved" the old value would stand there again meanwhile. */
export function useKeep() {
  const api = useApi()
  const cache = useQueryClient()
  return (change: (now: Saved) => Saved) => void cache.setQueryData(api.society.settings.queryKey(), (now) => now && change(now))
}

/** Saves one part of the settings and says in words what is different now. `was` is what the form began with, for the server to tell its changes from those of others. */
export function useSave(was: All, onSaved: () => void) {
  const api = useApi()
  const keep = useKeep()
  const save = useAct(api.society.saveSettings.mutationOptions(), {
    touch: ['society', 'me'], quiet: true, feel: 'yes',
    always: ({ settings }) => {
      keep((now) => ({ ...now, settings }))
      onSaved()
    },
    done: ({ changes }) => {
      const [one] = changes
      if (!one) return 'That is what it was already'
      return changes.length === 1 && one.to.length < 48 ? `Saved. ${one.label.charAt(0).toUpperCase()}${one.label.slice(1)}: ${one.to}` : `Saved ${changes.length === 1 ? '1 change' : `${changes.length} changes`}`
    },
  })
  return { ...save, run: (next: Omit<In['society']['saveSettings'], 'was'>) => save.run({ ...next, was }) }
}

interface Review {
  title: string
  /** `tried` is true once somebody has pressed the button with something still missing here. */
  body: ReactNode | ((tried: boolean) => ReactNode)
  yes: string
  /** Something still missing in the review itself. The body says what, once `tried`. */
  blocked?: boolean
}

/** Whether the form stands beside the list. Alone it has the page's own heading above it, on a phone as well as on a small desk with large letters. */
export const Beside = createContext(true)

/** One group of settings: what it is, one plain line on what it changes for people, its fields, and a way to save or take it back. */
export function Group({ title, line, dirty, busy, error, onUndo, onSave, review, children, ready = true }: { title: string; line: string; dirty: boolean; busy: boolean; error: string | null; onUndo: () => void; onSave: () => Promise<unknown>; review?: Review | null; children: ReactNode; ready?: boolean }) {
  const wide = useWide()
  const beside = use(Beside)
  const [ask, setAsk] = useState(false)
  const [tried, setTried] = useState(false)
  // Leaving with changes nobody saved is nearly always a mistake.
  const leaving = useBlocker(({ currentLocation: a, nextLocation: b }) => dirty && a.pathname + a.search !== b.pathname + b.search)
  // A double tap comes before the button has had time to go grey.
  const saving = useRef(false)
  const save = async () => {
    if (saving.current) return
    saving.current = true
    await onSave()
    saving.current = false
    setAsk(false)
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    setTried(false)
    if (review) setAsk(true)
    else void save()
  }
  // Right above the button that was pressed. Anywhere else on a phone it would be off the screen or under this bar.
  const alarm = error && <p role="alert" className="mb-3 rounded-control bg-stop-soft p-3.5 font-[560] text-stop-text">{error}</p>
  const buttons = (
    <div className={cx('flex items-center gap-2.5', !wide && '[&>button:first-child]:flex-1')}>
      <Button type="submit" size={wide ? 'm' : 'l'} busy={busy} disabled={!dirty || !ready}>Save</Button>
      {dirty && <Button tone="slab" size={wide ? 'm' : 'l'} icon={ArrowCounterClockwise} disabled={busy} onClick={onUndo}>Undo</Button>}
    </div>
  )
  return (
    <form onSubmit={submit} noValidate>
      {beside && <h2 className="t-title">{title}</h2>}
      <p className={cx('max-w-[60ch] text-ink-2', beside && 'mt-1.5')}>{line}</p>
      {/* On a desk the menu and the list of groups stand beside it, so the fields go by the room that is left here and not by the window. */}
      <fieldset disabled={busy} className="@container mt-6 min-w-0 space-y-7">{children}</fieldset>
      {wide ? <div className="mt-7 border-t border-line pt-5">{alarm}{buttons}</div> : dirty && <ActionBar className="mt-4">{alarm}{buttons}</ActionBar>}
      {review && (
        <Confirm open={ask} onClose={() => setAsk(false)} tone="enamel" title={review.title} yes={review.yes} busy={busy} onYes={() => { if (review.blocked) setTried(true); else void save() }}>
          {typeof review.body === 'function' ? review.body(tried) : review.body}
        </Confirm>
      )}
      <Confirm open={leaving.state === 'blocked'} onClose={() => leaving.reset?.()} title="Leave without saving?" body={`What you changed under ${title} will be lost.`} yes="Leave" onYes={() => leaving.proceed?.()} />
    </form>
  )
}

/** A titled part of a group. */
export function Part({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <div>
      <h3 className="t-heading">{title}</h3>
      {note && <p className="mt-0.5 max-w-[58ch] t-label text-ink-2">{note}</p>}
      <div className="mt-3.5 space-y-4">{children}</div>
    </div>
  )
}

/** Before and after, side by side, for the question that comes before saving. */
export function Changes({ list }: { list: { label: string; from: string; to: string }[] }) {
  return (
    <ul className="ruled -mx-1">
      {list.map((c) => (
        <li key={c.label} className="px-1 py-2.5">
          <p className="t-small text-ink-2">{c.label}</p>
          <p className="font-[620] [overflow-wrap:anywhere]"><s className="font-[450] text-ink-3 decoration-1">{c.from}</s> <span className="sr-only">becomes</span> {c.to}</p>
        </li>
      ))}
    </ul>
  )
}

/** A number typed freely, decimals included, with its unit behind it. `digits` is how many decimals it is shown with. */
export function NumberInput({ value, onChange, unit, before, digits = 0, ...rest }: { value: number; onChange: (n: number) => void; unit?: string; before?: string; digits?: number; disabled?: boolean; 'aria-label'?: string }) {
  const show = digits ? value.toFixed(digits) : String(value)
  const [text, setText] = useState(show)
  // What was typed stays as typed ("2." on the way to "2.10") until the value changes from outside.
  if (Number(text || 0) !== value) setText(show)
  return (
    <span className="relative block">
      {before && <span className="pointer-events-none absolute left-4 top-1/2 z-10 -translate-y-1/2 pt-[0.1em] font-[650] text-ink-3" aria-hidden>{before}</span>}
      <Input
        {...rest}
        inputMode="decimal"
        value={text}
        onChange={(e) => {
          const clean = e.target.value.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1')
          setText(clean)
          onChange(Number(clean || 0))
        }}
        className={cx('font-[620] t-num', before && 'pl-9', unit && (unit.length > 9 ? 'pr-32' : 'pr-20'))}
      />
      {unit && <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 pt-[0.1em] t-label text-ink-3" aria-hidden>{unit}</span>}
    </span>
  )
}
