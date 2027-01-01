import { HandPalm, PencilSimple, PhoneCall, Prohibit, SignIn, SignOut } from '@phosphor-icons/react'
import { present } from '@shared/time'
import { AnimatePresence, motion } from 'motion/react'
import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useSociety } from '@/app/me'
import { useAct, useApi, type Out } from '@/lib/api'
import { useModal } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { Avatar } from '@/ui/Avatar'
import { Button } from '@/ui/Button'
import { Chips, Field, Input } from '@/ui/Form'
import { Status } from '@/ui/Lamp'
import { Menu } from '@/ui/Menu'
import { Plate } from '@/ui/Plate'
import { Sheet } from '@/ui/Sheet'
import { FacePhoto } from './FacePhoto'
import { PoliceCheck, useWhere, type Where } from './helperBits'
import { HelperFormSheet } from './HelperForm'
import { first, helperWords } from './words'

type Listed = Out['helpers']['list']['items'][number]
export interface CounterPerson extends Where, Pick<Listed, 'id' | 'name' | 'kind' | 'photoId' | 'verifiedOn' | 'status' | 'blockedReason'> {
  flats: string[]
  usualAt?: string
}

/** The flats they work in. A milkman has twenty of them, and the button underneath has to stay in sight. */
function Doors({ flats }: { flats: readonly string[] }) {
  const { t } = useWords()
  const [all, setAll] = useState(false)
  const shown = all || flats.length <= 8 ? flats : flats.slice(0, 7)
  return (
    <>
      {shown.map((f) => <Plate key={f} label={f} size="l" className="!text-[1.375rem]" />)}
      {flats.length > shown.length && <button type="button" onClick={() => setAll(true)} className="-my-1 min-h-11 rounded-xl px-2 text-lg font-[680] text-enamel-text active:bg-slab">{t(`and ${flats.length - shown.length} more`, `और ${flats.length - shown.length}`)}</button>}
    </>
  )
}

/** One person at the counter: the face to check against, where they are going, and the one thing to do. */
export function AtCounter({ person: p, gate, onBack, onDone, onChanged }: { person: CounterPerson; gate: string; onBack: () => void; onDone: (s: { name: string; photoId: string | null; out: boolean; at: Date; flats: string[] }) => void; onChanged: (p: CounterPerson) => void }) {
  const api = useApi()
  const { t } = useWords()
  const where = useWhere()
  const [stop, setStop] = useState(false)
  const [edit, setEdit] = useState(false)
  const done = (out: boolean, at: Date) => onDone({ name: p.name, photoId: p.photoId, out, at, flats: p.flats })
  const who = first(p.name)
  const said = (out: boolean) => (_out: unknown, _in: unknown, here: boolean) => (here ? null : out ? t(`${who} is out`, `${who} बाहर गए`) : t(`${who} is in`, `${who} अंदर आए`))
  const checkIn = useAct(api.helpers.checkIn.mutationOptions(), { touch: ['helpers'], feel: 'yes', done: said(false), about: who, onDone: (r) => done(false, r.inAt ?? new Date(present())) })
  const checkOut = useAct(api.helpers.checkOut.mutationOptions(), { touch: ['helpers'], feel: 'yes', done: said(true), about: who, onDone: (r) => done(true, r.outAt) })
  const save = useAct(api.helpers.save.mutationOptions(), { touch: ['helpers'], done: t('Photo saved', 'फ़ोटो सेव हो गई') })
  const now = where(p)
  const inside = p.state === 'inside'
  return (
    <article className="card overflow-hidden" aria-label={p.name}>
      <div className="flex items-start gap-4 p-4 pb-0">
        <FacePhoto name={p.name} photoId={p.photoId} size={136} onTaken={(photoId) => save.run({ id: p.id, name: p.name, kind: p.kind, photoId }).then((ok) => ok && !save.left() && onChanged({ ...p, photoId }))} />
        <div className="min-w-0 flex-1 pt-1">
          <div className="-mr-1.5 -mt-1.5 float-right">
            <Menu label={t('More', 'और')} items={[
              { label: t('Change details', 'जानकारी बदलें'), icon: PencilSimple, onClick: () => setEdit(true) },
              { label: t('Stop them from coming in', 'अंदर आने से रोकें'), icon: Prohibit, tone: 'stop', onClick: () => setStop(true) },
            ]} />
          </div>
          <h2 className="text-[1.75rem] font-[780] leading-[1.12] [overflow-wrap:anywhere]">{p.name}</h2>
          <p className="mt-1 text-lg font-[560] text-ink-2">{t(helperWords[p.kind].en, helperWords[p.kind].hi)}</p>
          <Status tone={now.tone} live={now.live} className="mt-2.5 max-w-full !whitespace-normal !text-[0.9375rem]">{now.text}</Status>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 px-4 pt-4">
        {p.flats.length ? <Doors flats={p.flats} /> : <p className="t-label text-ink-2">{t('Not linked to any flat yet', 'अभी किसी फ्लैट से नहीं जुड़े')}</p>}
      </div>
      <div className="px-4 pt-3.5 t-label"><PoliceCheck on={p.verifiedOn} /></div>
      <div className="space-y-2.5 p-4">
        {inside ? (
          <button type="button" autoFocus disabled={checkOut.busy} onClick={() => void checkOut.run({ helperId: p.id })} className="enamelled flex min-h-[5.25rem] w-full items-center justify-center gap-3.5 rounded-[1.25rem] bg-enamel text-2xl font-[760] text-white active:translate-y-px disabled:opacity-60"><SignOut size={36} weight="bold" aria-hidden />{t('Going out', 'बाहर जा रहे हैं')}</button>
        ) : (
          <button type="button" autoFocus disabled={checkIn.busy} onClick={() => void checkIn.run({ helperId: p.id, gate })} className="enamelled flex min-h-[5.25rem] w-full items-center justify-center gap-3.5 rounded-[1.25rem] bg-go text-2xl font-[760] text-white active:translate-y-px disabled:opacity-60"><SignIn size={36} weight="bold" aria-hidden />{t('Let in', 'अंदर आने दें')}</button>
        )}
        <Button tone="slab" size="l" full onClick={onBack}>{t('This is someone else', 'यह कोई और है')}</Button>
      </div>
      <StopSheet open={stop} onClose={() => setStop(false)} person={p} onStopped={(reason) => { setStop(false); onChanged({ ...p, status: 'blocked', blockedReason: reason }) }} />
      <HelperFormSheet open={edit} onClose={() => setEdit(false)} helper={p} onSaved={onBack} />
    </article>
  )
}

const REASONS: [string, string][] = [
  ['Theft complaint', 'चोरी की शिकायत'],
  ['Fought at the gate', 'गेट पर झगड़ा'],
  ['Card used by someone else', 'कार्ड किसी और ने इस्तेमाल किया'],
  ['A flat asked us to stop them', 'एक फ्लैट ने रोकने को कहा'],
]
/** The gate can stop somebody at once. Only the office lets them back, so the reason is written down. */
export function StopSheet({ open, onClose, person, onStopped }: { open: boolean; onClose: () => void; person: { id: string; name: string } | null; onStopped?: (reason: string) => void }) {
  const api = useApi()
  const { t } = useWords()
  const [why, setWhy] = useState('')
  const who = person ? first(person.name) : ''
  const block = useAct(api.helpers.block.mutationOptions(), { touch: ['helpers'], open, done: t(`${who} is stopped. Every gate sees it now.`, `${who} को रोक दिया। अब हर गेट पर दिखेगा।`), about: who, onDone: () => { onStopped?.(why); setWhy('') } })
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={person ? t(`Stop ${first(person.name)} at the gate?`, `${first(person.name)} को गेट पर रोकें?`) : ''}
      sub={t('Guards see this in red until the office lets them in again.', 'जब तक ऑफिस फिर से इजाज़त न दे, गार्ड को लाल निशान दिखेगा।')}
      width={460}
      footer={<div className="grid grid-cols-2 gap-3"><Button tone="slab" onClick={onClose}>{t('Go back', 'वापस')}</Button><Button tone="stop" busy={block.busy} disabled={why.trim().length < 3} onClick={() => person && void block.run({ helperId: person.id, reason: why.trim() })}>{t('Stop them', 'रोकें')}</Button></div>}
    >
      <Field label={t('Why', 'कारण')}><Chips label={t('Why', 'कारण')} value={why} onChange={setWhy} options={REASONS.map(([en, hi]) => ({ value: en, label: t(en, hi) }))} /></Field>
      <Input className="mt-3" value={REASONS.some(([en]) => en === why) ? '' : why} onChange={(e) => setWhy(e.target.value)} placeholder={t('Or write why', 'या कारण लिखें')} aria-label={t('Reason', 'कारण')} maxLength={160} />
    </Sheet>
  )
}

/** Red from edge to edge, with a sound. Nobody waves this through by accident. */
export function StopScreen({ person, onClose }: { person: CounterPerson | null; onClose: () => void }) {
  return createPortal(<AnimatePresence>{person && <Stop key={person.id} person={person} onClose={onClose} />}</AnimatePresence>, document.body)
}
function Stop({ person: p, onClose }: { person: CounterPerson; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const society = useSociety()
  const { t, lang } = useWords()
  useModal(ref)
  return (
    <dialog ref={ref} onCancel={(e) => { e.preventDefault(); onClose() }} aria-label={t('Do not let in', 'अंदर न आने दें')} className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden border-0 bg-transparent p-0 backdrop:bg-transparent">
      <motion.div initial={{ clipPath: 'circle(0% at 50% 40%)' }} animate={{ clipPath: 'circle(142% at 50% 40%)' }} exit={{ opacity: 0, transition: { duration: 0.14 } }} transition={{ duration: 0.3, ease: [0.2, 0, 0, 1] }} className="on-fill flex h-full flex-col bg-[#a92414] text-white">
        <div className="stripes h-7 shrink-0" />
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-7 overflow-y-auto px-6 text-center" role="alert">
          <span className="relative rounded-[2rem] bg-white p-2 shadow-lift">
            <Avatar name={p.name} photoId={p.photoId} size={148} className="!rounded-[1.6rem]" />
            <span className="absolute -bottom-4 -right-4 grid size-16 place-items-center rounded-full bg-[#a92414] ring-4 ring-white"><Prohibit size={40} weight="bold" aria-hidden /></span>
          </span>
          <div>
            <p className="text-[clamp(2.5rem,11.5vw,3.75rem)] font-[820] leading-[1.04] [font-stretch:110%]">{t('Do not let in', 'अंदर न आने दें')}</p>
            {lang === 'hi' && <p className="mt-1 text-xl font-[650] opacity-85">Do not let in</p>}
          </div>
          <div>
            <p className="text-2xl font-[720]">{p.name}</p>
            <p className="mx-auto mt-1.5 max-w-[32ch] text-lg text-white/90">{p.blockedReason ? t(`Reason: ${p.blockedReason}`, `कारण: ${p.blockedReason}`) : t('Stopped by the office', 'ऑफिस ने रोका है')}</p>
          </div>
        </div>
        <div className="mx-auto w-full max-w-md space-y-3 px-6 pb-[calc(1.5rem+var(--safe-bottom))]">
          <button type="button" autoFocus onClick={onClose} className="flex min-h-[4.75rem] w-full items-center justify-center gap-3 rounded-[1.25rem] bg-white text-2xl font-[740] text-[#a92414] active:scale-[0.985]"><HandPalm size={32} weight="bold" aria-hidden />{t('I have sent them back', 'वापस भेज दिया')}</button>
          {society.helpdesk.phone && <a href={`tel:${society.helpdesk.phone}`} className="flex min-h-14 items-center justify-center gap-2.5 rounded-2xl bg-white/15 text-lg font-[660]"><PhoneCall size={24} weight="bold" aria-hidden />{t('Call the office', 'ऑफिस को फ़ोन करें')}</a>}
        </div>
      </motion.div>
    </dialog>
  )
}
