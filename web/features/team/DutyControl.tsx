import { Clock, Gps, GpsSlash, MapPinLine, PhoneCall, SignOut, SunHorizon, type Icon } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState, type ReactNode } from 'react'
import { fmtMetres, metresBetween } from '@shared/duty'
import { useSociety } from '@/app/me'
import { isInstalled } from '@/app/push'
import { useAct, useApi, type Out } from '@/lib/api'
import { haptic } from '@/lib/haptics'
import { sound } from '@/lib/sound'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Confirm } from '@/ui/Sheet'
import { Tile } from '@/ui/Surface'
import { useDays } from './words'

type MyDay = Out['team']['myDay']
/** Why the phone could not say "I am here". */
type Trouble = { why: 'refused' | 'unsure' } | { why: 'far'; metres: number }

const locate = () =>
  new Promise<GeolocationPosition>((ok, no) => {
    if (navigator.geolocation) navigator.geolocation.getCurrentPosition(ok, no, { enableHighAccuracy: true, timeout: 12_000, maximumAge: 20_000 })
    else no({ code: 2 })
  })

/** Whether the phone is still going to ask. Afterwards there is nothing to explain. */
function useWillAsk(on: boolean): boolean {
  const [ask, setAsk] = useState(false)
  useEffect(() => {
    if (!on || !navigator.permissions) return
    let live = true
    navigator.permissions.query({ name: 'geolocation' }).then((p) => live && setAsk(p.state === 'prompt'), () => {})
    return () => void (live = false)
  }, [on])
  return ask
}

/**
 * One control that says what will happen. Starting is a single tap. Ending is too once the shift is over, but asks first
 * while it is still running, because it cannot be taken back.
 */
export function DutyControl({ day: d, now }: { day: MyDay; now: number }) {
  const api = useApi()
  const society = useSociety()
  const { t, time, length } = useDays()
  const [finding, setFinding] = useState(false)
  const [trouble, setTrouble] = useState<Trouble | null>(null)
  const [early, setEarly] = useState(false)
  const begin = useAct(api.team.punchIn.mutationOptions(), { touch: ['team'], feel: 'yes' })
  const end = useAct(api.team.punchOut.mutationOptions(), { touch: ['team'], feel: 'yes', onDone: () => setEarly(false) })
  const willAsk = useWillAsk(d.checksPlace && d.canPunchIn)
  const { today, hours } = d
  const opens = d.punchOpensAt?.getTime() ?? 0
  const waiting = !today.inAt && !d.canPunchIn && !today.status && now < opens
  const canStart = d.canPunchIn || (!today.inAt && !today.status && opens > 0 && now >= opens)
  const quiet = today.state === 'week_off' || today.state === 'leave'

  const start = async (without = false) => {
    if (finding || begin.busy) return
    setTrouble(null)
    sound.unlock()
    let here: { lat: number; lng: number } | undefined
    if (d.checksPlace && !without) {
      setFinding(true)
      try {
        const { coords } = await locate()
        here = { lat: coords.latitude, lng: coords.longitude }
        const { lat, lng, radiusMetres } = society.site
        const metres = lat || lng ? metresBetween({ lat, lng }, here) : 0
        if (metres > radiusMetres) {
          haptic('warn')
          // Indoors a phone may only know the neighbourhood. That is no reason to say somebody is not here.
          return setTrouble(metres - coords.accuracy <= radiusMetres ? { why: 'unsure' } : { why: 'far', metres })
        }
      } catch (e) {
        haptic('warn')
        return setTrouble({ why: (e as { code?: number }).code === 1 ? 'refused' : 'unsure' })
      } finally {
        setFinding(false)
      }
    }
    if (await begin.run(here ?? {})) sound.yes()
  }

  const body: [string, ReactNode] = waiting
    ? ['wait', <Note key="wait" icon={Clock} title={t(`You can start from ${time(opens)}`, `${time(opens)} से शुरू कर सकते हैं`)} />]
    : canStart && trouble
      ? ['trouble', <PlaceTrouble key="trouble" trouble={trouble} busy={finding || begin.busy} onAgain={() => void start()} onWithout={() => void start(true)} />]
      : canStart
        ? [
            'start',
            <div key="start">
              <Button size="xl" full tone={quiet ? 'line' : 'enamel'} icon={SunHorizon} busy={finding || begin.busy} onClick={() => void start()}>
                {finding ? t('Checking where you are', 'देख रहे हैं आप कहां हैं') : quiet ? t('Start duty anyway', 'फिर भी ड्यूटी शुरू करें') : t('Start duty', 'ड्यूटी शुरू करें')}
              </Button>
              {willAsk && !quiet && <p className="mt-2.5 flex items-start gap-2 px-1 t-label text-ink-2"><MapPinLine size={18} weight="duotone" className="mt-px shrink-0" aria-hidden />{t('Your phone will ask to share its location. It is looked at once, when you start.', 'फ़ोन लोकेशन के लिए पूछेगा। यह सिर्फ़ शुरू करते समय एक बार देखी जाती है।')}</p>}
            </div>,
          ]
        : d.canPunchOut && today.inAt
          ? [
              'end',
              hours && now < hours.to.getTime() ? (
                <Button key="end" size="xl" full tone="line" icon={SignOut} onClick={() => setEarly(true)}>{t('End duty early', 'ड्यूटी पहले खत्म करें')}</Button>
              ) : (
                <Button key="end" size="xl" full icon={SignOut} busy={end.busy} onClick={() => void end.run()}>{t('End duty', 'ड्यूटी खत्म करें')}</Button>
              ),
            ]
          : ['none', null]

  return (
    <>
      <AnimatePresence mode="wait" initial={false}>
        {body[1] && (
          <motion.div key={body[0]} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.09 } }} transition={spring.calm}>
            {body[1]}
          </motion.div>
        )}
      </AnimatePresence>
      <Confirm
        open={early}
        onClose={() => setEarly(false)}
        tone="enamel"
        title={t('End duty now?', 'ड्यूटी अभी खत्म करें?')}
        body={hours && t(`Your shift runs until ${time(hours.to)}, ${length(Math.max(60_000, hours.to.getTime() - now))} from now. It cannot be started again today.`, `आपकी शिफ्ट ${time(hours.to)} तक है, अभी ${length(Math.max(60_000, hours.to.getTime() - now))} बाकी हैं। आज दोबारा शुरू नहीं होगी।`)}
        yes={t('End duty', 'खत्म करें')}
        busy={end.busy}
        onYes={() => void end.run()}
      />
    </>
  )
}

function Note({ icon, title, children }: { icon: Icon; title: string; children?: ReactNode }) {
  return (
    <div className="card flex min-h-[4.5rem] items-center gap-3.5 px-4 py-3">
      <Tile icon={icon} size={44} />
      <div className="min-w-0"><p className="t-heading">{title}</p>{children && <p className="mt-0.5 t-label text-ink-2">{children}</p>}</div>
    </div>
  )
}

/** The way back in, for people on this kind of phone. */
function useSettingsWay(): string {
  const { t } = useDays()
  if (/iPad|iPhone|iPod/.test(navigator.userAgent)) return t('Open Settings, Privacy, Location Services, and allow it for this app. Then try again.', 'सेटिंग्स, प्राइवेसी, लोकेशन सर्विसेज़ खोलें और इस ऐप को अनुमति दें। फिर कोशिश करें।')
  if (isInstalled()) return t("Hold down the app's icon, open App info, then Permissions, and allow Location. Then try again.", 'ऐप के आइकन को दबाकर रखें, App info, फिर Permissions में Location चालू करें। फिर कोशिश करें।')
  return t('Tap the sign beside the address at the top, open Permissions and allow Location. Then try again.', 'ऊपर पते के पास के निशान को दबाएं, Permissions में Location चालू करें। फिर कोशिश करें।')
}

/** What went wrong with the location, what to do about it, and a way to start all the same where that is fair. */
function PlaceTrouble({ trouble, busy, onAgain, onWithout }: { trouble: Trouble; busy: boolean; onAgain: () => void; onWithout: () => void }) {
  const society = useSociety()
  const { t } = useDays()
  const way = useSettingsWay()
  const far = trouble.why === 'far'
  const place = society.name
  const metres = far ? fmtMetres(trouble.metres) : ''
  const within = fmtMetres(society.site.radiusMetres)
  const face = {
    refused: { icon: GpsSlash, title: t('The phone did not share its location', 'फ़ोन ने लोकेशन नहीं बताई'), body: way },
    unsure: { icon: Gps, title: t('The phone is not sure where it is', 'फ़ोन को पक्का नहीं पता कि वह कहां है'), body: t('Step outside or near a window and try again.', 'बाहर या खिड़की के पास जाकर फिर कोशिश करें।') },
    far: { icon: MapPinLine, title: t(`You are ${metres} away`, `आप ${metres} दूर हैं`), body: t(`Duty can start within ${within} of ${place}. Try again when you get here.`, `ड्यूटी ${place} के ${within} के अंदर शुरू होती है। पहुंचकर फिर कोशिश करें।`) },
  }[trouble.why]
  const phone = society.helpdesk.phone
  return (
    <div className="card p-4" role="alert">
      <div className="flex items-start gap-3.5">
        <Tile icon={face.icon} tone="bay" size={44} />
        <div className="min-w-0">
          <p className="t-heading">{face.title}</p>
          <p className="mt-1 text-ink-2">{face.body}</p>
        </div>
      </div>
      <Button size="l" full className="mt-4" busy={busy} onClick={onAgain}>{t('Try again', 'फिर कोशिश करें')}</Button>
      {far ? (
        phone && (
          <a href={`tel:${phone}`} className="mt-2.5 flex min-h-12 items-center justify-center gap-2 rounded-control bg-slab px-4 text-center font-[640] leading-tight active:scale-[0.985]">
            <PhoneCall size={20} weight="bold" aria-hidden />{t('Already here? Call the office', 'यहीं हैं? ऑफिस को फ़ोन करें')}
          </a>
        )
      ) : (
        <>
          <Button tone="slab" full className="mt-2.5" disabled={busy} onClick={onWithout}>{t('Start without it', 'बिना लोकेशन शुरू करें')}</Button>
          <p className="mt-2.5 text-center t-small text-ink-3">{t('Your supervisor will see that the location was not shared.', 'सुपरवाइज़र को दिखेगा कि लोकेशन नहीं मिली।')}</p>
        </>
      )}
    </div>
  )
}
