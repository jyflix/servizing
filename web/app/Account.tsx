import { BellRinging, CaretRight, Check, DeviceMobile, LockKey, MoonStars, SignOut, SpeakerHigh, Sun, SunHorizon, TextAa, Translate } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { brand } from '@shared/brand'
import { TREES } from '@shared/catalog'
import { deviceWords } from '@shared/devices'
import { fmtPhone } from '@shared/format'
import { roleInfo } from '@shared/roles'
import { MUTABLE_TOPICS, type MutableTopic } from '@shared/settings'
import { useAct, useApi } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { useGo } from '@/lib/nav'
import { session } from '@/lib/session'
import { sound } from '@/lib/sound'
import { toast } from '@/lib/toast'
import { Avatar } from '@/ui/Avatar'
import { Button } from '@/ui/Button'
import { Switch } from '@/ui/Form'
import { CodeInput } from '@/ui/Keypad'
import { Segmented } from '@/ui/Segmented'
import { Confirm, Sheet } from '@/ui/Sheet'
import { Row, Rows, Tile } from '@/ui/Surface'
import { useMe, useOneRoleOnly } from './me'
import { ownEndpoint, usePush } from './push'
import { LeaveAnyway, useSignOut } from './SignOut'
import { useTheme, type Theme } from './theme'

const topicWords: Record<MutableTopic, [string, string]> = {
  tickets: ['Complaint updates', 'शिकायत की जानकारी'],
  bills: ['Bills and receipts', 'बिल और रसीद'],
  notices: ['Notices and polls', 'सूचनाएं और पोल'],
  helpers: ['House help arriving', 'घरेलू सहायक का आना'],
  parcels: ['Parcels at the gate', 'गेट पर पार्सल'],
}

/** Who you are, which hat is on, and how the app should look and sound. */
export function AccountSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, lang } = useWords()
  return (
    <Sheet open={open} onClose={onClose} title={t('Your account', 'आपका अकाउंट')} kind="side" width={440}>
      <Account onClose={onClose} key={lang} />
    </Sheet>
  )
}

function Account({ onClose }: { onClose: () => void }) {
  const me = useMe()
  const api = useApi()
  const go = useGo()
  const { t, lang } = useWords()
  const [theme, setTheme] = useTheme(me.active.role === 'guard')
  const [pin, setPin] = useState(false)
  const [quiet, setQuiet] = useState(sound.muted)
  const update = useAct(api.me.update.mutationOptions(), { touch: ['me'] })
  const status = useQuery(api.auth.status.queryOptions(undefined, { staleTime: Infinity }))
  const push = usePush(status.data?.pushKey)
  const test = useAct(api.me.testAlert.mutationOptions(), { done: (r) => (r.reached ? t('Sent. It should ring in a few seconds.', 'भेज दिया। कुछ सेकंड में बजेगा।') : t('It did not get through. Turn alerts off and on again.', 'नहीं पहुंचा। अलर्ट बंद करके फिर चालू करें।')) })
  const switchTo = useAct(api.me.switchTo.mutationOptions(), {
    touch: ['me'],
    // Whatever they have opened meanwhile belongs to the role before. Only from the SOS button nobody is taken away: there the role changes
    // without loading anew, as it does in another tab.
    always: (r) => { if (!window.location.pathname.endsWith('/sos')) window.location.assign(session.framed || session.transport.virtual ? '#' : roleInfo[r.role].home) },
  })
  const signOut = useSignOut()
  const shut = useOneRoleOnly()

  return (
    <div className="space-y-6 pb-4">
      <div className="flex items-center gap-4">
        <Avatar name={me.user.name || '?'} photoId={me.user.photoId} size={64} />
        <div className="min-w-0">
          <p className="t-title">{me.user.name}</p>
          <p className="t-label text-ink-2 t-num">+91 {fmtPhone(me.user.phone)}</p>
        </div>
      </div>

      {me.hats.length > 1 && !session.framed && (
        <Block title={t('Switch role', 'भूमिका बदलें')}>
          <Rows>
            {me.hats.map((h) => {
              const on = h.id === me.active.id
              const info = roleInfo[h.role]
              return (
                <Row
                  key={h.id}
                  lead={<span className="size-9 rounded-full" style={{ background: h.tree ? TREES[h.tree as keyof typeof TREES].bloom : 'var(--enamel)' }} />}
                  title={h.society ?? h.org}
                  sub={t(info.label, info.labelHi)}
                  end={on ? <Check size={22} weight="bold" className="text-go-text" aria-label="Now" /> : <CaretRight size={16} weight="bold" className="text-ink-3" />}
                  onClick={on ? undefined : () => void switchTo.run({ membershipId: h.id })}
                />
              )
            })}
          </Rows>
        </Block>
      )}

      <Block title={t('Gate and emergency alerts', 'गेट और इमरजेंसी अलर्ट')}>
        <div className="card p-4">
          <div className="flex items-start gap-3">
            <Tile icon={BellRinging} tone={push.state === 'on' ? 'go' : 'bay'} />
            <p className="min-w-0 flex-1 pt-1 text-ink-2">
              {
                {
                  on: t('This phone will ring when someone is at your gate.', 'गेट पर कोई आएगा तो यह फ़ोन बजेगा।'),
                  off: t('Alerts are off on this phone. You will only see the gate while the app is open.', 'इस फ़ोन पर अलर्ट बंद हैं।'),
                  blocked: t('This browser is blocking alerts. Open its site settings, allow notifications, then come back.', 'ब्राउज़र ने अलर्ट रोके हैं। सेटिंग में अनुमति दें।'),
                  'needs-install': t('On an iPhone, add this app to your Home Screen first: tap Share, then Add to Home Screen, and open it from there.', 'iPhone पर पहले ऐप को होम स्क्रीन पर जोड़ें।'),
                  unsupported: t('Phone alerts are not available here. While the app is open it rings by itself.', 'यहां फ़ोन अलर्ट उपलब्ध नहीं हैं।'),
                  checking: ' ',
                }[push.state]
              }
            </p>
          </div>
          {(push.state === 'on' || push.state === 'off') && (
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              {push.state === 'on' ? (
                <>
                  <Button tone="slab" size="s" onClick={() => void push.turnOff()}>
                    {t('Turn off', 'बंद करें')}
                  </Button>
                  <Button size="s" busy={test.busy} onClick={() => void test.run()}>
                    {t('Test it', 'जांचें')}
                  </Button>
                </>
              ) : (
                <Button className="col-span-2" busy={push.busy} onClick={() => void push.turnOn()}>
                  {t('Turn on alerts', 'अलर्ट चालू करें')}
                </Button>
              )}
            </div>
          )}
        </div>
      </Block>

      <Block title={t('Also tell me about', 'इनकी भी सूचना दें')}>
        <div className="card ruled px-4">
          {/* Bills, house help and parcels concern the people who live here. */}
          {MUTABLE_TOPICS.filter((topic) => me.active.role === 'resident' || topic === 'tickets' || topic === 'notices').map((topic) => (
            <Switch key={topic} label={t(...topicWords[topic])} checked={!me.user.muted.includes(topic)} onChange={(on) => void update.run({ muted: on ? me.user.muted.filter((m) => m !== topic) : [...me.user.muted, topic] })} />
          ))}
        </div>
        <p className="mt-2 px-1 t-small text-ink-3">{t('The gate and SOS always come through.', 'गेट और SOS हमेशा बजेंगे।')}</p>
      </Block>

      <Block title={t('How it looks and sounds', 'दिखावट और आवाज़')}>
        <div className="space-y-3">
          <Setting icon={Translate} label={t('Language', 'भाषा')}>
            <Segmented label={t('Language', 'भाषा')} value={lang} onChange={(v) => void update.run({ lang: v })} options={[{ value: 'en', label: 'English' }, { value: 'hi', label: 'हिन्दी' }]} />
          </Setting>
          {lang === 'hi' && roleInfo[me.active.role].group === 'office' && <p className="px-1 t-small text-ink-3">{t('Most office pages are in English.', 'ऑफिस के ज़्यादातर पेज अंग्रेज़ी में हैं।')}</p>}
          <Setting icon={theme === 'dark' ? MoonStars : theme === 'light' ? Sun : SunHorizon} label={t('Light or dark', 'रोशनी')}>
            <Segmented<Theme> label={t('Light or dark', 'रोशनी')} value={theme} onChange={setTheme} options={[{ value: 'auto', label: t('Auto', 'ऑटो') }, { value: 'light', label: t('Light', 'दिन') }, { value: 'dark', label: t('Dark', 'रात') }]} />
          </Setting>
          <div className="card ruled px-4">
            <SwitchRow icon={TextAa} label={t('Larger text', 'बड़े अक्षर')} checked={me.user.largeText} onChange={(v) => void update.run({ largeText: v })} />
            <SwitchRow icon={SpeakerHigh} label={t('Sounds in the app', 'ऐप की आवाज़')} checked={!quiet} onChange={(v) => { sound.setMuted(!v); setQuiet(!v); if (v) sound.bell() }} />
          </div>
          {quiet && <p className="px-1 t-small text-ink-3">{t('An SOS and the gate are always heard. To quieten those as well, turn the phone down.', 'SOS और गेट की आवाज़ हमेशा आएगी। उन्हें भी बंद करना हो तो फ़ोन की आवाज़ कम करें।')}</p>}
        </div>
      </Block>

      <Block title={t('Security', 'सुरक्षा')}>
        <Rows>
          <Row lead={<Tile icon={LockKey} />} title={me.user.hasPin ? t('Change your PIN', 'PIN बदलें') : t('Set a 4-digit PIN', '4 अंकों का PIN बनाएं')} sub={status.data?.canSendCodes === false ? t('The only way back in once you sign out', 'साइन आउट के बाद वापस आने का यही रास्ता है') : t('Sign in without waiting for a code', 'बिना कोड के लॉगिन करें')} onClick={() => (shut ? void toast(shut, { ms: 12_000 }) : setPin(true))} chevron />
          {me.active.role === 'resident' && !me.waiting && <Row lead={<Tile icon={DeviceMobile} />} title={t('My home and family', 'मेरा घर और परिवार')} onClick={() => { onClose(); go('/resident/home') }} chevron />}
        </Rows>
      </Block>

      {!session.framed && <Elsewhere />}

      {!session.framed && (
        <Button tone="slab" icon={SignOut} full busy={signOut.busy} onClick={signOut.run}>
          {t('Sign out', 'साइन आउट')}
        </Button>
      )}
      <LeaveAnyway {...signOut.sure} />
      <p className="text-center t-small text-ink-3">{brand.name}</p>
      <PinSheet open={pin} onClose={() => setPin(false)} />
    </div>
  )
}

/** The other phones and computers this person is signed in on, and the way to put them out when one is lost. */
function Elsewhere() {
  const api = useApi()
  const { t, day, time } = useWords()
  const [ask, setAsk] = useState(false)
  const others = useQuery(api.me.otherDevices.queryOptions(undefined, { staleTime: 0 })).data ?? []
  const out = useAct(api.me.signOutOthers.mutationOptions(), { touch: ['me'], feel: 'yes', done: t('The others are signed out', 'बाकी सब साइन आउट हो गए'), onDone: () => setAsk(false) })
  if (!others.length) return null
  const list = (
    <ul className="space-y-2.5">
      {others.map((o, i) => (
        <li key={i} className="flex items-baseline justify-between gap-4">
          <span className="font-[620]">{t(...deviceWords[o.device])}</span>
          <span className="text-ink-2 t-label">{t(`last used ${day(o.lastSeenAt).replace(/^(Today|Yesterday)/, (w) => w.toLowerCase())}, ${time(o.lastSeenAt)}`, `पिछली बार ${day(o.lastSeenAt)}, ${time(o.lastSeenAt)}`)}</span>
        </li>
      ))}
    </ul>
  )
  return (
    <Block title={t('Signed in elsewhere', 'और कहां साइन इन है')}>
      <div className="card space-y-4 p-4">
        {list}
        <Button tone="slab" size="s" full onClick={() => setAsk(true)}>{t('Sign the others out', 'बाकी सब साइन आउट करें')}</Button>
      </div>
      <Confirm
        open={ask}
        onClose={() => setAsk(false)}
        title={t('Sign the others out?', 'बाकी सब साइन आउट करें?')}
        body={t('For a phone that is lost, sold or lent. They will need your PIN or a code to come back in, and they stop ringing for the gate. This one stays signed in.', 'फ़ोन खो गया हो, बेच दिया हो या किसी को दिया हो, तब के लिए। दोबारा आने के लिए आपका PIN या कोड चाहिए होगा, और उन पर गेट की घंटी नहीं बजेगी। यह वाला साइन इन रहेगा।')}
        yes={t('Sign them out', 'साइन आउट करें')}
        busy={out.busy}
        onYes={() => void ownEndpoint().then((endpoint) => out.run({ endpoint }))}
      />
    </Block>
  )
}

const Block = ({ title, children }: { title: string; children: ReactNode }) => (
  <section>
    <h3 className="mb-2 px-1 t-label text-ink-2">{title}</h3>
    {children}
  </section>
)
const Setting = ({ icon: I, label, children }: { icon: typeof Sun; label: string; children: ReactNode }) => (
  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
    <span className="flex w-32 shrink-0 items-center gap-2 t-label">
      <I size={20} weight="duotone" aria-hidden />
      {label}
    </span>
    <div className="min-w-[12rem] flex-1">{children}</div>
  </div>
)
const SwitchRow = ({ icon: I, ...rest }: { icon: typeof Sun; label: string; checked: boolean; onChange: (v: boolean) => void }) => (
  <div className="flex items-center gap-3">
    <I size={20} weight="duotone" aria-hidden className="shrink-0 text-ink-2" />
    <div className="flex-1">
      <Switch {...rest} />
    </div>
  </div>
)

export function PinSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const api = useApi()
  const { t } = useWords()
  const [first, setFirst] = useState('')
  const [second, setSecond] = useState('')
  const [step, setStep] = useState<1 | 2>(1)
  const [error, setError] = useState<string | null>(null)
  const [shake, setShake] = useState(0)
  const start = () => {
    setFirst('')
    setSecond('')
    setStep(1)
  }
  const save = useAct(api.auth.setPin.mutationOptions(), { done: t('Your PIN is set', 'PIN सेट हो गया'), touch: ['me'], open, onDone: () => { start(); setError(null); onClose() } })
  return (
    <Sheet open={open} onClose={() => { start(); setError(null); onClose() }} title={t('Your PIN', 'आपका PIN')} sub={t('Four digits only you know. It works with your mobile number.', 'चार अंक, जो सिर्फ आप जानते हों।')} width={420}>
      <div className="py-4">
        {step === 1 ? (
          <CodeInput key="a" label={t('Choose a PIN', 'PIN चुनें')} length={4} value={first} onChange={(v) => { setFirst(v); setError(null) }} autoFocus error={error} shake={shake} onFull={() => setTimeout(() => setStep(2), 180)} />
        ) : (
          <CodeInput key="b" label={t('Type it once more', 'एक बार फिर लिखें')} length={4} value={second} onChange={setSecond} autoFocus error={save.error} onFull={(v) => {
            if (v !== first) {
              start()
              setShake((n) => n + 1)
              setError(t('Those did not match. Start again.', 'दोनों अलग थे। फिर से लिखें।'))
            } else void save.run({ pin: v }).then((ok) => ok || start())
          }} />
        )}
      </div>
    </Sheet>
  )
}
