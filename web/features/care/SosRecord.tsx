import { ClockCounterClockwise, Siren } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router'
import { useMe } from '@/app/me'
import { useApi } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { ButtonLink } from '@/ui/Button'
import { Await, Empty } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { Facts } from '@/ui/Surface'
import { clock, sosFace } from './words'

/**
 * Where a message about an alert leads. While the alert is open the alarm itself lies over this page; once it is over, this says
 * how it went.
 */
export function SosRecord({ back }: { back: string }) {
  const { id } = useParams()
  const api = useApi()
  const me = useMe()
  const { t, day, time } = useWords()
  const responds = me.can('sos.respond')
  const past = useQuery(api.care.sosHistory.queryOptions({}, { enabled: responds, select: (h) => ({ found: h.items.find((a) => a.id === id) ?? null }) }))
  const mine = useQuery(api.care.mySos.queryOptions(undefined, { enabled: !responds, select: (m) => ({ found: [...m.open, ...(m.ended ? [m.ended] : [])].find((a) => a.id === id) ?? null }) }))
  return (
    <Page title="SOS" back={back}>
      <Await query={responds ? past : mine}>
        {({ found: a }) => {
          if (!a) return <Empty icon={ClockCounterClockwise} title={t('This alert is over', 'यह अलर्ट खत्म हो चुका है')} action={<ButtonLink to={back} tone="slab">{t('Go back', 'वापस जाएं')}</ButtonLink>}>{t('Nobody needs you now.', 'अब किसी को आपकी ज़रूरत नहीं।')}</Empty>
          const face = sosFace[a.kind]
          const Face = face.icon ?? Siren
          return (
            <article className="card max-w-xl p-5">
              <div className="flex items-center gap-4">
                <span className="grid size-14 shrink-0 place-items-center rounded-[34%] bg-stop-soft text-stop-text"><Face size={32} weight="fill" aria-hidden /></span>
                <div className="min-w-0">
                  <h2 className="t-title">{a.drill && `${t('Drill', 'अभ्यास')}: `}{t(face.en, face.hi)}</h2>
                  <p className="mt-1 text-ink-2">{day(a.createdAt)}, {time(a.createdAt)}</p>
                </div>
              </div>
              <Facts
                className="mt-5"
                items={[
                  [t('Where', 'कहां'), a.unitId ? <Plate key="w" label={a.unit} size="s" /> : a.unit],
                  [t('Who', 'कौन'), a.name],
                  ...(a.note ? [[t('They wrote', 'उन्होंने लिखा'), a.note] as [string, string]] : []),
                  [t('Answered', 'जवाब'), a.ackBy && a.respondSeconds !== null ? t(`${a.ackBy}, after ${clock(a.respondSeconds * 1000)}`, `${a.ackBy}, ${clock(a.respondSeconds * 1000)} में`) : t('Nobody yet', 'अभी किसी ने नहीं')],
                  [t('How it ended', 'क्या हुआ'), a.outcome || t('Still open', 'अभी जारी है')],
                ]}
              />
            </article>
          )
        }}
      </Await>
    </Page>
  )
}
