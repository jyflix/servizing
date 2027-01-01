import { Check, Keyboard, MagnifyingGlass, Plus, QrCode, SignIn, SignOut, UsersThree } from '@phosphor-icons/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { istMinutes, minutesOf } from '@shared/time'
import { useSociety } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { sayError, useAct, useApi, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useLeft, useNow, useStored, useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { sixDigits, type InView } from '@/lib/inView'
import { useParam } from '@/lib/nav'
import { sound } from '@/lib/sound'
import { toast } from '@/lib/toast'
import { spring } from '@/motion/tokens'
import { Avatar } from '@/ui/Avatar'
import { Button } from '@/ui/Button'
import { Await, Empty, SkeletonRows } from '@/ui/Feedback'
import { SearchInput } from '@/ui/Form'
import { AgainButton, CodeDesk, CodeWindows, Keypad } from '@/ui/Keypad'
import { Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { Scan } from '@/ui/Scan'
import { Segmented } from '@/ui/Segmented'
import { Row, Rows, Section } from '@/ui/Surface'
import { AtCounter, StopScreen, type CounterPerson } from './CounterCard'
import { HelperFormSheet } from './HelperForm'
import { first, helperWords, usual } from './words'

type Today = Out['helpers']['today']
type Tab = 'due' | 'inside' | 'left'
interface Said {
  name: string
  photoId: string | null
  out: boolean
  at: Date
  flats: string[]
}

/**
 * Seven in the morning, fifteen people in line. Six digits, look at the face, one tap, next. The keypad comes back by
 * itself, and the next digit typed starts the next person without waiting for it.
 */
export function Counter() {
  const api = useApi()
  const queryClient = useQueryClient()
  const society = useSociety()
  const wide = useWide()
  const { t, time } = useWords()
  const [gate] = useStored('my-gate', society.gates[0] ?? 'Main gate')
  const [asked, setAsked] = useParam('check')
  const [mode, setMode] = useState<'keys' | 'scan'>('keys')
  const [code, setCode] = useState('')
  const [wrong, setWrong] = useState<string | null>(null)
  /** Digits nobody could look up, because the signal was gone. One tap tries them again. */
  const [again, setAgain] = useState<string | null>(null)
  const [shake, setShake] = useState(0)
  const [busy, setBusy] = useState(false)
  const [person, setPerson] = useState<CounterPerson | null>(null)
  const [said, setSaid] = useState<Said | null>(null)
  const [adding, setAdding] = useState(false)
  const today = useQuery(api.helpers.today.queryOptions(undefined, { staleTime: 0, refetchInterval: 60_000 }))

  // On a slow line the answer about one person can come when the next one stands there, or when the guard is on another page.
  const turn = useRef(0)
  const since = useLeft()
  /** Whoever was let in may still be holding up the card when the scanner is back, and would be looked up again at once. */
  const seen = useRef<InView | null>(null)
  const clear = () => {
    turn.current++
    setBusy(false)
    setPerson(null)
    setSaid(null)
    setCode('')
    setWrong(null)
    setAgain(null)
    if (asked) setAsked(null)
  }
  /** The counter is at the top of the page. Whoever scrolled down for the last keys would not see who it is, or that they are in. */
  const lookUp = () => {
    if (!wide) window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const show = (p: CounterPerson) => {
    turn.current++
    setBusy(false)
    lookUp()
    setSaid(null)
    setWrong(null)
    setAgain(null)
    setPerson(p)
    if (p.status === 'blocked') {
      sound.no()
      haptic('no')
    }
    // On a phone the counter is above the list somebody was just picked from. On a wide screen it stays in view.
    if (!wide) window.scrollTo({ top: 0 })
  }
  const look = async (digits: string) => {
    const mine = ++turn.current
    const left = since()
    const gone = () => mine !== turn.current || left()
    setBusy(true)
    try {
      const { items } = await queryClient.fetchQuery(api.helpers.list.queryOptions({ search: digits }, { staleTime: 0 }))
      if (gone()) return
      const found = items.find((h) => h.code === digits)
      if (found) {
        if (found.status !== 'blocked') haptic('yes')
        show({ ...found, flats: found.flats.map((f) => f.unit) })
      } else {
        setAgain(null)
        setWrong(t('No helper has this code. Guests use Pass code on the gate page.', 'यह कोड किसी सहायक का नहीं है। मेहमान का कोड गेट पेज पर डालें।'))
        setShake((n) => n + 1)
        setCode('')
        haptic('warn')
      }
    } catch (e) {
      if (gone()) return
      toast(sayError(e), { tone: 'bad' })
      setAgain(digits)
      setCode('')
    } finally {
      if (mine === turn.current) setBusy(false)
    }
  }
  const scanned = (text: string) => {
    const digits = sixDigits(text)
    // The label of a parcel in the other hand says nothing while a card is being looked up.
    if (!digits && busy) return
    setSaid(null)
    setWrong(null)
    setAgain(null)
    setCode(digits ?? '')
    if (digits) return void look(digits)
    setWrong(t('This is not one of our cards. Scan the square beside the six digits, or type them.', 'यह हमारा कार्ड नहीं है। छह अंकों के पास वाला चौकोर निशान स्कैन करें, या अंक लिखें।'))
    setShake((n) => n + 1)
    haptic('warn')
  }

  // Coming from the gate's code box with somebody already chosen.
  const list = today.data
  useEffect(() => {
    if (!asked || !list || person?.id === asked) return
    const here = [...list.inside, ...list.left, ...list.expected].find((h) => h.id === asked)
    if (here) return show(fromToday(here))
    let off = false
    void queryClient.fetchQuery(api.helpers.list.queryOptions({}, { staleTime: 0 })).then(({ items }) => {
      if (off) return
      const found = items.find((h) => h.id === asked)
      if (found) show({ ...found, flats: found.flats.map((f) => f.unit) })
      else {
        toast(t('We could not find this helper. Type the code on the card.', 'यह सहायक नहीं मिला। कार्ड का कोड लिखें।'), { tone: 'bad' })
        setAsked(null)
      }
    }, () => off || setAsked(null))
    return () => void (off = true)
  }, [asked, list]) // eslint-disable-line react/exhaustive-deps

  // "She is in" stays long enough to read, unless the next person is quicker.
  useEffect(() => {
    if (!said) return
    const timer = setTimeout(() => setSaid(null), 1700)
    return () => clearTimeout(timer)
  }, [said])
  useEffect(() => {
    if (!person && !said) return
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.metaKey || e.ctrlKey) return
      if (/^\d$/.test(e.key)) {
        clear()
        setCode(e.key)
      } else if (e.key === 'Escape') clear()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  const taken = useRef(false)
  useEffect(() => {
    taken.current = Boolean(code || busy || person)
  })
  /** Somebody was sent out from the list. By the time that is answered the digits of the next one may be half typed, and stay in sight. */
  const sentOut = (s: Said) => (taken.current ? toast(t(`${first(s.name)} is out`, `${first(s.name)} बाहर गए`), { tone: 'good' }) : setSaid(s))

  const blocked = person?.status === 'blocked'
  return (
    <Page title={t('House help', 'सहायक')} className="min-[900px]:max-w-6xl" actions={<><Button size="s" tone="slab" icon={Plus} className="min-h-11" onClick={() => setAdding(true)}>{t('New', 'नया')}</Button><TopActions /></>}>
      <div className={cx(wide ? 'grid grid-cols-[minmax(0,26rem)_minmax(20rem,1fr)] items-start gap-6' : 'space-y-5')}>
        <div className={wide ? 'sticky top-[calc(5rem+var(--strip,0px))]' : undefined}>
          <AnimatePresence mode="wait" initial={false}>
            {person && !blocked ? (
              <motion.div key={person.id} initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, transition: { duration: 0.06 } }} transition={spring.quick}>
                <AtCounter person={person} gate={gate} onBack={() => { seen.current = null; clear() }} onChanged={setPerson} onDone={(s) => { clear(); setSaid(s); lookUp() }} />
              </motion.div>
            ) : (
              <motion.div key="pad" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.06 } }} transition={{ duration: 0.08 }}>
                <CodeDesk>
                  <div className="space-y-4">
                    <div className="relative">
                      <CodeWindows value={said || again ? '' : code} length={6} shake={shake} />
                      {again && <AgainButton code={again} busy={busy} onClick={() => void look(again)} className="absolute -inset-1 !w-[calc(100%+0.5rem)]" />}
                      <AnimatePresence>
                        {said && (
                          <motion.button type="button" key={said.name} onClick={() => setSaid(null)} initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, transition: { duration: 0.1 } }} transition={spring.lively} className={cx('absolute -inset-1 flex w-[calc(100%+0.5rem)] items-center gap-3 rounded-2xl px-4 text-left text-white', said.out ? 'bg-enamel' : 'bg-go')} role="status">
                            <Avatar name={said.name} photoId={said.photoId} size={44} />
                            {/* A long name may be cut short. In or out never is. */}
                            <span className="flex min-w-0 flex-1 gap-[0.3em] text-lg font-[720]"><span className="min-w-0 truncate">{first(said.name)}</span><span className="shrink-0">{said.out ? t('is out', 'बाहर गए') : t('is in', 'अंदर आए')}</span></span>
                            <span className="shrink-0 font-[640] t-num max-[359px]:hidden max-[430px]:[html[data-large='1']_&]:hidden">{time(said.at)}</span>
                            <Check size={26} weight="bold" aria-hidden />
                          </motion.button>
                        )}
                      </AnimatePresence>
                    </div>
                    <p className={cx('min-h-5 text-center t-label', wrong ? 'text-stop-text' : 'text-ink-2')} role={wrong ? 'alert' : undefined}>{wrong ?? (busy ? t('Looking', 'देख रहे हैं') : t('The code on their card', 'कार्ड पर लिखा कोड'))}</p>
                  </div>
                  {mode === 'scan' ? (
                    <div className="space-y-4">
                      <Scan seen={seen} active={!person} onRead={scanned} />
                      <Button tone="slab" size="l" full icon={Keyboard} onClick={() => setMode('keys')}>{t('Type the code', 'कोड लिखें')}</Button>
                    </div>
                  ) : (
                    <Keypad
                      size="l"
                      value={code}
                      length={6}
                      onChange={(v) => { setSaid(null); setWrong(null); setAgain(null); setCode(v) }}
                      onFull={(v) => void look(v)}
                      extra={<button type="button" aria-label={t('Scan the card', 'कार्ड स्कैन करें')} onClick={() => setMode('scan')} className="grid place-items-center rounded-2xl bg-enamel-soft text-enamel-text transition-transform duration-75 active:scale-95"><QrCode size={32} weight="bold" /></button>}
                    />
                  )}
                </CodeDesk>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <Await query={today} skeleton={<SkeletonRows rows={5} />}>{(d) => <Lists today={d} onPick={(h) => show(fromToday(h))} onOut={sentOut} />}</Await>
      </div>
      <StopScreen person={blocked ? person : null} onClose={clear} />
      <HelperFormSheet open={adding} onClose={() => setAdding(false)} helper={null} />
    </Page>
  )
}

type OnList = Today['inside'][number] | Today['left'][number] | Today['expected'][number]
const fromToday = (h: OnList): CounterPerson => ('state' in h ? { ...h, blockedReason: '' } : { ...h, state: 'not_come', inAt: null, outAt: null, blockedReason: '' })

/** For anyone who forgot the card, and for the way out. */
function Lists({ today, onPick, onOut }: { today: Today; onPick: (h: OnList) => void; onOut: (s: Said) => void }) {
  const api = useApi()
  const { t, time } = useWords()
  const minutes = istMinutes(useNow(60_000))
  const [tab, setTab] = useState<Tab>('due')
  const [search, setSearch] = useState('')
  const [going, setGoing] = useState<string | null>(null)
  const [more, setMore] = useState(false)
  const nameOf = (id?: string) => first(today.inside.find((h) => h.id === id)?.name ?? '')
  const out = useAct(api.helpers.checkOut.mutationOptions(), {
    touch: ['helpers'],
    feel: 'light',
    done: (_, { helperId }, here) => (here ? null : t(`${nameOf(helperId)} is out`, `${nameOf(helperId)} बाहर गए`)),
    about: ({ helperId }) => nameOf(helperId),
  })
  const s = search.trim().toLowerCase().replace(/-/g, '')
  const fits = (h: OnList) => !s || h.name.toLowerCase().includes(s) || h.flats.some((f) => f.toLowerCase().replace(/-/g, '').includes(s))
  // Whoever usually comes about now stands at the top, then the rest of the day, then those already late.
  const wait = (h: Today['expected'][number]) => {
    if (!h.usualAt) return 5000
    const d = minutesOf(h.usualAt) - minutes
    return d >= -45 ? d : 2000 + Math.abs(d)
  }
  const list: OnList[] = tab === 'due' ? today.expected.filter(fits).sort((a, b) => wait(a) - wait(b)) : tab === 'inside' ? today.inside.filter(fits) : today.left.filter(fits)
  const shown = list.slice(0, more ? 200 : 30)
  const line = (h: OnList) => {
    const kind = t(helperWords[h.kind].en, helperWords[h.kind].hi)
    if (!('state' in h)) return h.usualAt ? t(`${kind}, usually ${usual(h.usualAt)}`, `${kind}, आमतौर पर ${usual(h.usualAt)}`) : kind
    return h.state === 'inside' ? t(`In since ${time(h.inAt)}`, `${time(h.inAt)} से अंदर`) : t(`${kind}, left at ${time(h.outAt)}`, `${kind}, ${time(h.outAt)} पर गए`)
  }
  return (
    <Section>
      <Segmented<Tab> label={t('Show', 'दिखाएं')} value={tab} onChange={(v) => { setTab(v); setMore(false) }} options={[{ value: 'due', label: t('To come', 'बाकी'), count: today.expected.length }, { value: 'inside', label: t('Inside', 'अंदर'), count: today.inside.length }, { value: 'left', label: t('Gone', 'गए'), count: today.left.length }]} />
      <SearchInput value={search} onChange={setSearch} placeholder={t('Name or flat', 'नाम या फ्लैट')} className="mt-3" />
      <div className="@container mt-3">
        {shown.length ? (
          <Rows>
            {shown.map((h) => {
              const inside = 'state' in h && h.state === 'inside'
              // One flat beside the name, and four where the list is wide enough for them.
              const rest = (shown: number, when: string) => h.flats.length > shown && <span className={cx('t-small font-[640] text-ink-3', when)}>+{h.flats.length - shown}</span>
              const plates = <span className="flex items-center justify-end gap-1">{h.flats.slice(0, 4).map((f, i) => <Plate key={f} label={f} size="s" className={i ? '!hidden @min-[30rem]:!inline-block' : undefined} />)}{rest(1, '@min-[30rem]:hidden')}{rest(4, 'hidden @min-[30rem]:inline')}</span>
              return (
                <Row
                  key={h.id}
                  lead={<Avatar name={h.name} photoId={h.photoId} size={48} />}
                  title={<span className="text-lg">{h.name}</span>}
                  sub={inside ? <span className="flex flex-wrap items-center gap-1.5">{line(h)}{h.flats.slice(0, 3).map((f) => <Plate key={f} label={f} size="s" />)}</span> : line(h)}
                  end={inside ? <Button tone="slab" icon={SignOut} busy={out.busy && going === h.id} onClick={() => { setGoing(h.id); void out.run({ helperId: h.id }).then((r) => r && onOut({ name: h.name, photoId: h.photoId, out: true, at: r.outAt, flats: h.flats })) }}>{t('Out', 'बाहर')}</Button> : plates}
                  onClick={inside ? undefined : () => onPick(h)}
                />
              )
            })}
          </Rows>
        ) : search ? (
          <Empty compact icon={MagnifyingGlass} title={t('Nobody matches', 'कोई नहीं मिला')} />
        ) : (
          <Empty compact icon={tab === 'inside' ? SignIn : UsersThree} title={tab === 'due' ? t('Everyone has come', 'सब आ चुके हैं') : tab === 'inside' ? t('Nobody is inside', 'अंदर कोई नहीं है') : t('Nobody has left yet', 'अभी कोई नहीं गया')} />
        )}
        {list.length > shown.length && <Button tone="slab" full className="mt-3" onClick={() => setMore(true)}>{t(`Show ${list.length - shown.length} more`, `${list.length - shown.length} और दिखाएं`)}</Button>}
      </div>
    </Section>
  )
}
