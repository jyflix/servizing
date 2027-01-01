import { CalendarBlank, Eye, PaperPlaneTilt } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useMemo, useRef, useState } from 'react'
import { plural } from '@shared/money'
import { addDays, atTime, endOfDay, fmtWhen, istDay, present } from '@shared/time'
import { useAsLeft } from '@/app/asLeft'
import { useMe, useSociety } from '@/app/me'
import { useAct, useApi } from '@/lib/api'
import { useMedia, useStored } from '@/lib/hooks'
import { useGo, useParam } from '@/lib/nav'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Await } from '@/ui/Feedback'
import { Chips, Choice, Field, Input, Select, Switch, Textarea } from '@/ui/Form'
import { Page } from '@/ui/Page'
import { Confirm, Sheet } from '@/ui/Sheet'
import { FilePicker } from './files'
import { PhonePreview } from './PhonePreview'
import { blanksIn, starters } from './starters'
import { audienceWords, noticeFace, sentTo, useHere, type Audience, type Notice, type NoticeKind, type StoredFile } from './words'

interface Draft {
  kind: NoticeKind
  title: string
  body: string
  audience: Audience
  towerId: string
  pinned: boolean
  needsAck: boolean
  dated: boolean
  day: string
  time: string
  venue: string
  rsvp: boolean
  /** Empty means it stays up, or comes down with the day it is about. */
  until: string
  file: StoredFile | null
}
const blank: Draft = { kind: 'general', title: '', body: '', audience: 'residents', towerId: '', pinned: false, needsAck: false, dated: false, day: '', time: '18:00', venue: '', rsvp: false, until: '', file: null }
const english = (en: string) => en
const kinds: NoticeKind[] = ['general', 'maintenance', 'urgent', 'meeting', 'event']
const audiences: Audience[] = ['residents', 'owners', 'tenants', 'staff', 'everyone']

/** `from` is an earlier notice to start from, or anything else for a clean page. */
export function PublishNotice({ from }: { from: string }) {
  const api = useApi()
  const { active } = useMe()
  const { id } = useSociety()
  const [kept, keep] = useStored<Draft>(`notice-draft-${active.id}-${id}`, blank)
  const again = from.startsWith('ntc_')
  // An old one used again is kept for this visit only. The place above belongs to the one that is half written.
  const [reused, keepReused] = useAsLeft<Draft | null>(`notice ${from}`, null)
  const old = useQuery(api.community.notice.queryOptions({ noticeId: from }, { enabled: again }))
  if (!again) return <Composer initial={{ ...blank, ...kept }} onKeep={keep} />
  return (
    <Await query={old}>
      {(n) => <Composer key={from} other={Boolean(kept.title || kept.body)} initial={reused ?? { ...blank, kind: n.kind, title: n.title, body: n.body, audience: n.audience, towerId: n.towerId ?? '', pinned: n.pinned, needsAck: n.needsAck, dated: Boolean(n.startsAt), venue: n.venue, rsvp: n.asksRsvp }} onKeep={keepReused} />}
    </Await>
  )
}

function Composer({ initial, onKeep, other }: { initial: Draft; onKeep: (d: Draft) => void; /** Another one is half written, and waits behind the clean page. */ other?: boolean }) {
  const api = useApi()
  const me = useMe()
  const go = useGo()
  const here = useHere()
  // The phone beside it keeps its width, so the form needs a wide desk. With less, the phone waits behind its button.
  const wide = useMedia('(min-width: 1180px)')
  const { id: societyId } = useSociety()
  const [, setNew] = useParam('new')
  const [d, setD] = useState(initial)
  const [look, setLook] = useState(false)
  const [ask, setAsk] = useState(false)
  const titleBox = useRef<HTMLDivElement>(null)
  const towers = useQuery(api.auth.societyTowers.queryOptions({ societyId }, { staleTime: Infinity }))
  const publish = useAct(api.community.publish.mutationOptions(), { touch: ['community', 'society'], feel: 'yes', done: (r) => (r.reach ? `Published for ${plural(r.reach, 'person', 'people')}` : 'Published. Nobody matches this yet, so no alerts went out.') })
  const set = (change: Partial<Draft>) => {
    const next = { ...d, ...change }
    setD(next)
    onKeep(next)
  }
  const mustDate = d.kind === 'event' || d.kind === 'meeting'
  const dated = mustDate || d.dated
  const startsAt = useMemo(() => (dated && d.day && d.time ? atTime(d.day, d.time) : null), [dated, d.day, d.time])
  const tower = d.audience === 'staff' ? undefined : towers.data?.find((x) => x.id === d.towerId)
  const to = sentTo({ audience: d.audience, tower: tower?.name ?? null }, english)
  const blanks = blanksIn(`${d.title} ${d.body}`)
  const missing = !d.title.trim() ? 'Give it a title' : !d.body.trim() ? 'Write the notice' : blanks.length ? `Fill in ${blanks[0]}` : dated && !startsAt ? 'Choose the day and time' : startsAt && startsAt.getTime() <= present() ? 'That time has already passed' : null

  const notice = useMemo(
    (): Notice => ({
      id: 'draft', kind: d.kind, title: d.title, body: d.body, audience: d.audience, towerId: tower?.id ?? null, tower: tower?.name ?? null, pinned: d.pinned, needsAck: d.needsAck, startsAt, venue: dated ? d.venue : '', asksRsvp: dated && d.rsvp,
      expiresAt: null, createdAt: new Date(present()), by: me.user.name, file: d.file, readAt: null, ackAt: null, myAnswer: null, to, fromHeadOffice: false, myPeople: null, expired: false, canAnswer: dated && d.rsvp,
    }),
    [d, tower, startsAt, dated, to, me.user.name],
  )
  const start = (id: string) => {
    const s = starters.find((x) => x.id === id)!
    set({ kind: s.kind, title: s.title, body: s.body, needsAck: s.needsAck ?? false, dated: s.dated ?? false, rsvp: s.rsvp ?? false })
    // Straight to the first gap, with it selected, ready to type over.
    setTimeout(() => {
      const box = titleBox.current?.querySelector('input')
      const at = s.title.indexOf('[')
      box?.focus()
      if (at >= 0) box?.setSelectionRange(at, s.title.indexOf(']') + 1)
    }, 30)
  }
  const send = async () => {
    const out = await publish.run({
      kind: d.kind, title: d.title, body: d.body, audience: d.audience, towerId: tower?.id, pinned: d.pinned, needsAck: d.needsAck, startsAt: startsAt ?? undefined, venue: dated ? d.venue : '', rsvp: dated && d.rsvp, fileId: d.file?.id,
      expiresAt: d.until ? endOfDay(d.until) : undefined,
    })
    setAsk(false)
    if (!out) return
    onKeep(blank)
    if (!publish.left()) go(`${here}/notices/${out.id}`, 'push', { replace: true })
  }

  const form = (
    <div className="space-y-7">
      {!d.body.trim() && (
        <Field label="Start from one you send often">
          <Chips label="Start from" value={null} onChange={start} options={starters.map((s) => ({ value: s.id, label: s.label }))} />
        </Field>
      )}
      <Field label="What is it about?">
        <Chips label="Kind of notice" value={d.kind} onChange={(kind) => set({ kind })} options={kinds.map((k) => ({ value: k, label: noticeFace[k].en, icon: noticeFace[k].icon }))} />
      </Field>
      <div className="space-y-4">
        <div ref={titleBox}>
          <Field label="Title" end={d.title.length > 80 ? <span className="text-ink-3 t-small t-num">{120 - d.title.length} left</span> : undefined}>
            <Input value={d.title} maxLength={120} onChange={(e) => set({ title: e.target.value })} className="text-lg font-[650]" autoComplete="off" />
          </Field>
        </div>
        <Field label="The notice" hint={blanks.length ? `Still to fill in: ${blanks.join(' ')}` : 'Leave an empty line between paragraphs. Start a line with a dash or a number to make a list.'}>
          <Textarea value={d.body} maxLength={4000} rows={7} onChange={(e) => set({ body: e.target.value })} className="!max-h-[26rem] min-h-44 leading-relaxed" />
        </Field>
        <FilePicker value={d.file} onChange={(file) => set({ file })} prompt="Attach a PDF or a picture" />
      </div>

      <div className="space-y-4">
        <Field label="Who is it for?">
          <Choice label="Who is it for" columns={wide ? 5 : 3} value={d.audience} onChange={(audience) => set({ audience })} options={audiences.map((a) => ({ value: a, label: audienceWords[a].en }))} />
        </Field>
        {d.audience !== 'staff' && (towers.data?.length ?? 0) > 1 && (
          <Field label="Which tower?">
            <Chips label="Tower" value={d.towerId || 'all'} onChange={(v) => set({ towerId: v === 'all' ? '' : v })} options={[{ value: 'all', label: 'All towers' }, ...towers.data!.map((x) => ({ value: x.id, label: x.name }))]} />
          </Field>
        )}
      </div>

      <div className="card px-4 py-1.5">
        {!mustDate && <Switch checked={d.dated} onChange={(v) => set({ dated: v })} label="It happens at a set time" sub="Shows the day like a page from a calendar" />}
        <AnimatePresence initial={false}>
          {dated && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring.calm} className="overflow-hidden">
              <div className="grid grid-cols-2 gap-3 px-0.5 pb-3 pt-2 min-[640px]:grid-cols-[minmax(9.5rem,1fr)_minmax(8.5rem,1fr)_minmax(0,1.6fr)]">
                <Field label="Day"><Input type="date" min={istDay()} value={d.day} onChange={(e) => set({ day: e.target.value })} /></Field>
                <Field label="Starts at"><Input type="time" value={d.time} onChange={(e) => set({ time: e.target.value })} /></Field>
                <Field label="Where" optional className="max-[639px]:col-span-2"><Input value={d.venue} maxLength={120} onChange={(e) => set({ venue: e.target.value })} placeholder="Clubhouse lawn" /></Field>
              </div>
              <Switch checked={d.rsvp} onChange={(v) => set({ rsvp: v })} label="Ask who is coming" sub="And how many from each family" />
            </motion.div>
          )}
        </AnimatePresence>
        <Switch checked={d.needsAck} onChange={(v) => set({ needsAck: v })} label="Ask people to confirm they have read it" sub="It stays on their home page until they do" />
        <Switch checked={d.pinned} onChange={(v) => set({ pinned: v })} label="Keep it at the top" />
      </div>
      <Field label="Take it down" className="max-w-md">
        <div className="grid grid-cols-[1.2fr_1fr] gap-3">
          <Select value={d.until ? 'day' : ''} onChange={(e) => set({ until: e.target.value ? addDays(istDay(), 7) : '' })}>
            <option value="">{dated ? 'At the end of that day' : 'When I remove it'}</option>
            <option value="day">After this day</option>
          </Select>
          {d.until && <Input type="date" aria-label="Last day on the board" min={d.day || istDay()} value={d.until} onChange={(e) => set({ until: e.target.value })} />}
        </div>
      </Field>
    </div>
  )
  const clear = other ? (
    <Button size="s" tone="ghost" onClick={() => setNew('1')}>Open the one you had started</Button>
  ) : (
    (d.title || d.body) && <Button size="s" tone="ghost" onClick={() => { setD(blank); onKeep(blank); setNew('1') }}>Start with a clean page</Button>
  )
  const send1 = <Button size="l" full icon={missing ? undefined : PaperPlaneTilt} tone={missing ? 'slab' : 'enamel'} disabled={Boolean(missing)} onClick={() => setAsk(true)}>{missing ?? `Publish for ${to.replace(/^./, (c) => c.toLowerCase())}`}</Button>

  return (
    <Page wide title="Write a notice" back={`${here}/notices`} actions={wide ? clear : <Button size="s" tone="slab" icon={Eye} onClick={() => setLook(true)}>Preview</Button>}>
      {wide ? (
        <div className="grid grid-cols-[minmax(0,48rem)_auto] items-start justify-start gap-10 min-[1500px]:gap-20">
          <div>{form}<div className="mt-7">{send1}</div></div>
          <div className="sticky top-[calc(5rem+var(--strip,0px))]"><PhonePreview notice={notice} /></div>
        </div>
      ) : (
        <>{form}<div className="space-y-2 text-center">{send1}{clear}</div></>
      )}
      <Sheet open={look} onClose={() => setLook(false)} title="On their phone"><PhonePreview notice={notice} /></Sheet>
      <Confirm open={ask} onClose={() => setAsk(false)} tone="enamel" title="Publish it now?" yes="Publish" busy={publish.busy} onYes={() => void send()} body={`${to} ${/^(everyone|staff)/i.test(to) ? 'gets' : 'get'} it at once${d.kind === 'urgent' ? ', even if they have muted notices' : ''}. An alert that has gone out cannot be called back.`}>
        {startsAt && <p className="mt-4 flex items-center gap-2 font-[600]"><CalendarBlank size={20} weight="duotone" aria-hidden />{fmtWhen(startsAt)}{d.venue && `, ${d.venue}`}</p>}
      </Confirm>
    </Page>
  )
}
