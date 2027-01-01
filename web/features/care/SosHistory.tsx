import { Lifebuoy, Megaphone } from '@phosphor-icons/react'
import { useState, type ReactNode } from 'react'
import { plural } from '@shared/money'
import { placeHi } from '@shared/placeWords'
import { fmtDate, fmtTime, MINUTE } from '@shared/time'
import { SOS_KINDS, type SosKind } from '@shared/visits'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useOnce } from '@/features/security/once'
import { dated } from '@/features/security/words'
import { useApi, useApiClient, usePages, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useNow, useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { useGo, useParam } from '@/lib/nav'
import { Button } from '@/ui/Button'
import { CallButton } from '@/ui/Call'
import { Await, Empty, Skeleton, SkeletonRows } from '@/ui/Feedback'
import { Chips, Choice } from '@/ui/Form'
import { Status, Tag } from '@/ui/Lamp'
import { Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { Sheet } from '@/ui/Sheet'
import { Section, Tile } from '@/ui/Surface'
import { clock, sosFace } from './words'

type History = Out['care']['sosHistory']
type Alert = History['items'][number]
type Only = 'all' | 'real' | 'drills'

/** `24 sec`, `2 min 21 sec`: here seconds are the point. */
function useWait(): (seconds: number) => string {
  const { t } = useWords()
  const [min, sec] = [t('min', 'मिनट'), t('sec', 'सेकंड')]
  return (seconds) => (seconds < 60 ? `${seconds} ${sec}` : `${Math.floor(seconds / 60)} ${min}${seconds % 60 ? ` ${seconds % 60} ${sec}` : ''}`)
}

/** Every call for help: what it was, how fast somebody answered and how it ended. */
export function SosHistory() {
  const client = useApiClient()
  const me = useMe()
  const { t } = useWords()
  const [asked, ask] = useParam('only')
  const only: Only = asked === 'real' || asked === 'drills' ? asked : 'all'
  const [drill, setDrill] = useState(false)
  const { query: q, items, more, loadMore, loadingMore } = usePages('care', 'sosHistory', { only }, (before) => client.care.sosHistory.query({ only, before }), (a) => a.createdAt)
  const sums = q.data?.pages[0] as History | undefined
  const open = items.filter((a) => a.status === 'active' || a.status === 'acknowledged')
  const over = items.filter((a) => !open.includes(a))
  const start = me.can('sos.raise') && <Button tone="line" icon={Megaphone} onClick={() => setDrill(true)}>{t('Run a drill', 'अभ्यास करें')}</Button>
  return (
    <Page title="SOS" wide actions={<>{start}<TopActions /></>}>
      <Await query={q} skeleton={<div className="space-y-6"><Skeleton className="h-36 rounded-card" /><SkeletonRows rows={5} /></div>}>
        {() =>
          sums && !sums.real.total && !sums.drills.total ? (
            <Empty icon={Lifebuoy} title={t('Nobody has needed help yet', 'अभी तक किसी को मदद की ज़रूरत नहीं पड़ी')}>{t('Every SOS will be kept here. A drill shows how quickly the team answers before it is needed.', 'हर SOS यहां दर्ज होगा। अभ्यास से पता चलता है कि टीम कितनी जल्दी पहुंचती है।')}</Empty>
          ) : (
            <div className="grid items-start gap-6 min-[1100px]:grid-cols-[19rem_minmax(0,1fr)]">
              {sums && <Speed sums={sums} />}
              <div className="min-w-0 space-y-6">
                {open.length > 0 && <Section title={t('Right now', 'अभी')}><ul className="@container card ruled overflow-clip shadow-[inset_0_0_0_2.5px_var(--stop)]">{open.map((a) => <OpenAlert key={a.id} alert={a} />)}</ul></Section>}
                <div className="space-y-4">
                  <Chips<Only> label={t('Show', 'दिखाएं')} value={only} onChange={(v) => ask(v === 'all' ? null : v)} options={[{ value: 'all', label: t('All', 'सभी') }, { value: 'real', label: t('Real', 'असली'), count: sums?.real.total }, { value: 'drills', label: t('Drills', 'अभ्यास'), count: sums?.drills.total }]} />
                  {over.length ? <Past list={over} /> : <Empty compact icon={Lifebuoy} title={only === 'drills' ? t('No drill has been run yet', 'अभी कोई अभ्यास नहीं हुआ') : t('Nothing here yet', 'अभी यहां कुछ नहीं')} />}
                  {more && <Button tone="slab" full busy={loadingMore} onClick={loadMore}>{t('Show older', 'और पुराने')}</Button>}
                </div>
              </div>
            </div>
          )
        }
      </Await>
      <DrillSheet open={drill} onClose={() => setDrill(false)} />
    </Page>
  )
}

/** The one number that matters, and what could hide behind it. */
function Speed({ sums }: { sums: History }) {
  const { t } = useWords()
  const wait = useWait()
  const wide = useWide()
  const { real, drills } = sums
  const m = real.medianSeconds
  const said = [
    `${t(plural(real.total, 'real alert'), `${real.total} असली अलर्ट`)}${real.falseAlarms ? t(`, ${real.falseAlarms} pressed by mistake`, `, ${real.falseAlarms} गलती से`) : ''}.`,
    real.slowestSeconds !== null && real.total > 1 && t(`The slowest took ${wait(real.slowestSeconds)}.`, `सबसे देर ${wait(real.slowestSeconds)}।`),
    !real.neverAnswered && t('None went unanswered.', 'सबका जवाब मिला।'),
  ].filter(Boolean).join(' ')
  const lines: [ReactNode, ReactNode][] = [
    [t('Real alerts', 'असली अलर्ट'), real.total],
    [t('Pressed by mistake', 'गलती से दबे'), real.falseAlarms],
    [t('Slowest answer', 'सबसे देर से जवाब'), real.slowestSeconds === null ? null : wait(real.slowestSeconds)],
    [t('Never answered', 'जवाब नहीं मिला'), real.neverAnswered ? <span key="n" className="font-[740] text-stop-text">{real.neverAnswered}</span> : t('None', 'कोई नहीं')],
    [t('Drills', 'अभ्यास'), drills.total ? `${drills.total}${drills.medianSeconds === null ? '' : t(`, answered in ${wait(drills.medianSeconds)}`, `, ${wait(drills.medianSeconds)} में जवाब`)}` : t('None yet', 'अभी नहीं')],
  ]
  return (
    <section className="min-[1100px]:sticky min-[1100px]:top-[calc(5rem+var(--strip,0px))]" aria-label={t('How fast help came', 'मदद कितनी जल्दी आई')}>
      {m === null ? (
        <p className="t-title">{t('No real alert has been answered yet', 'अभी किसी असली अलर्ट का जवाब नहीं')}</p>
      ) : (
        <>
          <p className="text-ink-2">{real.neverAnswered ? t('Half of those that were answered took no longer than', 'जिनका जवाब मिला, उनमें से आधों का इतने समय में') : t('Half of all real alerts were answered within', 'आधे असली अलर्ट का जवाब मिला')}</p>
          <p className="mt-1 t-display !text-[clamp(2.75rem,2rem+3vw,3.75rem)]">{wait(m)}</p>
        </>
      )}
      {wide ? (
        <dl className="mt-5 border-t border-line t-label">
          {lines.filter(([, v]) => v !== null).map(([k, v], i) => <div key={i} className="flex items-baseline justify-between gap-4 border-b border-line py-2.5"><dt className="text-ink-2">{k}</dt><dd className="m-0 text-right font-[660] t-num">{v}</dd></div>)}
        </dl>
      ) : (
        <p className="mt-3 text-ink-2">{said} {real.neverAnswered > 0 && <span className="font-[680] text-stop-text">{t(`${real.neverAnswered} went unanswered.`, `${real.neverAnswered} का जवाब नहीं मिला।`)}</span>}</p>
      )}
    </section>
  )
}

function OpenAlert({ alert: a }: { alert: Alert }) {
  const { t } = useWords()
  const now = useNow(1000)
  const face = sosFace[a.kind]
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2.5 px-4 py-3.5">
      <Tile icon={face.icon} tone="stop" size={48} />
      {/* On a phone what and where have a line to themselves, and how long and who follow below. */}
      <div className="min-w-0 flex-1 basis-[calc(100%-4rem)] @min-[40rem]:basis-0">
        <p className="flex flex-wrap items-center gap-2 font-[700]">{t(face.en, face.hi)}{a.unitId ? <Plate label={a.unit} size="s" /> : <span className="font-[560] text-ink-2">{t(a.unit, placeHi(a.unit))}</span>}{a.drill && <Tag>{t('Drill', 'अभ्यास')}</Tag>}</p>
        <p className="mt-1 t-label text-ink-2">{a.name}{a.ackBy ? t(`. ${a.ackBy} is on it`, `। ${a.ackBy} देख रहे हैं`) : ''}</p>
      </div>
      <span className="text-2xl font-[760] t-num" role="timer">{clock(now - a.createdAt.getTime())}</span>
      <Status tone={a.ackBy ? 'bay' : 'stop'} live>{a.ackBy ? t('Help is on the way', 'मदद जा रही है') : t('Nobody has answered', 'किसी ने जवाब नहीं दिया')}</Status>
      <CallButton phone={a.ackPhone ?? a.phone} name={a.ackBy ?? a.name} />
    </li>
  )
}

const LONG = 3 * 60
/** The wait drawn to one scale for all alerts, so a slow one stands out down the column. */
function Answer({ alert: a, className }: { alert: Alert; className?: string }) {
  const { t } = useWords()
  const wait = useWait()
  if (a.respondSeconds === null) return <span className={cx('font-[680] text-stop-text', className)}>{t('Nobody answered', 'किसी ने जवाब नहीं दिया')}</span>
  const s = a.respondSeconds
  return (
    <span className={cx('block', className)}>
      <span className="font-[680] t-num">{wait(s)}</span>
      <span aria-hidden className="mt-1 block h-1.5 w-full max-w-28 overflow-hidden rounded-full bg-slab"><span className={cx('block h-full origin-left rounded-full', s <= 60 ? 'bg-go' : s <= LONG ? 'bg-bay' : 'bg-stop')} style={{ transform: `scaleX(${Math.max(0.05, Math.min(1, s / LONG))})` }} /></span>
      {a.ackBy && <span className="mt-1 block t-small text-ink-2">{a.ackBy}</span>}
    </span>
  )
}

function Past({ list }: { list: Alert[] }) {
  const wide = useWide()
  const base = useBase()
  const go = useGo()
  const { t } = useWords()
  const when = (at: Date) => dated(fmtDate(at, { weekday: true }), t)
  const end = (a: Alert) => <>{a.status === 'false_alarm' && <span className="font-[640] text-ink-2">{t('False alarm. ', 'गलत अलार्म। ')}</span>}{a.outcome || t('Nobody wrote down how it ended.', 'यह दर्ज नहीं कि क्या हुआ।')}{a.endSeconds !== null && a.endSeconds >= 60 && <span className="text-ink-3">{t(` Over after ${Math.round((a.endSeconds * 1000) / MINUTE)} min.`, ` ${Math.round((a.endSeconds * 1000) / MINUTE)} मिनट में खत्म।`)}</span>}</>
  const what = (a: Alert) => {
    const f = sosFace[a.kind]
    return (
      <span className="flex items-center gap-3">
        <Tile icon={f.icon} tone={a.drill || a.status === 'false_alarm' ? 'off' : 'stop'} size={40} />
        <span className="min-w-0"><span className="flex items-center gap-2 font-[660]">{t(f.en, f.hi)}{a.drill && <Tag>{t('Drill', 'अभ्यास')}</Tag>}</span><span className="block t-small text-ink-3 t-num">{when(a.createdAt)}, {fmtTime(a.createdAt)}</span></span>
      </span>
    )
  }
  if (!wide)
    return (
      <ul className="card ruled overflow-clip">
        {list.map((a) => (
          <li key={a.id}>
            <button type="button" onClick={() => go(`${base}/sos/${a.id}`)} className="block w-full px-4 py-3.5 text-left active:bg-slab">
              <span className="flex items-start justify-between gap-3">{what(a)}{a.unitId ? <Plate label={a.unit} size="s" className="mt-1" /> : <span className="mt-1 t-small text-ink-2">{t(a.unit, placeHi(a.unit))}</span>}</span>
              <span className="mt-2.5 grid grid-cols-[6.5rem_minmax(0,1fr)] gap-4 t-label"><Answer alert={a} /><span className="text-ink-2">{end(a)}</span></span>
            </button>
          </li>
        ))}
      </ul>
    )
  return (
    <div className="card overflow-x-auto">
      <table className="w-full border-collapse text-[0.9375rem]">
        <thead><tr>{[t('What', 'क्या'), t('Where', 'कहां'), t('Answered in', 'जवाब मिला'), t('How it ended', 'क्या हुआ')].map((h) => <th key={h} className="px-4 py-3 text-left t-small font-[600] text-ink-3 first:pl-5">{h}</th>)}</tr></thead>
        <tbody>
          {list.map((a) => (
            <tr key={a.id} tabIndex={0} onClick={() => go(`${base}/sos/${a.id}`)} onKeyDown={(e) => e.key === 'Enter' && go(`${base}/sos/${a.id}`)} className="cursor-pointer border-t border-line align-top hover:bg-slab/45 focus-visible:bg-slab/60">
              <td className="w-56 px-4 py-3.5 pl-5">{what(a)}</td>
              <td className="px-4 py-3.5">{a.unitId ? <Plate label={a.unit} size="s" /> : <span className="font-[600]">{t(a.unit, placeHi(a.unit))}</span>}<span className="mt-1 block t-small text-ink-2">{a.name !== a.unit && a.name}</span></td>
              <td className="w-40 px-4 py-3.5"><Answer alert={a} /></td>
              <td className="max-w-md px-4 py-3.5 text-ink-2">{end(a)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** A practice alarm. It rings like the real thing, says that it is not, and shows who answers. */
function DrillSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const api = useApi()
  const base = useBase()
  const go = useGo()
  const { t } = useWords()
  const [kind, setKind] = useState<SosKind>('medical')
  // The SOS page shows the running alert with its clock and who is coming, for a drill as for the real thing.
  const start = useOnce(api.care.raiseSos.mutationOptions(), { touch: ['care'], feel: 'yes', done: (r) => t(`Drill started. ${plural(r.told, 'person', 'people')} alerted.`, `अभ्यास शुरू। ${r.told} लोगों को खबर गई।`), open, onDone: () => { onClose(); go(`${base}/sos`) } })
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('Run a drill', 'अभ्यास करें')}
      sub={t('Every guard, the supervisor and the office get the alarm now, marked as a drill.', 'हर गार्ड, सुपरवाइज़र और ऑफिस को अलार्म अभी जाएगा, उस पर अभ्यास लिखा होगा।')}
      footer={<Button size="l" tone="stop" full busy={start.busy} onClick={() => void start.run({ kind, drill: true })}>{t('Sound the drill now', 'अभ्यास अभी शुरू करें')}</Button>}
    >
      <Choice label={t('What to practise', 'किसका अभ्यास')} value={kind} onChange={setKind} options={SOS_KINDS.map((k) => ({ value: k, label: t(sosFace[k].en, sosFace[k].hi), icon: sosFace[k].icon }))} />
    </Sheet>
  )
}
