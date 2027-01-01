import { Camera, LockSimple, PaperPlaneRight } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useId, useRef, useState } from 'react'
import { istDay } from '@shared/time'
import { useMe } from '@/app/me'
import { useAct, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { upload } from '@/lib/files'
import { useWords } from '@/lib/i18n'
import { toast } from '@/lib/toast'
import { spring } from '@/motion/tokens'
import { Avatar } from '@/ui/Avatar'
import { Button, IconButton } from '@/ui/Button'
import { Textarea } from '@/ui/Form'
import { Segmented } from '@/ui/Segmented'
import { useKeep } from './acts'
import { useDraft } from './draft'
import { lineOf } from './story'
import type { Detail, StoryEvent } from './words'

const SHOWN = 7

/** Everything that happened, in order: what people wrote as their own words, and the steps in between as single lines. */
export function Story({ ticket: x, full }: { ticket: Detail; full?: boolean }) {
  const { t } = useWords()
  const [all, setAll] = useState(false)
  const shown = all || full || x.events.length <= SHOWN + 1 ? x.events : x.events.slice(-SHOWN)
  const hidden = x.events.length - shown.length
  return (
    <div>
      {(hidden > 0 || x.olderEvents) && (
        <div className="mb-2 flex justify-center">
          {hidden > 0 ? (
            <Button size="s" tone="ghost" onClick={() => setAll(true)}>
              {t(`Show ${hidden} earlier`, `${hidden} पुरानी बातें दिखाएं`)}
            </Button>
          ) : (
            <p className="t-small text-ink-3">{t('Older steps are not shown', 'इससे पुरानी बातें नहीं दिखाई गई हैं')}</p>
          )}
        </div>
      )}
      <ol className="space-y-2.5" aria-live="polite" aria-relevant="additions">
        <AnimatePresence initial={false}>
          {shown.map((e, i) => (
            <motion.li key={e.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={spring.base}>
              {(i === 0 || istDay(shown[i - 1]!.createdAt) !== istDay(e.createdAt)) && <DayLine at={e.createdAt} />}
              {e.kind === 'comment' && !e.data ? <Said event={e} /> : <Step event={e} ticket={x} />}
            </motion.li>
          ))}
        </AnimatePresence>
      </ol>
    </div>
  )
}

function DayLine({ at }: { at: Date }) {
  const { day } = useWords()
  return (
    <p className="flex items-center gap-3 pb-1.5 pt-2 t-small text-ink-3 before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
      {day(at)}
    </p>
  )
}

function Step({ event: e, ticket }: { event: StoryEvent; ticket: Detail }) {
  const words = useWords()
  const line = e.kind === 'comment' ? { text: e.note } : lineOf(e, ticket, words)
  const dot = { good: 'bg-go', bad: 'bg-stop', quiet: 'bg-slab-2' }
  return (
    <div className="flex gap-3 pl-[0.8125rem] pr-1">
      <span className={cx('mt-[0.4rem] size-2 shrink-0 rounded-full', line.tone ? dot[line.tone] : 'bg-ink-3')} aria-hidden />
      <div className="min-w-0 flex-1 t-label [overflow-wrap:anywhere]">
        <p className={cx(line.struck && 'text-ink-3 line-through', line.tone === 'bad' ? 'text-stop-text' : line.tone === 'quiet' ? 'text-ink-2' : '')}>{line.text}</p>
        {line.note && <p className="mt-0.5 text-ink-2">{line.note}</p>}
      </div>
      <time className="shrink-0 t-small text-ink-3 t-num">{words.time(e.createdAt)}</time>
    </div>
  )
}

function Said({ event: e }: { event: StoryEvent }) {
  const me = useMe()
  const { t, time } = useWords()
  const mine = e.by === me.user.name && e.role === me.active.role
  const name = e.by ?? t('A neighbour', 'एक पड़ोसी')
  return (
    <div className={cx('flex items-end gap-2', mine && 'flex-row-reverse')}>
      {!mine && <Avatar name={name} size={34} />}
      <div className={cx('min-w-0 max-w-[82%] rounded-[1.125rem] px-3.5 py-2.5', e.internal ? 'bg-bay-soft' : mine ? 'bg-enamel-soft' : 'bg-slab', mine ? 'rounded-br-md' : 'rounded-bl-md')}>
        <p className={cx('flex items-center gap-1.5 t-small', e.internal ? 'text-bay-text' : 'text-ink-2')}>
          {e.internal && <LockSimple size={13} weight="fill" aria-hidden />}
          <span className="truncate">{e.internal ? t(`${mine ? 'You' : name}, only staff see this`, `${mine ? 'आप' : name}, सिर्फ़ स्टाफ़ को दिखता है`) : mine ? t('You', 'आप') : name}</span>
          <time className="ml-auto shrink-0 pl-2 text-ink-3 t-num">{time(e.createdAt)}</time>
        </p>
        <p className="mt-0.5 whitespace-pre-line leading-snug [overflow-wrap:anywhere]">{e.note}</p>
      </div>
    </div>
  )
}

type To = 'resident' | 'staff'
/** One box to write in. The office chooses who will read it, and the box changes colour so that nobody mixes the two up. */
export function Composer({ ticket: x, stage = 'issue' }: { ticket: Detail; stage?: 'issue' | 'before' }) {
  const api = useApi()
  const me = useMe()
  const { t } = useWords()
  const keep = useKeep()
  const id = useId()
  const [note, setNote, sent] = useDraft(`${x.id}/message`, '')
  const over = x.status === 'closed' || x.status === 'cancelled'
  const staff = me.active.role !== 'resident'
  const [to, setTo] = useState<To>('resident')
  const inside = staff && (to === 'staff' || over)
  const [sending, setSending] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const latest = useRef(note)
  latest.current = note
  const say = useAct(api.tickets.comment.mutationOptions(), {
    touch: ['tickets'],
    always: (now, was) => {
      keep(now)
      // On a slow line they may have gone on writing.
      if (latest.current === was.note) sent()
      else if (latest.current.startsWith(was.note)) setNote(latest.current.slice(was.note.length).trimStart())
    },
  })
  const add = useAct(api.tickets.addPhoto.mutationOptions(), { touch: ['tickets'], done: t('Photo added', 'फ़ोटो जोड़ी गई'), always: keep })
  const writes = x.you.owner || x.you.desk || x.you.worker || me.can('ticket.viewAll') || me.can('ticket.work')
  const acts = x.you.owner || x.you.desk || x.you.worker
  if (!writes || (over && !staff)) return null

  const send = () => {
    if (note.trim()) void say.run({ ticketId: x.id, note, internal: inside })
  }
  const attach = async (f: File | undefined) => {
    if (!f) return
    setSending(true)
    try {
      await add.run({ ticketId: x.id, photoIds: [await upload(f, 'ticket', f.name)], stage })
    } catch (e) {
      toast((e as Error).message, { tone: 'bad' })
    }
    setSending(false)
    if (file.current) file.current.value = ''
  }
  const hint = inside ? t('A note for the staff', 'स्टाफ़ के लिए नोट') : staff ? (x.unitId ? t('Write to the resident', 'निवासी को लिखें') : t('Write a message', 'संदेश लिखें')) : t('Write a message', 'संदेश लिखें')
  return (
    <form className="mt-4 space-y-2.5" onSubmit={(e) => { e.preventDefault(); send() }}>
      {staff && !over && (
        <Segmented<To> label={t('Who reads it', 'कौन पढ़ेगा')} value={to} onChange={setTo} options={[{ value: 'resident', label: x.unitId ? t('To the resident', 'निवासी को') : t('For everyone', 'सबके लिए') }, { value: 'staff', label: <span className="flex items-center justify-center gap-1.5"><LockSimple size={15} weight="bold" aria-hidden />{t('Staff only', 'सिर्फ़ स्टाफ़')}</span> }]} />
      )}
      <div className="flex items-end gap-2">
        <label htmlFor={id} className="sr-only">{hint}</label>
        <div className="min-w-0 flex-1">
          <Textarea id={id} rows={1} value={note} onChange={(e) => setNote(e.target.value)} placeholder={hint} maxLength={1000} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send() } }} className={cx('block !min-h-[3.125rem]', inside && '!bg-bay-soft')} />
        </div>
        {acts && !over && !note.trim() ? (
          <Button tone="slab" busy={sending || add.busy} aria-label={t('Add a photo', 'फ़ोटो जोड़ें')} className="!min-h-[3.125rem] !px-3.5" onClick={() => file.current?.click()}>
            {sending || add.busy ? '' : <Camera size={24} weight="bold" aria-hidden />}
          </Button>
        ) : (
          <IconButton icon={PaperPlaneRight} type="submit" label={t('Send', 'भेजें')} size={50} disabled={!note.trim() || say.busy} className="!rounded-control !bg-enamel !text-white enamelled" />
        )}
      </div>
      <input ref={file} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void attach(e.target.files?.[0])} />
    </form>
  )
}
