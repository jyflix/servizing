import { Flag, Footprints, MapPinLine, QrCode } from '@phosphor-icons/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { HOUR } from '@shared/time'
import { placeHi } from '@/features/gate/placeWords'
import { useApi, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useCalm, useNow, useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { toast } from '@/lib/toast'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Await, Empty, Skeleton } from '@/ui/Feedback'
import { Lamp } from '@/ui/Lamp'
import { ActionBar } from '@/ui/Page'
import { FinishSheet } from './FinishSheet'
import { fetchReader, whose } from './known'
import { useOnce } from './once'
import { lightsAt, RoundPath, type Stop } from './RoundPath'
import { RoundScene } from './RoundScene'
import { ScanSheet } from './ScanSheet'
import { useStickers } from './stickers'
import { clock, sayAgain, sayNo } from './words'

type Mine = Out['security']['myPatrol']
type Round = NonNullable<Mine['round']>
type Ended = Out['security']['endPatrol']

/** One round of the grounds: start, walk the path, light a lamp at every point. The round lives on the server, so closing the page loses nothing. */
export function Patrol() {
  const api = useApi()
  const q = useQuery(api.security.myPatrol.queryOptions(undefined, { staleTime: 0 }))
  useEffect(fetchReader, [])
  return <Await query={q} skeleton={<Waiting />}>{(d) => <Rounds mine={d} />}</Await>
}

function Rounds({ mine }: { mine: Mine }) {
  const api = useApi()
  const end = useOnce(api.security.endPatrol.mutationOptions(), { touch: ['security'], feel: 'none' })
  // A round that is ending stays on screen until the guard has seen how it ended, although the server no longer calls it his.
  const [held, setHeld] = useState<{ round: Round; end: Ended | null } | null>(null)
  const round = held?.round ?? mine.round
  const finish = async (r: Round, reason: string) => {
    setHeld({ round: r, end: null })
    const out = await end.run({ reason })
    setHeld(out ? { round: r, end: out } : null)
    return Boolean(out)
  }
  if (!round) return <Before mine={mine} />
  return <Walk key={round.id} round={round} end={held?.end ?? null} ending={end.busy} onFinish={finish} onDone={() => setHeld(null)} />
}

/** The picture and the main button; the path runs under them on a phone and beside them on a wide screen. */
function Frame({ started, lit = null, head, path, button }: { started: boolean; lit?: number | null; head: ReactNode; path: ReactNode; button: ReactNode }) {
  const { t } = useWords()
  const wide = useWide()
  const scene = (
    <RoundScene started={started} lit={lit} wide={wide} title={t('Patrol', 'गश्त')}>
      {head}
    </RoundScene>
  )
  if (wide)
    return (
      <div className="mx-auto grid w-full max-w-5xl grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] items-start gap-8 px-6 pt-5">
        <div className="sticky top-5 space-y-5">
          {scene}
          {button}
        </div>
        {path}
      </div>
    )
  return (
    <div className="mx-auto w-full max-w-2xl">
      {scene}
      <div className="px-4">
        {path}
        <ActionBar>{button}</ActionBar>
      </div>
    </div>
  )
}

function Before({ mine }: { mine: Mine }) {
  const api = useApi()
  const queryClient = useQueryClient()
  const { t, ago } = useWords()
  const now = useNow(30_000)
  const points = useQuery(api.security.checkpoints.queryOptions(undefined, { enabled: mine.checkpoints > 0 }))
  const start = useOnce(api.security.startPatrol.mutationOptions(), {
    touch: ['security'],
    feel: 'yes',
    onDone: (round) => queryClient.setQueryData(api.security.myPatrol.queryKey(), (old: Mine | undefined) => old && { ...old, round }),
  })
  const { last } = mine
  // Only what the last round left out is worth saying: otherwise every row would repeat the same hour.
  const missedLast = (at: Date | undefined) => !at || Boolean(last?.endedAt && last.endedAt.getTime() - at.getTime() > 3 * HOUR)
  const stops: Stop[] = (points.data ?? []).map((p) => ({
    id: p.id,
    state: 'ahead',
    title: <span className="text-ink">{t(p.name, placeHi(p.name))}</span>,
    sub: p.last && !p.last.ok && p.last.note ? <span className="text-stop-text">{t(`Last time: ${p.last.note}`, `पिछली बार: ${sayAgain(p.last.note, t)}`)}</span> : t(p.place, placeHi(p.place)) || undefined,
    end: last && missedLast(p.last?.at) ? <span className="text-bay-text">{p.last ? ago(p.last.at, now) : t('Not seen yet', 'अभी नहीं देखा')}</span> : undefined,
  }))
  if (!mine.checkpoints)
    return (
      <Frame started={false} head={<Headline title={t('No points yet', 'अभी कोई पॉइंट नहीं')} />} button={null} path={<Empty icon={MapPinLine} title={t('There is nothing to walk yet', 'अभी गश्त के पॉइंट नहीं हैं')}>{t('Ask your supervisor to add the points and put up the stickers.', 'सुपरवाइज़र से पॉइंट जोड़ने और स्टिकर लगाने को कहें।')}</Empty>} />
    )
  return (
    <Frame
      started={false}
      head={
        last?.endedAt ? (
          <Headline
            over={t('Last round', 'पिछली गश्त')}
            title={ago(last.endedAt, now)}
            sub={<span className="flex items-start gap-2"><Lamp tone={last.status === 'done' ? 'go' : 'bay'} className="mt-[0.45em]" />{last.status === 'done' ? t(`${last.by} checked every point`, `${last.by} ने सभी पॉइंट देखे`) : t(`${last.by} left some points out`, `${last.by} से कुछ पॉइंट छूटे`)}</span>}
          />
        ) : (
          <Headline title={t('No round yet', 'अभी तक कोई गश्त नहीं')} sub={t('Yours will be the first.', 'आपकी गश्त पहली होगी।')} />
        )
      }
      button={
        <Button size="xl" full icon={Footprints} busy={start.busy} onClick={() => void start.run()}>
          {t('Start a round', 'गश्त शुरू करें')}
        </Button>
      }
      path={
        <Await query={points} skeleton={<PathSkeleton />}>
          {() => <RoundPath lead stops={stops} walked={0} label={t('Points on the round', 'गश्त के पॉइंट')} />}
        </Await>
      }
    />
  )
}

function Walk({ round, end, ending, onFinish, onDone }: { round: Round; end: Ended | null; ending: boolean; onFinish: (r: Round, reason: string) => Promise<boolean>; onDone: () => void }) {
  const api = useApi()
  const queryClient = useQueryClient()
  const { t, time, length } = useWords()
  const calm = useCalm()
  const [scan, setScan] = useState(false)
  const [leave, setLeave] = useState(false)
  const nextRow = useRef<HTMLSpanElement>(null)

  const { read, waiting, retry } = useStickers(round.id, {
    ticked: (out, late) => {
      haptic('yes')
      if (out) queryClient.setQueryData(api.security.myPatrol.queryKey(), (old: Mine | undefined) => old && { ...old, round: out })
      else void queryClient.invalidateQueries({ queryKey: [['security']] })
      if (out && late) toast(t(`${out.point} is ticked`, `${placeHi(out.point)} पर टिक लग गया`), { tone: 'good' })
    },
    refused: (why) => toast(sayNo(why, t), { tone: 'bad' }),
  })

  const seen = round.points.filter((p) => p.at).sort((a, b) => a.at!.getTime() - b.at!.getTime())
  // One that is on its way for the first time needs no line of its own: the sheet is still open, and the answer is a moment off.
  const held = waiting.filter((s) => s.tried).map((s) => ({ ...s, point: round.points.find((p) => p.id === s.pointId && !p.at) }))
  const left = round.points.filter((p) => !p.at && !held.some((h) => h.point === p))
  const complete = !left.length && !held.length && round.total > 0
  // A saved sticker nobody can name yet was most likely the next point in the order.
  const next = left[held.filter((h) => !h.point).length] ?? left[0]
  const over = Boolean(end)

  // The last point ends the round by itself: a forgotten tap would leave the clock running until morning.
  const asked = useRef(false)
  useEffect(() => {
    if (!complete || asked.current) return
    asked.current = true
    void onFinish(round, '')
    // First the last lamp, then up along the way back with the light.
    const timer = setTimeout(() => {
      haptic('heavy')
      window.scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
    }, 650)
    return () => clearTimeout(timer)
  }, [complete, round, onFinish, calm])

  // How it ended is said at the top.
  useEffect(() => {
    if (over) window.scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' })
  }, [over, calm])

  // Keep the next point in view as the walked part grows. The sheet gives the focus back as it closes, which would stop a scroll already on its way.
  const opened = useRef(false)
  useEffect(() => {
    if (complete || !seen.length) return
    const timer = setTimeout(() => nextRow.current?.scrollIntoView({ block: 'center', behavior: opened.current && !calm ? 'smooth' : 'auto' }), opened.current ? 380 : 0)
    opened.current = true
    return () => clearTimeout(timer)
  }, [seen.length, complete, calm])

  const stops: Stop[] = [
    ...seen.map((p): Stop => ({ id: p.id, state: p.ok ? 'done' : 'problem', title: t(p.name, placeHi(p.name)), sub: p.ok ? undefined : <span className="font-[600] text-stop-text">{sayAgain(p.note ?? '', t)}</span>, end: time(p.at!) })),
    ...held.map((s): Stop => ({ id: s.point?.id ?? s.id, state: 'waiting', title: s.point ? t(s.point.name, placeHi(s.point.name)) : t('Sticker saved', 'स्टिकर सेव है'), sub: t('On this phone until there is signal', 'नेटवर्क आने तक इस फ़ोन में'), end: time(s.at) })),
    ...left.map((p): Stop => ({ id: p.id, state: over ? 'missed' : p === next ? 'next' : 'ahead', title: t(p.name, placeHi(p.name)), sub: over ? t('Not checked', 'नहीं देखा') : t(p.place, placeHi(p.place)) || undefined })),
  ]
  const spent = (end?.endedAt ?? seen[seen.length - 1]?.at ?? round.startedAt).getTime() - round.startedAt.getTime()

  return (
    <>
      <Frame
        started
        lit={complete ? lightsAt(-1, stops.length + 1) : null}
        head={
          <AnimatePresence mode="wait" initial={false}>
            {complete || over ? (
              <motion.div key="over" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring.calm, delay: 0.35 }} role="status">
                <Headline title={complete ? t('Round complete', 'गश्त पूरी हुई') : t('Round ended', 'गश्त खत्म हुई')} sub={complete ? t(`Every point checked in ${length(spent)}`, `${length(spent)} में सभी पॉइंट देखे`) : t(`${seen.length} of ${round.total} points in ${length(spent)}`, `${length(spent)} में ${round.total} में से ${seen.length} पॉइंट`)} />
              </motion.div>
            ) : (
              <motion.div key="going" exit={{ opacity: 0, transition: { duration: 0.1 } }}>
                <Running since={round.startedAt} done={seen.length} total={round.total} />
              </motion.div>
            )}
          </AnimatePresence>
        }
        button={
          over ? (
            <Button size="xl" full onClick={onDone}>
              {t('Done', 'ठीक है')}
            </Button>
          ) : complete ? (
            <Button size="xl" full icon={Flag} busy={ending} onClick={() => void onFinish(round, '')}>
              {t('Finish the round', 'गश्त खत्म करें')}
            </Button>
          ) : (
            <Button size="xl" full icon={QrCode} onClick={() => setScan(true)}>
              {t('Scan the sticker', 'स्टिकर स्कैन करें')}
            </Button>
          )
        }
        path={
          <RoundPath
            lead
            lit={complete}
            stops={stops}
            walked={seen.length}
            nextRef={nextRow}
            label={t('Points on this round', 'इस गश्त के पॉइंट')}
            foot={
              over || complete ? (
                <span className={cx('block py-1 text-[1.0625rem] font-[620]', !complete && 'text-ink-2')}>{end ? t(`Ended at ${time(end.endedAt)}`, `${time(end.endedAt)} पर खत्म`) : t('Back at the gate', 'गेट पर वापस')}</span>
              ) : (
                <Button tone="slab" onClick={() => setLeave(true)}>
                  {t('End the round early', 'गश्त बीच में खत्म करें')}
                </Button>
              )
            }
          />
        }
      />
      <ScanSheet
        open={scan}
        onClose={() => setScan(false)}
        next={next ? t(next.name, placeHi(next.name)) : null}
        about={async (code) => {
          const id = await whose(code)
          const point = round.points.find((p) => p.id === id)
          const seen = Boolean(point?.at) || waiting.some((s) => s.code === code)
          return point || seen ? { name: point ? t(point.name, placeHi(point.name)) : '', seen } : null
        }}
        read={async (r) => {
          const out = await read(r)
          if (out === 'kept') {
            haptic('light')
            toast(t('No signal here. It is safe on this phone.', 'यहां नेटवर्क नहीं है। इस फ़ोन में सेव है।'))
          }
          return out
        }}
      />
      <FinishSheet open={leave} onClose={() => setLeave(false)} left={left.map((p) => t(p.name, placeHi(p.name)))} done={seen.length} waiting={waiting.length} busy={ending} onRetry={() => void retry()} onFinish={(reason) => void onFinish(round, reason).then((ok) => ok && setLeave(false))} />
    </>
  )
}

function Headline({ over, title, sub }: { over?: ReactNode; title: ReactNode; sub?: ReactNode }) {
  return (
    <div className="max-w-[calc(100vw-9.5rem)] min-[900px]:max-w-[17rem]">
      {over && <p className="t-label opacity-85">{over}</p>}
      <p className="text-[1.75rem] font-[780] leading-[1.1] [font-stretch:112%]">{title}</p>
      {sub && <p className="mt-1.5 t-label">{sub}</p>}
    </div>
  )
}

/** The clock ticks on its own, so the path under it is not drawn again every second. */
function Running({ since, done, total }: { since: Date; done: number; total: number }) {
  const { t } = useWords()
  const now = useNow(1000)
  return (
    <div>
      <p role="timer" aria-label={t('Time since the round started', 'गश्त शुरू हुए समय')} className="text-[3.75rem] t-figure t-num" style={{ lineHeight: 1 }}>{clock(now - since.getTime())}</p>
      <p className="mt-1.5 text-lg font-[660]" aria-live="polite">{t(`${done} of ${total} points`, `${total} में से ${done} पॉइंट`)}</p>
    </div>
  )
}

const PathSkeleton = () => (
  <div className="space-y-6 pt-4">
    {Array.from({ length: 6 }, (_, i) => (
      <div key={i} className="flex items-center gap-8 pl-3">
        <Skeleton className="size-8 rounded-full" />
        <Skeleton className="h-5 w-1/2" />
      </div>
    ))}
  </div>
)
const Waiting = () => (
  <div className="mx-auto w-full max-w-2xl">
    <Skeleton className="h-[13.25rem] rounded-none min-[900px]:rounded-card" />
    <div className="px-4"><PathSkeleton /></div>
  </div>
)
