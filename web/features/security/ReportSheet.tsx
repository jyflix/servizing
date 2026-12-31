import { CaretRight, Siren } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { INCIDENT_KINDS, type IncidentKind } from '@shared/security'
import { useBase } from '@/app/base'
import { useMe, useSociety } from '@/app/me'
import { placeHi } from '@/features/gate/placeWords'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useWords } from '@/lib/i18n'
import { goto } from '@/lib/nav'
import { Button } from '@/ui/Button'
import { Chips, Choice, Field, Input, Textarea } from '@/ui/Form'
import { PhotoPicker } from '@/ui/Photo'
import { Sheet } from '@/ui/Sheet'
import { useDraft } from './draft'
import { useOnce } from './once'
import { incidentFace, incidentKinds, severityWords, WHAT_HAPPENED, type Severity } from './words'

const TITLE = 100
/** The first sentence becomes the headline. The rest is kept whole, and no words at all is fine too. */
function inWords(text: string, kind: IncidentKind): { title: string; detail: string } {
  const all = text.trim()
  if (!all) return { title: WHAT_HAPPENED[kind][0], detail: '' }
  const sentence = all.split(/\n|[.।?]\s/)[0]!.trim()
  if (sentence.length <= TITLE) return { title: sentence, detail: sentence.length < all.length - 1 ? all : '' }
  return { title: `${sentence.slice(0, TITLE - 4).replace(/\s+\S*$/, '')} ...`, detail: all }
}

/** Eight things that happen, large enough for a thumb in the dark. The two that cannot wait stand first and in red. */
export function KindPad({ onPick, compact }: { onPick: (k: IncidentKind) => void; compact?: boolean }) {
  const { t, pick } = useWords()
  return (
    <div className="grid grid-cols-2 gap-2.5 min-[900px]:grid-cols-4">
      {incidentKinds.map((k) => {
        const { icon: Icon, usual } = incidentFace[k]
        const now = usual === 'high'
        return (
          <button key={k} type="button" onClick={() => { haptic('light'); onPick(k) }} className={cx('flex flex-col items-start justify-between rounded-card p-3.5 text-left transition-[transform,filter] duration-100 active:scale-[0.97] active:brightness-95', compact ? 'min-h-24' : 'min-h-[7.25rem]', now ? 'bg-stop-soft text-stop-text' : 'card')}>
            <Icon size={34} weight={now ? 'fill' : 'duotone'} className={cx(!now && 'text-ink-2')} aria-hidden />
            <span className="mt-2">
              <span className="block text-lg font-[720] leading-tight">{pick(INCIDENT_KINDS[k])}</span>
              <span className={cx('mt-0.5 block t-small leading-tight', !now && 'text-ink-2')}>{t(...WHAT_HAPPENED[k])}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}

/** Under a minute, one hand: where, a photo, a few words or none, how serious. `ask` shows the kinds first, for the office. */
export function ReportSheet({ kind, ask, onKind, onClose }: { kind: IncidentKind | null; ask?: boolean; onKind?: (k: IncidentKind) => void; onClose: () => void }) {
  const { t, pick } = useWords()
  const [kept, setKept] = useState(kind)
  if (kind && kind !== kept) setKept(kind)
  const choosing = Boolean(ask && !kind)
  return (
    <Sheet open={choosing || kind !== null} onClose={onClose} title={choosing ? t('What happened?', 'क्या हुआ?') : kept ? pick(INCIDENT_KINDS[kept]) : ''} width={520}>
      {choosing ? <div className="pb-2 [&>div]:!grid-cols-2"><KindPad compact onPick={(k) => onKind?.(k)} /></div> : kept && <Report key={kept} kind={kept} onDone={onClose} />}
    </Sheet>
  )
}

function Report({ kind, onDone }: { kind: IncidentKind; onDone: () => void }) {
  const api = useApi()
  const me = useMe()
  const base = useBase()
  const { t } = useWords()
  const { gates } = useSociety()
  const [place, setPlace] = useState('')
  const [photos, setPhotos, sentPhoto] = useDraft<string[]>(`photo ${kind}`, [])
  const [words, setWords, sentWords] = useDraft(`incident ${kind}`, '')
  const [severity, setSeverity] = useState<Severity>(incidentFace[kind].usual)
  // The points of the round are the places a guard already has names for.
  const points = useQuery(api.security.checkpoints.queryOptions(undefined, { enabled: me.can('patrol.walk') || me.can('patrol.review'), staleTime: 5 * 60_000 }))
  const places = [...new Set([...gates, ...(points.data ?? []).filter((p) => p.active).map((p) => p.name)])].slice(0, 10)
  const tell = me.can('incident.manage') ? t('Reported', 'लिख लिया') : t('Sent. The supervisor has been told.', 'भेज दिया। सुपरवाइज़र को बता दिया।')
  const send = useOnce(api.security.report.mutationOptions(), { touch: ['security'], feel: 'yes', done: tell, onDone: () => { sentPhoto(); sentWords(); onDone() } })
  return (
    <form
      className="space-y-6 pb-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (!send.busy) void send.run({ kind, severity, place: place.trim(), photoId: photos[0], ...inWords(words, kind) })
      }}
    >
      {incidentFace[kind].usual === 'high' && (
        <Link to={`${base}/sos`} viewTransition onClick={() => goto('push')} className="flex min-h-16 items-center gap-3.5 rounded-control bg-stop px-4 py-3 text-white active:brightness-110">
          <Siren size={32} weight="fill" className="shrink-0" aria-hidden />
          <span className="min-w-0 flex-1 text-[1.0625rem] font-[720] leading-snug">{t('Is anyone in danger? Press SOS first.', 'किसी को खतरा है? पहले SOS दबाएं।')}</span>
          <CaretRight size={20} weight="bold" aria-hidden />
        </Link>
      )}
      <Field label={t('Where', 'कहां')} optional>
        <Chips className="mb-2.5" label={t('Where', 'कहां')} value={place} onChange={(p) => setPlace(place === p ? '' : p)} options={places.map((p) => ({ value: p, label: t(p, placeHi(p)) }))} />
        <Input value={places.includes(place) ? '' : place} onChange={(e) => setPlace(e.target.value)} maxLength={80} autoComplete="off" placeholder={t('Or write the place or the flat', 'या जगह या फ्लैट लिखें')} className="h-14" />
      </Field>
      <PhotoPicker ids={photos} onChange={setPhotos} kind="incident" max={1} label={t('Photo', 'फ़ोटो')} prompt={t('Take a photo', 'फ़ोटो लें')} />
      <Field label={t('What did you see?', 'आपने क्या देखा?')} optional>
        <Textarea value={words} onChange={(e) => setWords(e.target.value)} maxLength={1000} placeholder={t(...WHAT_HAPPENED[kind])} className="text-lg" />
      </Field>
      <div>
        <p className="mb-1.5 t-label">{t('How serious is it?', 'कितना गंभीर है?')}</p>
        <Choice<Severity> columns={1} label={t('How serious is it?', 'कितना गंभीर है?')} value={severity} onChange={setSeverity} options={(['high', 'medium', 'low'] as const).map((s) => ({ value: s, label: t(severityWords[s].en, severityWords[s].hi) }))} />
      </div>
      <Button type="submit" size="xl" full tone={severity === 'high' ? 'stop' : 'enamel'} busy={send.busy}>
        {me.can('incident.manage') ? t('Save the report', 'रिपोर्ट सेव करें') : t('Tell the supervisor', 'सुपरवाइज़र को बताएं')}
      </Button>
    </form>
  )
}
