import { CheckCircle } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { INCIDENT_KINDS } from '@shared/security'
import { useMe } from '@/app/me'
import { useApi, useApiClient } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { Button } from '@/ui/Button'
import { Empty, SkeletonRows } from '@/ui/Feedback'
import { Field, Textarea } from '@/ui/Form'
import { Status } from '@/ui/Lamp'
import { Stamp } from '@/ui/Moments'
import { Photo } from '@/ui/Photo'
import { Sheet } from '@/ui/Sheet'
import { Facts } from '@/ui/Surface'
import type { Incident } from './Incidents'
import { useDraft } from './draft'
import { useOnce } from './once'
import { first, sayAgain, severityWords } from './words'

/** How far back a link may point. There is no call for one incident, so it is looked for page by page. */
const PAGES_BACK = 8

/** The incident named in the address, from the lists on screen or from further back in the record. */
function useIncident(id: string | null, loaded: Incident[]) {
  const client = useApiClient()
  const here = loaded.find((i) => i.id === id)
  const q = useQuery({
    queryKey: [['security', 'incidentById'], { id }],
    enabled: Boolean(id) && !here,
    queryFn: async () => {
      let before: Date | undefined
      for (let n = 0; n < PAGES_BACK; n++) {
        const page = await client.security.incidents.query({ status: 'all', before })
        const hit = page.items.find((i) => i.id === id)
        if (hit || !page.more) return hit ?? null
        before = page.items[page.items.length - 1]!.createdAt
      }
      return null
    },
  })
  return { incident: here ?? q.data ?? null, gone: !here && (q.data === null || q.isError) }
}

/** A long report starts with its own headline. In full there is no need to read that sentence twice, so the kind stands above it. */
const saidTwice = (i: Incident): boolean => i.detail.startsWith(i.title.replace(/ \.\.\.$/, ''))

/** One incident in full, and the only place where it is closed. */
export function IncidentPanel({ id, loaded, onClose }: { id: string | null; loaded: Incident[]; onClose: () => void }) {
  const { t, pick } = useWords()
  const { incident, gone } = useIncident(id, loaded)
  // Held while the panel slides away, and while a closed one moves from the open list to the other.
  const [kept, setKept] = useState<Incident | null>(null)
  if (incident && incident !== kept) setKept(incident)
  const i = incident ?? (kept && (!id || kept.id === id) ? kept : null)
  return (
    <Sheet open={Boolean(id)} onClose={onClose} kind="side" title={i ? (saidTwice(i) ? pick(INCIDENT_KINDS[i.kind]) : sayAgain(i.title, t)) : gone ? t('Not found', 'नहीं मिली') : ' '} footer={i?.canClose ? <CloseIt key={i.id} incident={i} /> : undefined}>
      {i ? <Body incident={i} /> : gone ? <Empty compact title={t('This incident is no longer on record', 'यह घटना अब रिकॉर्ड में नहीं है')} /> : <SkeletonRows rows={4} />}
    </Sheet>
  )
}

function Body({ incident: i }: { incident: Incident }) {
  const me = useMe()
  const { t, pick, day, time, length } = useWords()
  const s = severityWords[i.severity]
  // Only an incident closed while it is on screen gets its stamp put down.
  const [wasOpen] = useState(i.status === 'open')
  return (
    <div className="space-y-5 pb-2">
      <div className="flex min-h-9 items-center justify-between gap-3">
        {i.status === 'open' ? <Status tone={s.tone} live={i.severity === 'high'}>{t(s.en, s.hi)}</Status> : <Stamp land={wasOpen}>{t('Closed', 'बंद')}</Stamp>}
      </div>
      {i.photoId && <Photo id={i.photoId} alt={t('Photo of the incident', 'घटना की फ़ोटो')} className="aspect-[4/3] w-full" />}
      {i.detail && <p className="whitespace-pre-line text-[1.0625rem] [overflow-wrap:anywhere]">{i.detail}</p>}
      <Facts
        items={[
          [t('What', 'क्या'), saidTwice(i) ? null : pick(INCIDENT_KINDS[i.kind])],
          [t('Where', 'कहां'), i.place],
          [t('Reported by', 'किसने बताया'), i.reportedById === me.user.id ? t('You', 'आपने') : i.reportedBy],
          [t('When', 'कब'), `${day(i.createdAt)}, ${time(i.createdAt)}`],
        ]}
      />
      {i.status === 'closed' && (
        <div className="rounded-control bg-go-soft px-4 py-3.5">
          <p className="flex items-center gap-2 t-label text-go-text">
            <CheckCircle size={19} weight="fill" aria-hidden />
            {i.closedBy && i.closedAt ? t(`${i.closedBy} closed it after ${length(i.closedAt.getTime() - i.createdAt.getTime())}`, `${i.closedBy} ने ${length(i.closedAt.getTime() - i.createdAt.getTime())} में बंद की`) : t('Closed', 'बंद')}
          </p>
          <p className="mt-1.5 text-[1.0625rem] font-[600] [overflow-wrap:anywhere]">{i.resolution}</p>
        </div>
      )}
      {i.status === 'open' && !i.canClose && <p className="t-label text-ink-2">{t('A supervisor or the society admin will close this and say what was done.', 'सुपरवाइज़र या एडमिन इसे बंद करेंगे और बताएंगे कि क्या किया।')}</p>}
    </div>
  )
}

function CloseIt({ incident: i }: { incident: Incident }) {
  const api = useApi()
  const me = useMe()
  const { t } = useWords()
  const [text, setText, sent] = useDraft(`close ${i.id}`, '')
  const told = i.reportedById !== me.user.id
  const close = useOnce(api.security.closeIncident.mutationOptions(), { touch: ['security', 'society'], feel: 'yes', done: told ? t(`Closed. ${first(i.reportedBy)} has been told.`, `बंद हो गई। ${first(i.reportedBy)} को बता दिया।`) : t('Closed', 'बंद हो गई'), onDone: sent })
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (text.trim() && !close.busy) void close.run({ incidentId: i.id, resolution: text.trim() }) }}>
      <Field label={t('What was done about it?', 'इस पर क्या किया गया?')} hint={told ? t(`${first(i.reportedBy)} will read this.`, `${first(i.reportedBy)} इसे पढ़ेंगे।`) : undefined}>
        <Textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={500} rows={2} className="min-h-[4.5rem]" />
      </Field>
      <Button type="submit" size="l" full className="mt-3" busy={close.busy} disabled={text.trim().length < 2}>
        {t('Close it', 'बंद करें')}
      </Button>
    </form>
  )
}
