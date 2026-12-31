import { Clock, Trash } from '@phosphor-icons/react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { fmtDate, fmtMonth } from '@shared/time'
import { useMe } from '@/app/me'
import { useAct, useApi } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { Avatar } from '@/ui/Avatar'
import { Button } from '@/ui/Button'
import { MonthGrid, MonthNav } from '@/ui/Calendar'
import { CallButton } from '@/ui/Call'
import { Skeleton } from '@/ui/Feedback'
import { Textarea } from '@/ui/Form'
import { Status } from '@/ui/Lamp'
import { Confirm, Sheet } from '@/ui/Sheet'
import { Retime } from './AddHelper'
import { countDays, DayDot, firstMonth, PoliceCheck, Stars, thisMonth, useWhere, usualWords } from './helperBits'
import type { MyHelper } from './MyHelpers'
import { dated, first, helperWords } from './words'

/** One helper up close: every day with its times, what I think of them, and taking them off my list. */
export function MyHelperSheet({ helper, onClose }: { helper: MyHelper | null; onClose: () => void }) {
  const { t } = useWords()
  // Held while the sheet slides away, so its words do not vanish first.
  const [kept, setKept] = useState(helper)
  if (helper && helper !== kept) setKept(helper)
  return (
    <Sheet open={Boolean(helper)} onClose={onClose} title={kept?.name ?? ''} sub={kept ? t(helperWords[kept.kind].en, helperWords[kept.kind].hi) : undefined} kind="side" width={460}>
      {kept && <Body key={kept.linkId} helper={kept} onClose={onClose} />}
    </Sheet>
  )
}

function Body({ helper: h, onClose }: { helper: MyHelper; onClose: () => void }) {
  const api = useApi()
  const { t } = useWords()
  const where = useWhere()
  const now = where(h)
  const grown = useMe().can('gate.approve')
  const [ask, setAsk] = useState(false)
  const [retime, setRetime] = useState(false)
  const remove = useAct(api.helpers.unlink.mutationOptions(), { touch: ['helpers'], done: t(`${first(h.name)} is off your list`, `${first(h.name)} को सूची से हटा दिया`), onDone: () => { setAsk(false); onClose() } })
  return (
    <div className="space-y-7 pb-4">
      <div className="flex items-center gap-4">
        <Avatar name={h.name} photoId={h.photoId} size={84} />
        <div className="min-w-0 flex-1 space-y-2">
          {h.status === 'blocked' ? <Status tone="stop">{t('Not allowed in', 'आने की मनाही')}</Status> : <Status tone={now.tone} live={now.live}>{now.text}</Status>}
          <PoliceCheck on={h.verifiedOn} className="t-label" />
        </div>
        <CallButton phone={h.phone} name={h.name} />
      </div>
      <Days helperId={h.helperId} name={h.name} />
      <button type="button" disabled={!grown} onClick={() => setRetime(true)} className="flex min-h-14 w-full items-center gap-3 rounded-control bg-card px-4 text-left shadow-[inset_0_0_0_1.5px_var(--slab-2)] active:bg-slab disabled:cursor-default disabled:active:bg-card">
        <Clock size={22} weight="duotone" className="text-ink-2" aria-hidden />
        <span className="flex-1 font-[600]">{usualWords(h.usualAt, t)}</span>
        {grown && <span className="t-label text-enamel-text">{t('Change', 'बदलें')}</span>}
      </button>
      {grown && <Rate helper={h} />}
      {grown && <Button tone="ghost" full icon={Trash} className="text-stop-text" onClick={() => setAsk(true)}>{t('Take off my list', 'मेरी सूची से हटाएं')}</Button>}
      <Confirm
        open={ask}
        onClose={() => setAsk(false)}
        title={t(`Take ${first(h.name)} off your list?`, `${first(h.name)} को सूची से हटाएं?`)}
        body={t(`They keep their card and can still come for other flats. You stop getting a note when they come in, and your rating for them is removed.`, 'उनका कार्ड चलता रहेगा और वे दूसरे फ्लैट में आ सकेंगे। आपको उनके आने की सूचना नहीं मिलेगी, और आपकी रेटिंग हट जाएगी।')}
        yes={t('Take off', 'हटाएं')}
        busy={remove.busy}
        onYes={() => void remove.run({ linkId: h.linkId })}
      />
      <Retime open={retime} onClose={() => setRetime(false)} helper={h} />
    </div>
  )
}

/** A whole month, a tap for the times of one day. The same count the card shows, with the days nobody came spelled out. */
export function Days({ helperId, name }: { helperId: string; name: string }) {
  const api = useApi()
  const { t, time } = useWords()
  const [month, setMonth] = useState(thisMonth())
  const [day, setDay] = useState<string | null>(null)
  const q = useQuery(api.helpers.attendance.queryOptions({ helperId, month }, { placeholderData: keepPreviousData }))
  const days = q.data?.days ?? []
  const { came, without, from } = countDays(month, days)
  const picked = days.find((d) => d.day === day)
  return (
    <section>
      <MonthNav month={month} onChange={(m) => { setMonth(m); setDay(null) }} min={firstMonth()} max={thisMonth()} className="-mx-2" />
      {q.isPending ? (
        <Skeleton className="mt-3 h-64" />
      ) : (
        <>
          <MonthGrid month={month} className="mt-3" cell={(d) => {
            const found = days.find((x) => x.day === d)
            return found ? <button type="button" className="block w-full transition-transform duration-75 active:scale-90" onClick={() => setDay(d === day ? null : d)} aria-pressed={d === day}><DayDot day={d} came={found} big on={d === day} /></button> : <DayDot day={d} big />
          }} />
          <p className="mt-4 min-h-11 text-center" aria-live="polite">
            {picked ? (
              <span className="font-[600]">
                {`${dated(fmtDate(picked.day, { weekday: true }), t)}. `}
                <span className="text-ink-2">{picked.times.map((x) => (x.outAt ? t(`${time(x.inAt)} to ${time(x.outAt)}`, `${time(x.inAt)} से ${time(x.outAt)}`) : t(`In at ${time(x.inAt)}, nobody noted the way out`, `${time(x.inAt)} पर आए, जाने का समय दर्ज नहीं`))).join(', ')}</span>
              </span>
            ) : (
              <span>
                <span className="font-[680]">{t(`${first(name)} came on ${came} ${came === 1 ? 'day' : 'days'}`, `${first(name)} ${came} दिन आए`)}</span>
                <span className="block t-label text-ink-3">{!came ? t(`No entry at the gate in ${fmtMonth(month)}`, `${dated(fmtMonth(month), t)} में गेट पर एंट्री नहीं`) : from ? t(`First on ${fmtDate(from)}${without ? `, and no entry on ${without} ${without === 1 ? 'day' : 'days'} since` : ', and every day since'}`, `पहली बार ${dated(fmtDate(from), t)}${without ? `, उसके बाद ${without} दिन एंट्री नहीं` : ', उसके बाद हर दिन'}`) : without ? t(`No entry at the gate on ${without} ${without === 1 ? 'day' : 'days'}`, `${without} दिन गेट पर एंट्री नहीं`) : t('Not a day missed', 'एक भी दिन नहीं छूटा')}</span>
              </span>
            )}
          </p>
        </>
      )}
    </section>
  )
}

function Rate({ helper: h }: { helper: MyHelper }) {
  const api = useApi()
  const { t } = useWords()
  const [stars, setStars] = useState(h.rating.mine ?? 0)
  const [review, setReview] = useState(h.rating.review)
  const changed = stars > 0 && (stars !== h.rating.mine || review.trim() !== h.rating.review)
  const save = useAct(api.helpers.rate.mutationOptions(), { touch: ['helpers'], done: t('Thank you. Other flats see the average, not your name.', 'धन्यवाद। दूसरे फ्लैट को औसत दिखेगा, आपका नाम नहीं।'), feel: 'yes' })
  return (
    <section>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="t-heading">{t('Your rating', 'आपकी रेटिंग')}</h3>
        <span className="t-small text-ink-3">{h.rating.average !== null ? t(`${h.rating.average} from ${h.rating.count} flats`, `${h.rating.count} फ्लैट से ${h.rating.average}`) : h.rating.count ? t(`${h.rating.count} rated. The average shows from five.`, `${h.rating.count} ने रेटिंग दी। पांच पर औसत दिखेगा।`) : t('Nobody has rated yet', 'अभी किसी ने रेटिंग नहीं दी')}</span>
      </div>
      <div className="-mx-1.5 mt-2"><Stars value={stars} onChange={setStars} size={32} label={t(`Rate ${h.name}`, `${h.name} को रेटिंग दें`)} /></div>
      {stars > 0 && (
        <div className="mt-3 space-y-3">
          <Textarea value={review} onChange={(e) => setReview(e.target.value)} rows={2} maxLength={300} placeholder={t('A note for your family, if you like', 'चाहें तो अपने परिवार के लिए नोट')} aria-label={t('A note only your flat sees', 'नोट जो सिर्फ़ आपका फ्लैट देखेगा')} />
          {changed && <Button full busy={save.busy} onClick={() => void save.run({ linkId: h.linkId, stars, review: review.trim() })}>{t('Save my rating', 'रेटिंग सेव करें')}</Button>}
        </div>
      )}
    </section>
  )
}
