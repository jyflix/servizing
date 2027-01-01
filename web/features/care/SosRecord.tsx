import { ClockCounterClockwise } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router'
import { placeHi } from '@shared/placeWords'
import { useMe } from '@/app/me'
import { isNotFound, useApi } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { ButtonLink } from '@/ui/Button'
import { Await, Empty } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { Facts } from '@/ui/Surface'
import { clock, sosFace } from './words'

/**
 * Where a message about an alert leads. While the alert is open the alarm itself lies over this page; once it is over, this says
 * how it went. It may have been in another society, or about the flat of somebody's parents.
 */
export function SosRecord({ back }: { back: string }) {
  const { id = '' } = useParams()
  const api = useApi()
  const me = useMe()
  const { t, day, time } = useWords()
  const alert = useQuery(api.care.alert.queryOptions({ alertId: id }))
  return (
    <Page title="SOS" back={back}>
      {isNotFound(alert.error) ? (
        <Empty icon={ClockCounterClockwise} title={t('This alert is not here', 'यह अलर्ट यहां नहीं है')} action={<ButtonLink to={back} tone="slab">{t('Go back', 'वापस जाएं')}</ButtonLink>}>{t('It may have been sent to you in another role, or the link is not complete.', 'हो सकता है यह आपको किसी दूसरी भूमिका में मिला हो, या लिंक अधूरा है।')}</Empty>
      ) : (
        <Await query={alert}>
          {(a) => {
            const face = sosFace[a.kind]
            const closed = a.endedBy && a.endedBy !== a.ackBy ? a.endedBy : null
            return (
              <article className="card max-w-xl p-5">
                <div className="flex items-center gap-4">
                  <span className="grid size-14 shrink-0 place-items-center rounded-[34%] bg-stop-soft text-stop-text"><face.icon size={32} weight="fill" aria-hidden /></span>
                  <div className="min-w-0">
                    <h2 className="t-title">{a.drill && `${t('Drill', 'अभ्यास')}: `}{t(face.en, face.hi)}</h2>
                    <p className="mt-1 text-ink-2">{day(a.createdAt)}, {time(a.createdAt)}</p>
                  </div>
                </div>
                <Facts
                  className="mt-5"
                  items={[
                    [t('Where', 'कहां'), a.unitId ? <Plate key="w" label={a.unit} size="s" /> : t(a.unit, placeHi(a.unit))],
                    ...(a.societyId !== me.society?.id && a.unit !== a.society ? [[t('Society', 'सोसाइटी'), a.society] as [string, string]] : []),
                    [t('Who', 'कौन'), a.name],
                    ...(a.note ? [[t('Note', 'नोट'), a.note] as [string, string]] : []),
                    [t('Answered', 'जवाब'), a.ackBy && a.respondSeconds !== null ? t(`${a.ackBy}, after ${clock(a.respondSeconds * 1000)}`, `${a.ackBy}, ${clock(a.respondSeconds * 1000)} में`) : t('Nobody yet', 'अभी किसी ने नहीं')],
                    [t('How it ended', 'क्या हुआ'), a.outcome || t('Still open', 'अभी जारी है')],
                    ...(closed ? [[t('Closed by', 'किसने बंद किया'), closed] as [string, string]] : []),
                  ]}
                />
              </article>
            )
          }}
        </Await>
      )}
    </Page>
  )
}
