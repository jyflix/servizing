import { PaperPlaneTilt, Paperclip, X } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { TreeId } from '@shared/catalog'
import { count, plural } from '@shared/money'
import { dayPart, istDay, present } from '@shared/time'
import { useMe } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { lights } from '@/art/light'
import { sayError, useAct, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { upload } from '@/lib/files'
import { useMedia, useNow, useStored } from '@/lib/hooks'
import { toast } from '@/lib/toast'
import { Button, ButtonLink, IconButton } from '@/ui/Button'
import { Await, Empty, Skeleton } from '@/ui/Feedback'
import { Chips, Field, Input, Switch, Textarea } from '@/ui/Form'
import { Confirm } from '@/ui/Sheet'
import type { Portfolio, Society } from './measures'
import { audiences, dated, empty, inputOf, missing, noticeKinds, placesOf, type Audience, type Kind, type Message } from './message'
import { Alert, LockScreen, Opened } from './PhonePreview'
import { SentBefore, SentNow, type Sent } from './SentNotices'
import { SkyChips } from './SkyChips'
import { Street, useTall, type Plot } from './Street'
import { kinds } from './words'
import { showWrong } from './wrong'

/** One message to every society, or to the ones whose lights are on. */
export function Broadcast() {
  const api = useApi()
  const q = useQuery(api.org.portfolio.queryOptions())
  return (
    <Await
      query={q}
      skeleton={<div><Skeleton className="h-[21rem] !rounded-none" /><div className="p-6"><Skeleton className="h-80 !rounded-card" /></div></div>}
      isEmpty={(p) => !p.societies.length}
      empty={<Empty icon={PaperPlaneTilt} title="Nobody to write to yet" action={<ButtonLink to="/hq/new">Set up a society</ButtonLink>}>Once a society has people in it, one message reaches all of them.</Empty>}
    >
      {(p) => <Desk p={p} />}
    </Await>
  )
}

type Saved = Omit<Message, 'to' | 'file'> & { to: string[] | null }

function Desk({ p }: { p: Portfolio }) {
  const api = useApi()
  const me = useMe()
  // Two phones beside the form need a wide desk.
  const wide = useMedia('(min-width: 1180px)')
  const now = useNow(60_000)
  const light = lights[dayPart(now)]
  const [words, tall] = useTall<HTMLElement>()
  const org = me.hats.find((h) => h.id === me.active.id)?.org ?? 'head office'
  const everyId = useMemo(() => p.societies.map((s) => s.id), [p.societies])
  // A half-written message survives a closed tab. The file does not: an upload nobody sent is not kept for long.
  const [saved, setSaved] = useStored<Saved | null>('hq-message', null)
  const [m, setM] = useState<Message>(() => ({ ...empty(everyId), ...saved, to: saved?.to?.filter((id) => everyId.includes(id)) ?? everyId, file: null }))
  const [tried, setTried] = useState(false)
  const [ask, setAsk] = useState(false)
  const [sent, setSent] = useState<Sent | null>(null)
  const send = useAct(api.org.broadcast.mutationOptions(), { touch: ['community', 'org'], feel: 'yes', done: (out, sent, here) => (here ? null : `"${sent.title}" has gone to ${plural(out.reach, 'person', 'people')}.`) })
  const every = m.to.length === everyId.length
  const wrong = missing(m, now)
  const set = (part: Partial<Message>) => setM((x) => ({ ...x, ...part }))
  useEffect(() => {
    const { file: _file, to, ...words } = m
    setSaved(sent || (!m.title && !m.body) ? null : { ...words, to: every ? null : to })
  }, [m, sent, every, setSaved])

  const chosen = p.societies.filter((s) => m.to.includes(s.id))
  const homes = chosen.reduce((n, s) => n + s.occupied, 0)
  const where = placesOf(m.to, p.societies)
  // Lit windows are homes with somebody in them: the ones this will reach.
  const plots = useMemo(
    (): Plot[] => p.societies.map((s) => { const on = m.to.includes(s.id); return { id: s.id, name: s.name, city: s.city, tree: s.tree as TreeId, towers: s.towers, tone: null, lights: { lit: on ? s.towers.map((t) => t.occupied) : 0 }, figure: on ? plural(s.occupied, 'home') : 'Not sent' } }),
    [p.societies, m.to],
  )
  const groups = [
    { value: 'every', label: 'Every society', ids: everyId },
    ...(Object.keys(kinds) as Society['kind'][]).map((k) => ({ value: k as string, label: kinds[k].label, ids: p.societies.filter((s) => s.kind === k).map((s) => s.id) })).filter((g) => g.ids.length && g.ids.length < everyId.length),
  ]
  const same = (ids: string[]) => ids.length === m.to.length && ids.every((id) => m.to.includes(id))

  const review = () => {
    setTried(true)
    if (Object.keys(wrong).length) {
      requestAnimationFrame(showWrong)
      return
    }
    setAsk(true)
  }
  const go = async () => {
    const out = await send.run(inputOf(m, every))
    setAsk(false)
    if (!out) return
    // The server answers with one notice for everybody, or with a copy for each society in the order of their names.
    const order = [...chosen].sort((a, b) => a.name.localeCompare(b.name))
    setSent({ title: m.title.trim(), at: new Date(present()), by: me.user.name, to: where, reach: out.reach, copies: order.map((s, i) => ({ societyId: s.id, noticeId: out.noticeIds.length === 1 ? out.noticeIds[0]! : out.noticeIds[i]! })) })
    setTried(false)
    setM(empty(everyId))
    if (!send.left()) window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  if (sent) return <SentNow sent={sent} societies={p.societies} onAgain={() => setSent(null)} />

  const bad = (k: keyof typeof wrong) => (tried ? (wrong[k] ?? null) : null)
  const button = (
    <Button size="l" full tone={m.kind === 'urgent' ? 'stop' : 'enamel'} icon={PaperPlaneTilt} onClick={review}>
      {m.to.length ? `Send to ${where}` : 'Send'}
    </Button>
  )
  return (
    <div className="mx-auto w-full max-w-[110rem]">
      <div className="relative">
        <Street many plots={plots} picked={m.to} onPick={(id) => set({ to: m.to.includes(id) ? m.to.filter((x) => x !== id) : [...m.to, id] })} label="Societies to send to" headroom={Math.max(wide ? 144 : 138, tall + 10)}>
          <header ref={words} className={cx('pointer-events-none absolute inset-x-0 top-0 [&>*]:pointer-events-auto', light.dark ? 'text-white' : 'text-[#14201a]')}>
            <div className="flex items-start gap-3 px-4 pt-[calc(1rem+var(--safe-top))] md:px-6 md:pt-5">
              <div className="min-w-0 flex-1">
                <p className="t-label opacity-85" aria-live="polite">{m.to.length ? `${count(homes)} homes in ${plural(m.to.length, 'society', 'societies')}` : 'Tap a society to switch its lights on'}</p>
                <h1 className="mt-0.5 text-[clamp(1.5rem,1.05rem+1.4vw,2.125rem)] font-[800] leading-[1.04] [font-stretch:115%]">Who should hear it?</h1>
              </div>
              <div className={cx('flex shrink-0 items-center gap-1.5', !wide && (light.dark ? '[&>button:first-child]:text-white' : '[&>button:first-child]:text-[#14201a]'))}><TopActions /></div>
            </div>
            <SkyChips className="mt-2" dark={light.dark} label="Choose together" value={groups.find((g) => same(g.ids))?.value ?? null} onChange={(v) => { const g = groups.find((x) => x.value === v)!; set({ to: same(g.ids) ? [] : g.ids }) }} options={groups.map((g) => ({ value: g.value, label: g.label, count: g.value === 'every' ? undefined : g.ids.length }))} />
          </header>
        </Street>
      </div>
      {bad('to') && <p role="alert" className="mx-4 mt-3 rounded-control bg-stop-soft px-4 py-3 t-label text-stop-text md:mx-6">{bad('to')}</p>}

      <div className={cx('px-4 pb-10 pt-6 md:px-6', wide && 'grid grid-cols-[minmax(0,1fr)_minmax(0,30rem)] items-start gap-10')}>
        <Compose m={m} set={set} bad={bad} footer={wide ? undefined : button} where={where} />
        <aside aria-label="How it will look" className={cx(wide && 'sticky top-[calc(1.5rem+var(--strip,0px))]')}>
          {wide ? (
            <div className="space-y-6">
              <div className="flex justify-center gap-7"><LockScreen message={m} home={chosen[0]} /><Opened message={m} from={org} /></div>
              {button}
            </div>
          ) : (
            <div className="mt-8 space-y-3">
              <h2 className="px-1 t-heading">On their phone</h2>
              <Alert message={m} className="ring-1 ring-line" />
              <Opened message={m} from={org} bare />
            </div>
          )}
        </aside>
      </div>
      <div className="px-4 pb-12 md:px-6"><SentBefore societies={p.societies} /></div>

      <Confirm open={ask} onClose={() => setAsk(false)} tone={m.kind === 'urgent' ? 'stop' : 'enamel'} title={m.kind === 'urgent' ? `Ring ${where} now?` : `Send to ${where}?`} yes="Send it now" busy={send.busy} onYes={() => void go()}>
        <p className="font-[680] [overflow-wrap:anywhere]">{m.title.trim()}</p>
        <p className="mt-2 text-ink-2">
          Goes to {audiences[m.audience].who} in {plural(m.to.length, 'society', 'societies')}{m.audience === 'staff' ? '' : `, about ${count(homes)} homes`}. {m.kind === 'urgent' ? 'It rings on every phone at once, muted or not.' : 'It is in their messages the moment you press the button.'}
        </p>
        <p className="mt-2 text-ink-2">It can be taken down later, but a message that has been read has been read.</p>
      </Confirm>
    </div>
  )
}

function Compose({ m, set, bad, footer, where }: { m: Message; set: (part: Partial<Message>) => void; bad: (k: 'title' | 'body' | 'day' | 'until') => string | null; footer?: React.ReactNode; where: string }) {
  const today = istDay()
  const left = 140 - m.body.trim().length
  return (
    <div className="space-y-6">
      <Field label="What kind of message" hint={noticeKinds[m.kind].about}>
        <Chips label="What kind of message" value={m.kind} onChange={(kind: Kind) => set({ kind })} options={(Object.keys(noticeKinds) as Kind[]).map((k) => ({ value: k, label: noticeKinds[k].label, icon: noticeKinds[k].icon }))} />
      </Field>
      <Field label="For">
        <Chips label="For" value={m.audience} onChange={(audience: Audience) => set({ audience })} options={(Object.keys(audiences) as Audience[]).map((a) => ({ value: a, label: audiences[a].label }))} />
      </Field>
      <Field label="Title" error={bad('title')}>
        <Input value={m.title} onChange={(e) => set({ title: e.target.value })} maxLength={120} autoComplete="off" className="text-lg font-[680]" />
      </Field>
      <Field label="Message" error={bad('body')} hint={m.body.trim() ? (left >= 0 ? 'All of it shows on the lock screen.' : 'The lock screen shows the first 140 letters. Put what matters there.') : undefined}>
        <Textarea value={m.body} onChange={(e) => set({ body: e.target.value })} rows={6} maxLength={4000} className="!max-h-[28rem] min-h-40" />
      </Field>
      {dated(m) && (
        <div className="space-y-4 rounded-card bg-slab/60 p-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Day" error={bad('day')}><Input type="date" min={today} value={m.day} onChange={(e) => set({ day: e.target.value })} /></Field>
            <Field label="Starts at"><Input type="time" value={m.time} onChange={(e) => set({ time: e.target.value })} aria-invalid={Boolean(bad('day')) || undefined} /></Field>
          </div>
          <Field label="Place" optional><Input value={m.venue} onChange={(e) => set({ venue: e.target.value })} maxLength={120} autoComplete="off" /></Field>
          <Switch checked={m.rsvp} onChange={(rsvp) => set({ rsvp })} label="Ask who is coming" sub="Each home says yes or no, and how many" />
        </div>
      )}
      <div className="divide-y divide-line border-y border-line">
        <Switch checked={m.needsAck} onChange={(needsAck) => set({ needsAck })} label="Ask them to confirm they have read it" sub="It stays on their first page until they do" />
        <Switch checked={m.pinned} onChange={(pinned) => set({ pinned })} label="Keep it at the top of the notice board" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Take it down after" optional error={bad('until')} hint={m.until ? undefined : dated(m) ? 'By itself, at the end of that day.' : 'Stays up until you take it down.'}><Input type="date" min={today} value={m.until} onChange={(e) => set({ until: e.target.value })} /></Field>
        <Attach file={m.file} onChange={(file) => set({ file })} />
      </div>
      {footer && <div aria-label={`Send to ${where}`}>{footer}</div>}
    </div>
  )
}

/** A letter or a picture to go with it. */
function Attach({ file, onChange }: { file: Message['file']; onChange: (f: Message['file']) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const take = async (f: File | undefined) => {
    if (!f) return
    setBusy(true)
    try {
      onChange({ id: await upload(f, 'document', f.name), name: f.name })
    } catch (e) {
      toast(sayError(e), { tone: 'bad' })
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }
  return (
    <div className="min-w-0">
      <p className="mb-1.5 t-label">Attachment<span className="ml-1.5 font-[450] text-ink-3">optional</span></p>
      <input ref={input} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void take(e.target.files?.[0])} />
      {file ? (
        <div className="flex h-[3.125rem] items-center gap-2 rounded-control bg-slab pl-4 pr-1.5"><Paperclip size={18} weight="bold" className="shrink-0" aria-hidden /><span className="min-w-0 flex-1 truncate font-[560]">{file.name}</span><IconButton icon={X} label="Take the file off" size={38} onClick={() => onChange(null)} /></div>
      ) : (
        <Button tone="line" icon={Paperclip} busy={busy} onClick={() => input.current?.click()} className="w-full !min-h-[3.125rem]">Add a PDF or a photo</Button>
      )}
    </div>
  )
}
