import { CalendarBlank, Camera, HandCoins, Toolbox, User } from '@phosphor-icons/react'
import { useRef, useState, type ReactNode } from 'react'
import { categoryOf, subOf } from '@shared/catalog'
import { rupees } from '@shared/money'
import { isOpen } from '@shared/tickets'
import { useAct, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { upload } from '@/lib/files'
import { useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { toast } from '@/lib/toast'
import { Button } from '@/ui/Button'
import { CallButton } from '@/ui/Call'
import { Stamp } from '@/ui/Moments'
import { Plate } from '@/ui/Plate'
import { Rows, Section } from '@/ui/Surface'
import { useKeep } from './acts'
import { Costs } from './Costs'
import { priorityWords } from './face'
import { kitFor } from './kit'
import { Later } from './Later'
import { NextStep } from './NextStep'
import { PartsSheet } from './PartsSheet'
import { Proof, Shown } from './Photos'
import { placeHi } from '@/features/gate/placeWords'
import { PromiseClock } from './PromiseClock'
import { Rated } from './Rating'
import { Composer, Story } from './Story'
import { asWritten, jobTitle } from './jobWords'
import { onWhen, type Detail } from './words'

/**
 * One job, for the person doing it. The door to find, what is wrong, who to ring, what to carry, and the next step held at the
 * bottom of the screen where a thumb is. Hindi first, large, and readable in the sun.
 */
export function CrewView({ ticket: x, early, onLeave }: { ticket: Detail; early: boolean; onLeave: () => void }) {
  const words = useWords()
  const { t } = words
  const wide = useWide()
  const [parts, setParts] = useState(false)
  const open = isOpen(x.status)
  const over = x.status === 'closed' || x.status === 'cancelled'
  const { main, more } = jobTitle(x, t)

  const head = (
    <section className={cx('card relative overflow-hidden p-5', x.priority === 'emergency' && open && 'shadow-[inset_0_0_0_3px_var(--stop)]')}>
      <div className="flex items-start justify-between gap-3">
        {x.unit ? <Plate label={x.unit} size="xl" /> : <p className="text-[1.75rem] font-[800] leading-[1.08] [font-stretch:106%] [overflow-wrap:anywhere]">{t(x.place, placeHi(x.place))}</p>}
        {over && <Stamp size="m" tone={x.status === 'closed' ? 'go' : 'stop'} land={false} className="mt-2">{x.status === 'closed' ? t('Closed', 'बंद') : t('Cancelled', 'रद्द')}</Stamp>}
      </div>
      {x.unit && x.place && <p className="mt-2 font-[600] text-ink-2">{t(x.place, placeHi(x.place))}</p>}
      <h1 className="mt-4 t-title [overflow-wrap:anywhere]">{main}</h1>
      {more && <p className="mt-1 text-lg font-[620] leading-snug [overflow-wrap:anywhere]">{more}</p>}
      <p className="mt-1 t-label text-ink-2">
        {(x.priority === 'emergency' || x.priority === 'high') && <span className={cx('font-[700]', x.priority === 'emergency' ? 'text-stop-text' : 'text-bay-text')}>{t(priorityWords[x.priority].en, priorityWords[x.priority].hi)}, </span>}
        {kindOf(x, main, t)}
      </p>
      {x.detail && <p className="mt-3 whitespace-pre-line text-[1.0625rem] leading-snug [overflow-wrap:anywhere]">{asWritten(x.detail, t)}</p>}
      <Shown ticket={x} className="mt-4" />
      {over && <Proof ticket={x} className="mt-4" />}
      {x.status !== 'cancelled' && <PromiseClock ticket={x} className="mt-5 border-t border-line pt-4" />}
    </section>
  )

  const bring = kitFor(x.category, x.sub).bring
  const facts: ReactNode = open && (
    <Rows>
      {x.contact && (
        <Fact icon={User} label={t('Who to call', 'किसे फ़ोन करें')} end={<CallButton phone={x.contact.phone} name={x.contact.name || t('the flat', 'फ्लैट')} className="!size-14" />}>
          {x.contact.name || t('Someone at the flat', 'फ्लैट में कोई')}
        </Fact>
      )}
      {x.slotFrom && x.slotTo && <Fact icon={CalendarBlank} label={t('They asked for', 'इस समय बुलाया है')}>{`${onWhen(x.slotFrom, words)} ${t('to', 'से')} ${words.time(x.slotTo)}`}</Fact>}
      {bring.length > 0 && x.status !== 'in_progress' && <Fact icon={Toolbox} label={t('Take with you', 'साथ ले जाएं')}>{bring.map(([en, hi]) => t(en, hi)).join(', ')}</Fact>}
    </Rows>
  )

  const work = !early && (
    <>
      {x.canAddParts && <Working ticket={x} />}
      <Costs ticket={x} title={x.charges.length > 0 || x.parts.length > 0} />
      {over && x.rating !== null && <Section title={t('What they said', 'उन्होंने क्या कहा')}><Rated ticket={x} /></Section>}
    </>
  )
  const talk = early ? <Later className="h-72" says /> : (
    <Section title={t('What has happened', 'अब तक क्या हुआ')}>
      <div className="card p-4">
        <Story ticket={x} />
        <Composer ticket={x} stage="before" />
      </div>
    </Section>
  )
  const next = <NextStep ticket={x} onParts={() => setParts(true)} onLeave={onLeave} />
  return (
    <div className={cx(wide ? 'grid grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] items-start gap-6' : 'space-y-5')}>
      <div className="min-w-0 space-y-5">
        {head}
        {wide && next}
        {facts}
        {!wide && work}
      </div>
      <div className="min-w-0 space-y-5">
        {wide && work}
        {talk}
      </div>
      {!wide && next}
      <PartsSheet ticket={x} open={parts} onClose={() => setParts(false)} />
    </div>
  )
}

const kindOf = (x: Detail, said: string, t: (en: string, hi: string) => string): string => {
  const c = categoryOf(x.category)
  const s = subOf(x.category, x.sub)
  const kind = t(c.en, c.hi)
  // The title is often the kind of problem already. Saying it twice helps nobody.
  return s && t(s.en, s.hi) !== said ? `${kind}, ${t(s.en, s.hi).toLowerCase()}` : kind
}

function Fact({ icon: I, label, children, end }: { icon: typeof User; label: string; children: ReactNode; end?: ReactNode }) {
  return (
    <li className="flex min-h-[4.25rem] items-center gap-3.5 px-4 py-3">
      <I size={28} weight="duotone" className="shrink-0 text-ink-2" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block t-small text-ink-2">{label}</span>
        <span className="block text-[1.0625rem] font-[640] leading-snug [overflow-wrap:anywhere]">{children}</span>
      </span>
      {end}
    </li>
  )
}

/** While the job is going on: how it looked before, and the labour. Parts are added from the step at the bottom. */
function Working({ ticket: x }: { ticket: Detail }) {
  const api = useApi()
  const { t } = useWords()
  const keep = useKeep()
  const file = useRef<HTMLInputElement>(null)
  const [sending, setSending] = useState(false)
  const labour = useAct(api.tickets.addLabour.mutationOptions(), { touch: ['tickets'], done: t('Labour added', 'मज़दूरी जोड़ दी'), onDone: keep })
  const photo = useAct(api.tickets.addPhoto.mutationOptions(), { touch: ['tickets'], done: t('Photo added', 'फ़ोटो जोड़ी गई'), onDone: keep })
  const take = async (f: File | undefined) => {
    if (!f) return
    setSending(true)
    try {
      await photo.run({ ticketId: x.id, photoIds: [await upload(f, 'ticket', f.name)], stage: 'before' })
    } catch (e) {
      toast((e as Error).message, { tone: 'bad' })
    }
    setSending(false)
    if (file.current) file.current.value = ''
  }
  const wantsPhoto = !x.photos.some((p) => p.stage === 'before' && p.createdAt >= x.clockFrom)
  if (!wantsPhoto && x.labourPaise === null) return null
  return (
    <div className="grid gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(9.5rem,1fr))]">
      {wantsPhoto && <Button tone="line" size="l" icon={Camera} busy={sending || photo.busy} onClick={() => file.current?.click()} className="!px-3">{t('Photo before', 'पहले की फ़ोटो')}</Button>}
      {x.labourPaise !== null && <Button tone="line" size="l" icon={HandCoins} busy={labour.busy} onClick={() => void labour.run({ ticketId: x.id })} className="!px-3">{t(`Add labour, ${rupees(x.labourPaise)}`, `मज़दूरी ${rupees(x.labourPaise)}`)}</Button>}
      <input ref={file} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void take(e.target.files?.[0])} />
    </div>
  )
}
