import { ArrowUUpLeft, Footprints, PhoneCall, Siren } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'motion/react'
import { useState } from 'react'
import { Link } from 'react-router'
import { fmtPhone } from '@shared/format'
import { addDays, fmtDate, MINUTE } from '@shared/time'
import { useBase } from '@/app/base'
import { useMe, useSociety } from '@/app/me'
import { UNDO_MS, type Held } from '@/features/team/useHeld'
import { useAct, useApi, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useStored } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { goto, useGo } from '@/lib/nav'
import { Button } from '@/ui/Button'
import { CallButton } from '@/ui/Call'
import { Plate } from '@/ui/Plate'
import { Confirm, Sheet } from '@/ui/Sheet'
import { Row, Rows } from '@/ui/Surface'

type Person = Out['care']['board']['waiting'][number]
/** How somebody was, as it is written down. */
export interface How {
  via: 'call' | 'visit'
  note: string
}
const answers: { en: string; hi: string; note: string; good?: boolean }[] = [
  { en: 'All well', hi: 'सब ठीक', note: '', good: true },
  { en: 'Unwell', hi: 'तबीयत ठीक नहीं', note: 'Not feeling well' },
  { en: 'Out today', hi: 'घर पर नहीं', note: 'Out today, family knows' },
]

/** Somebody who has not tapped: ring them, or their family, and say how they are with one more tap. */
export function ToCall({ person: p, day, held, onHow, onUndo }: { person: Person; day: string; held?: Held<How>; onHow: (how: How) => void; onUndo: () => void }) {
  const api = useApi()
  const base = useBase()
  const { t, time } = useWords()
  const [no, setNo] = useState(false)
  // Kept on this desk for the day, so nobody has to remember whom they have already tried.
  const [tried, setTried] = useStored<{ day: string; at: number; answer: boolean } | null>(`call-${p.residentId}`, null)
  const flat = useQuery(api.people.flat.queryOptions({ unitId: p.unitId }, { staleTime: 10 * MINUTE }))
  const family = flat.data?.people.filter((x) => x.id !== p.residentId && x.phone && !x.child).slice(0, 2) ?? []
  const today = tried?.day === day ? tried : null
  const called = () => setTried({ day, at: Date.now(), answer: true })
  const phone = p.phone ?? (p.homePhone || null)
  const old = p.lastDay !== addDays(day, -1)
  const last = p.lastDay ? (old ? t(`Last heard from on ${fmtDate(p.lastDay, { weekday: true, year: false })}`, `आखिरी बार ${fmtDate(p.lastDay, { year: false })} को`) : t('Tapped yesterday', 'कल बताया था')) : t('Not heard from this month', 'इस महीने कुछ नहीं बताया')
  return (
    <div className="relative px-4 py-3.5">
      <div className="flex items-start gap-3.5">
        <Plate label={p.unit} className="mt-0.5" />
        <div className="min-w-0 flex-1">
          <p className="text-lg font-[680] leading-snug [overflow-wrap:anywhere]">{p.name}</p>
          <p className="t-small text-ink-2">
            {today ? <span className={cx('font-[640]', !today.answer && 'text-bay-text')}>{today.answer ? t(`Called at ${time(today.at)}`, `${time(today.at)} पर फ़ोन किया`) : t(`No answer at ${time(today.at)}`, `${time(today.at)} पर जवाब नहीं`)}</span> : <span className={old ? 'font-[600] text-bay-text' : undefined}>{last}</span>}
            {phone && <span className="ml-2.5 text-ink-3 t-num max-[899px]:hidden">{fmtPhone(phone)}</span>}
          </p>
        </div>
        <span onClickCapture={called}><CallButton phone={phone} name={p.name} full={!today} className={today ? '!size-12' : '!w-auto !bg-go !px-5 !text-white enamelled'} /></span>
      </div>
      {held ? (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-control bg-go-soft py-1.5 pl-4 pr-1.5 text-go-text" role="status">
          <span className="font-[660]">{held.value.note || t('All well', 'सब ठीक')}</span>
          {held.sent ? <span className="grid h-11 place-items-center pr-3 t-small">{t('Saved', 'सेव हो गया')}</span> : <button type="button" onClick={onUndo} className="flex min-h-11 items-center gap-1.5 rounded-[0.7rem] bg-card px-3.5 font-[660] text-ink active:scale-95"><ArrowUUpLeft size={18} weight="bold" aria-hidden />{t('Undo', 'वापस')}</button>}
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-3">
          <div role="group" aria-label={t(`How is ${p.name}?`, `${p.name} कैसे हैं?`)} className="grid min-w-[17rem] flex-[2] grid-cols-4 gap-1.5">
            {answers.map((a) => (
              <button key={a.en} type="button" onClick={() => onHow({ via: 'call', note: a.note })} className={cx('min-h-11 rounded-xl px-1 text-[0.9375rem] font-[640] leading-tight transition-transform duration-100 active:scale-95', a.good && today?.answer ? 'bg-go text-white enamelled' : 'bg-card shadow-[inset_0_0_0_1.5px_var(--slab-2)] hover:bg-slab')}>{t(a.en, a.hi)}</button>
            ))}
            <button type="button" onClick={() => { setTried({ day, at: Date.now(), answer: false }); setNo(true) }} className="min-h-11 rounded-xl bg-card px-1 text-[0.9375rem] font-[640] leading-tight shadow-[inset_0_0_0_1.5px_var(--slab-2)] transition-transform duration-100 hover:bg-slab active:scale-95">{t('No answer', 'जवाब नहीं')}</button>
          </div>
          {family.length > 0 && (
            <div className="flex min-w-[12rem] flex-1 flex-wrap gap-x-4 gap-y-1.5">
              {family.slice(0, 1).map((f) => <a key={f.id} href={`tel:+91${f.phone}`} className="flex min-h-11 min-w-0 items-center gap-2 t-label"><PhoneCall size={19} weight="duotone" className="shrink-0 text-go-text" aria-hidden /><span className="min-w-0"><span className="block truncate font-[640]">{f.name}</span><span className="block t-small text-ink-3">{f.livesHere ? t('Family, same flat', 'परिवार, इसी फ्लैट में') : t('Family, lives elsewhere', 'परिवार, कहीं और रहते हैं')}</span></span></a>)}
            </div>
          )}
          {flat.data && !family.length && <Link to={`${base}/people/${p.unitId}`} viewTransition onClick={() => goto('push')} className="flex min-h-11 flex-1 items-center t-label text-ink-2 underline decoration-slab-2 underline-offset-4">{t('Add a family number', 'परिवार का नंबर जोड़ें')}</Link>}
        </div>
      )}
      {held && !held.sent && <motion.span aria-hidden className="absolute inset-x-0 bottom-0 h-[3px] origin-left bg-go" initial={{ scaleX: 1 }} animate={{ scaleX: 0 }} transition={{ duration: UNDO_MS / 1000, ease: 'linear' }} />}
      <NoAnswer open={no} onClose={() => setNo(false)} person={p} family={family} onSeen={() => { setNo(false); onHow({ via: 'visit', note: 'Did not answer the phone' }) }} />
    </div>
  )
}

/** What to do when nobody picks up, in the order it is usually done. */
function NoAnswer({ open, onClose, person: p, family, onSeen }: { open: boolean; onClose: () => void; person: Person; family: { id: string; name: string; phone: string | null; livesHere: boolean }[]; onSeen: () => void }) {
  const api = useApi()
  const me = useMe()
  const base = useBase()
  const go = useGo()
  const society = useSociety()
  const { t } = useWords()
  const [sure, setSure] = useState(false)
  const help = useAct(api.care.raiseSos.mutationOptions(), { touch: ['care'], feel: 'yes', onDone: () => go(`${base}/sos`) })
  return (
    <>
      <Sheet open={open && !sure} onClose={onClose} title={t(`No answer from ${p.unit}`, `${p.unit} से जवाब नहीं`)} sub={p.name}>
        <div className="space-y-5 pb-2">
          <Rows>
            {family.map((f) => <Row key={f.id} title={t(`Ring ${f.name}`, `${f.name} को फ़ोन करें`)} sub={f.livesHere ? t('Family, same flat', 'परिवार, इसी फ्लैट में') : t('Family, lives elsewhere', 'परिवार, कहीं और रहते हैं')} end={<CallButton phone={f.phone} name={f.name} />} />)}
            {p.homePhone && p.homePhone !== p.phone && <Row title={t('Ring the phone in the flat', 'फ्लैट के फ़ोन पर करें')} sub={fmtPhone(p.homePhone)} end={<CallButton phone={p.homePhone} name={p.unit} />} />}
            {society.gatePhone && (
              <Row
                title={t('Ask the gate to go and knock', 'गेट से कहें कि जाकर देखें')}
                sub={t('A guard can be at the door in a few minutes.', 'गार्ड कुछ मिनट में दरवाज़े पर पहुंच सकता है।')}
                end={<a href={`tel:${society.gatePhone}`} aria-label={t('Call the gate', 'गेट को फ़ोन करें')} className="grid size-11 place-items-center rounded-full bg-go-soft text-go-text active:scale-95"><PhoneCall size={20} weight="fill" aria-hidden /></a>}
              />
            )}
          </Rows>
          <Button tone="go" size="l" full icon={Footprints} onClick={onSeen}>{t('Someone has seen them, all well', 'किसी ने देख लिया, सब ठीक')}</Button>
          {me.can('sos.raise') && <Button tone="slab" full icon={Siren} className="text-stop-text" onClick={() => setSure(true)}>{t(`Raise the alarm for ${p.unit}`, `${p.unit} के लिए अलार्म बजाएं`)}</Button>}
        </div>
      </Sheet>
      <Confirm open={sure} onClose={() => setSure(false)} title={t(`Raise the alarm for ${p.unit}?`, `${p.unit} के लिए अलार्म बजाएं?`)} body={t('Every guard, the supervisor, the office and the people in this flat are alerted at once, as for a medical SOS.', 'हर गार्ड, सुपरवाइज़र, ऑफिस और इस फ्लैट के लोगों को मेडिकल SOS की तरह तुरंत खबर जाएगी।')} yes={t('Raise the alarm', 'अलार्म बजाएं')} busy={help.busy} onYes={() => void help.run({ kind: 'medical', unitId: p.unitId, note: `${p.name} did not answer the morning call` })} />
    </>
  )
}
