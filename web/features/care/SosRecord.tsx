import { ClockCounterClockwise, PhoneCall } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useParams } from 'react-router'
import { fmtPhone } from '@shared/format'
import { placeHi } from '@shared/placeWords'
import { useMe } from '@/app/me'
import { floorWords } from '@/features/people/words'
import { isNotFound, useApi, type Out } from '@/lib/api'
import { useNow } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { ButtonLink } from '@/ui/Button'
import { Await, Empty } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { Facts } from '@/ui/Surface'
import { clock, sosFace } from './words'

type Alert = Out['care']['alert']

/**
 * Where a message about an alert leads, and the strip at the top of every page: while it is open, to where exactly help is needed and
 * whom to phone, for whoever is running there. Once it is over, this says how it went. It may have been in another society, or about the
 * flat of somebody's parents.
 */
export function SosRecord({ back, id }: { back: string; /** Else from the address. */ id?: string }) {
  const params = useParams()
  const api = useApi()
  const { t } = useWords()
  const alert = useQuery(api.care.alert.queryOptions({ alertId: id ?? params.id ?? '' }))
  return (
    <Page title="SOS" back={back}>
      {isNotFound(alert.error) ? (
        <Empty icon={ClockCounterClockwise} title={t('This alert is not here', 'यह अलर्ट यहां नहीं है')} action={<ButtonLink to={back} tone="slab">{t('Go back', 'वापस जाएं')}</ButtonLink>}>{t('It may have been sent to you in another role, or the link is not complete.', 'हो सकता है यह आपको किसी दूसरी भूमिका में मिला हो, या लिंक अधूरा है।')}</Empty>
      ) : (
        <Await query={alert}>{(a) => <Record alert={a} />}</Await>
      )}
    </Page>
  )
}

function Record({ alert: a }: { alert: Alert }) {
  const me = useMe()
  const { t, day, time } = useWords()
  const open = a.status === 'active' || a.status === 'acknowledged'
  const face = sosFace[a.kind]
  const closed = a.endedBy && a.endedBy !== a.ackBy ? a.endedBy : null
  // Nobody needs a button to phone themselves, and in a drill a guard gets numbers with their middle hidden.
  const numbers = [
    { name: a.mine ? null : a.raisedBy, phone: a.phone },
    { name: t(`flat ${a.unit}`, `फ्लैट ${a.unit}`), phone: a.homePhone },
    { name: a.ackById === me.user.id ? null : a.ackBy, phone: a.ackPhone },
  ].filter((n) => open && n.name && /^\d{6,}$/.test(n.phone ?? ''))
  return (
    <article className="card max-w-xl p-5">
      <div className="flex items-center gap-4">
        <span className="grid size-14 shrink-0 place-items-center rounded-[34%] bg-stop-soft text-stop-text"><face.icon size={32} weight="fill" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <h2 className="t-title">{a.drill && `${t('Drill', 'अभ्यास')}: `}{t(face.en, face.hi)}</h2>
          <p className="mt-1 text-ink-2">{day(a.createdAt)}, {time(a.createdAt)}</p>
        </div>
        {open && <Running since={a.createdAt} />}
      </div>
      <Facts
        className="mt-5"
        items={[
          [t('Where', 'कहां'), <span key="w" className="inline-flex flex-wrap items-center justify-end gap-x-2.5 gap-y-1">{a.unitId ? <Plate label={a.unit} size="s" /> : t(a.unit, placeHi(a.unit))}{a.tower && a.floor !== null && `${t(`Tower ${a.tower}`, `टावर ${a.tower}`)}, ${floorWords(a.floor, t).toLowerCase()}`}</span>],
          ...fact(a.societyId !== me.society?.id && a.unit !== a.society && a.society, t('Society', 'सोसाइटी')),
          // Raised by staff for a flat, it has the flat in the place of a name.
          [t('Who', 'कौन'), a.own || a.name !== a.unit ? a.name : t(`Passed on by ${a.raisedBy}`, `${a.raisedBy} ने खबर दी`)],
          ...fact(a.note, t('Note', 'नोट')),
          [t('Answered', 'जवाब'), a.ackBy && a.respondSeconds !== null ? t(`${a.ackBy}, after ${clock(a.respondSeconds * 1000)}`, `${a.ackBy}, ${clock(a.respondSeconds * 1000)} में`) : t('Nobody yet', 'अभी किसी ने नहीं')],
          ...fact(a.backBy !== a.ackBy && a.backBy, t('Could not go', 'नहीं जा सके')),
          [t('How it ended', 'क्या हुआ'), a.outcome || t('Still open', 'अभी जारी है')],
          ...fact(closed, t('Closed by', 'किसने बंद किया')),
        ]}
      />
      {numbers.length > 0 && (
        <div className="mt-5 grid gap-2.5">
          {numbers.map((n) => (
            <a key={n.name} href={`tel:${n.phone}`} className="flex min-h-14 items-center gap-3 rounded-control bg-go-soft px-4 py-2 text-go-text active:scale-[0.985]">
              <PhoneCall size={24} weight="fill" className="shrink-0" aria-hidden />
              <span className="min-w-0 flex-1 font-[680] leading-tight [overflow-wrap:anywhere]">{t(`Call ${n.name}`, `${n.name} को फ़ोन करें`)}</span>
              <span className="shrink-0 font-[600] t-num">{fmtPhone(n.phone!)}</span>
            </a>
          ))}
        </div>
      )}
    </article>
  )
}

const fact = (said: ReactNode, name: string): [ReactNode, ReactNode][] => (said ? [[name, said]] : [])

function Running({ since }: { since: Date }) {
  const now = useNow(1000)
  return <span className="text-2xl font-[760] t-num text-stop-text" role="timer" aria-live="off">{clock(now - since.getTime())}</span>
}
