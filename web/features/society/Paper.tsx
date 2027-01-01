import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { categoryOf } from '@shared/catalog'
import { count } from '@shared/money'
import { placeHi } from '@shared/placeWords'
import { fmtDate, fmtTime, present } from '@shared/time'
import { useSociety } from '@/app/me'
import { useWords } from '@/lib/i18n'
import { Bars, Columns, Lines, series, Split } from '@/ui/charts'
import { fairNote, useDeskDays, useDeskFigures, useKeepingUp } from './DeskView'
import { deskFinding, ENOUGH, gateFinding, roughly, type DeskReport, type Finding, type GateReport } from './findings'
import type { Figure } from './Figures'
import { useAnswerParts, useGateFigures, useGateHours } from './GateView'
import { beforeName, periodName, type Period } from './period'

/**
 * What comes out of the printer, laid out for A4 beside the page rather than squeezed out of it. It waits off the screen at the
 * width of the paper, so that its charts are already drawn when the browser asks for them.
 */
const css = `
.paper { position: absolute; left: -12000px; top: 0; width: 182mm; color-scheme: light; color: #14201a; background: #fff; font-size: 10.5pt; line-height: 1.4; }
.paper, .paper * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.paper .sheet + .sheet { break-before: page; }
.paper .keep { break-inside: avoid; }
.paper table { border-collapse: collapse; width: 100%; }
.paper th { text-align: left; font-weight: 600; font-size: 8.5pt; color: #47564d; padding: 0 0 1.4mm; border-bottom: 0.35mm solid #14201a; vertical-align: bottom; }
.paper td { padding: 1.5mm 0; border-bottom: 0.2mm solid #c9d2c7; vertical-align: top; }
.paper th:not(:first-child), .paper td:not(:first-child) { text-align: right; padding-left: 3mm; font-variant-numeric: tabular-nums; }
.paper h3 { font-size: 12pt; font-weight: 720; margin: 0 0 2.2mm; }
.paper button { display: none; }
@page { size: A4; margin: 14mm 14mm 16mm; @bottom-right { content: counter(page) " / " counter(pages); font: 500 8.5pt Anek, sans-serif; color: #5a685f; } }
@media print {
  html, body { background: #fff !important; }
  body > *:not(.paper) { display: none !important; }
  .paper { position: static; width: auto; }
}
`

export function Paper({ desk, gate, period }: { desk: { now: DeskReport; before?: DeskReport }; gate: { now: GateReport; before?: GateReport }; period: Period }) {
  return createPortal(
    <div className="paper" aria-hidden inert>
      <style>{css}</style>
      <DeskSheet d={desk.now} before={desk.before} period={period} />
      <GateSheet d={gate.now} before={gate.before} period={period} />
    </div>,
    document.body,
  )
}

function Sheet({ title, finding, figures, period, children }: { title: string; finding: Finding; figures: Figure[]; period: Period; children: ReactNode }) {
  const society = useSociety()
  const { t, lang } = useWords()
  const now = new Date(present())
  return (
    <section className="sheet">
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '6mm', borderBottom: '0.7mm solid #1d3ba8', paddingBottom: '3mm' }}>
        <div>
          <p style={{ fontWeight: 720, fontSize: '11pt' }}>{society.name}, {society.city}</p>
          <p style={{ fontWeight: 790, fontSize: '19pt', lineHeight: 1.1, fontStretch: '112%', marginTop: '1mm' }}>{title}</p>
        </div>
        <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
          <p style={{ fontWeight: 660 }}>{periodName(period, lang)}</p>
          <p style={{ fontSize: '8.5pt', color: '#47564d' }}>{t(`Printed ${fmtDate(now, { year: true })}, ${fmtTime(now)}`, `${fmtDate(now, { year: true })}, ${fmtTime(now)} को छपा`)}</p>
        </div>
      </header>
      <p style={{ fontWeight: 760, fontSize: '16pt', lineHeight: 1.18, margin: '6mm 0 1.6mm', textWrap: 'balance', maxWidth: '150mm' }}>{finding.say}</p>
      <p style={{ maxWidth: '160mm', color: '#2d3a33' }}>{finding.why}</p>
      <dl style={{ display: 'grid', gridTemplateColumns: `repeat(${figures.length}, 1fr)`, margin: '5mm 0 1.5mm', borderTop: '0.2mm solid #c9d2c7', borderBottom: '0.2mm solid #c9d2c7' }}>
        {figures.map((f, i) => (
          <div key={f.label} style={{ padding: '2.5mm 2mm 2.5mm', paddingLeft: i ? '3mm' : 0, borderLeft: i ? '0.2mm solid #c9d2c7' : undefined }}>
            <dd style={{ margin: 0, fontWeight: 760, fontSize: '17pt', lineHeight: 1 }}>{f.value}</dd>
            <dt style={{ fontSize: '8.5pt', lineHeight: 1.25, marginTop: '1mm', color: '#2d3a33' }}>{f.label}{f.was !== undefined && f.was !== null && <span style={{ display: 'block', color: '#5a685f' }}>{t(`was ${f.was}`, `पहले ${f.was}`)}</span>}</dt>
          </div>
        ))}
      </dl>
      {/* Under the figures it explains, as on the screen. At the very end it once took a sheet of paper for itself. */}
      <p style={{ margin: '0 0 5mm', fontSize: '8.5pt', color: '#5a685f' }}>{t(`"Was" is ${beforeName(period, lang)}.`, `"पहले" यानी ${beforeName(period, lang)}।`)}</p>
      {children}
      <div className="keep" style={{ marginTop: '7mm' }}>
        <h3>{t('Decided in the meeting', 'बैठक में क्या तय हुआ')}</h3>
        {[0, 1, 2, 3].map((n) => <div key={n} style={{ height: '8.5mm', borderBottom: '0.2mm solid #8a9a90' }} />)}
      </div>
    </section>
  )
}
const Legend = ({ items }: { items: { label: string; color: string }[] }) => (
  <p style={{ display: 'flex', flexWrap: 'wrap', gap: '1mm 5mm', fontSize: '8.5pt', margin: '0 0 1mm' }}>
    {items.map((l) => <span key={l.label} style={{ display: 'inline-flex', alignItems: 'center', gap: '1.4mm' }}><span style={{ width: '2.4mm', height: '2.4mm', borderRadius: '0.6mm', background: l.color }} />{l.label}</span>)}
  </p>
)
const two = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '9mm', marginTop: '6mm' } as const
const block = { marginTop: '6mm' } as const

function DeskSheet({ d, before, period }: { d: DeskReport; before?: DeskReport; period: Period }) {
  const w = useWords()
  const { t, pick, length } = w
  const figures = useDeskFigures(d, before)
  const days = useDeskDays(d)
  const keeping = useKeepingUp(d)
  const slow = d.byCategory.filter((c) => c.medianMs !== null && c.fixed > 0).sort((a, b) => b.medianMs! - a.medianMs!).slice(0, 8)
  const few = <span style={{ color: '#5a685f' }}>{t('too few', 'बहुत कम')}</span>
  const crew = [...d.byCrew].sort((a, b) => a.name.localeCompare(b.name))
  return (
    <Sheet title={t('Helpdesk report', 'हेल्पडेस्क रिपोर्ट')} finding={deskFinding(d, before, period, w)} figures={figures} period={period}>
      {d.byCategory.length > 0 && (
        <>
          <div className="keep">
            <h3>{keeping}</h3>
            <Legend items={[{ label: t('Came in', 'आईं'), color: series[3] }, { label: t('Fixed', 'ठीक हुईं'), color: series[0] }]} />
            <Lines labels={days.map((x) => x.label)} lines={[{ name: t('came in', 'आईं'), values: days.map((x) => x.allRaised), color: series[3] }, { name: t('fixed', 'ठीक हुईं'), values: days.map((x) => x.allFixed), color: series[0] }]} height={150} />
          </div>
          <div style={block}>
            <h3>{t('By kind of complaint', 'किस तरह की शिकायतें')}</h3>
            <table>
              <thead><tr><th>{t('Kind', 'किस तरह की')}</th><th>{t('Came in', 'आईं')}</th><th>{t('Fixed', 'ठीक हुईं')}</th><th>{t('On time', 'समय पर')}</th><th>{t('Late', 'देर से')}</th><th>{t('Half done within', 'आधी कितने में')}</th><th>{t('Came back', 'दोबारा खुलीं')}</th></tr></thead>
              <tbody>
                {d.byCategory.map((c) => <tr key={c.category} className="keep"><td style={{ fontWeight: 600 }}>{pick(categoryOf(c.category))}</td><td>{count(c.raised)}</td><td>{count(c.fixed)}</td><td>{c.fixed && c.onTimePct !== null ? `${c.onTimePct}%` : ''}</td><td>{c.late || ''}</td><td>{c.medianMs === null ? '' : length(roughly(c.medianMs))}</td><td>{c.reopened || ''}</td></tr>)}
              </tbody>
            </table>
          </div>
          <div style={two} className="keep">
            <div>
              <h3>{t('How long a repair takes', 'एक काम में कितना समय')}</h3>
              <Bars data={slow.map((c) => ({ key: c.category, label: pick(categoryOf(c.category)), value: c.medianMs!, text: length(roughly(c.medianMs!)) }))} />
            </div>
            <div>
              <h3>{d.rating !== null ? t(`${d.rating.toFixed(1)} out of 5 from residents`, `निवासियों ने 5 में से ${d.rating.toFixed(1)} दिए`) : t('Ratings', 'रेटिंग')}</h3>
              <Bars data={[5, 4, 3, 2, 1].map((n) => ({ key: String(n), label: t(n === 1 ? '1 star' : `${n} stars`, `${n} स्टार`), value: d.starsGiven[n - 1] ?? 0 }))} />
              <p style={{ fontSize: '8.5pt', color: '#5a685f', marginTop: '2mm' }}>{t(`${count(d.ratings)} of ${count(d.fixed)} repairs were rated`, `${count(d.fixed)} में से ${count(d.ratings)} कामों को रेटिंग मिली`)}</p>
            </div>
          </div>
          {crew.length > 0 && (
            <div style={block}>
              <h3>{t('Who did the work', 'किसने काम किया')}</h3>
              <table>
                <thead><tr><th>{t('Name', 'नाम')}</th><th>{t('Jobs done', 'काम पूरे')}</th><th>{t('On time', 'समय पर')}</th><th>{t('First visit', 'पहली बार में')}</th><th>{t('Rating', 'रेटिंग')}</th></tr></thead>
                <tbody>
                  {crew.map((c) => <tr key={c.userId} className="keep"><td><b style={{ fontWeight: 600 }}>{c.name}</b>{c.title && <span style={{ color: '#5a685f' }}>, {c.title}</span>}</td><td>{count(c.fixed)}</td><td>{c.fixed >= ENOUGH && c.onTimePct !== null ? `${c.onTimePct}%` : few}</td><td>{c.fixed >= ENOUGH && c.firstVisitPct !== null ? `${c.firstVisitPct}%` : few}</td><td>{c.rating === null ? few : `${c.rating.toFixed(1)} (${c.ratings})`}</td></tr>)}
                </tbody>
              </table>
              <p style={{ fontSize: '8.5pt', color: '#5a685f', marginTop: '2mm' }}>{fairNote(t)}</p>
            </div>
          )}
        </>
      )}
    </Sheet>
  )
}

function GateSheet({ d, before, period }: { d: GateReport; before?: GateReport; period: Period }) {
  const w = useWords()
  const { t } = w
  const figures = useGateFigures(d, before)
  const hours = useGateHours(d)
  const parts = useAnswerParts(d)
  return (
    <Sheet title={t('Gate report', 'गेट रिपोर्ट')} finding={gateFinding(d, before, period, w)} figures={figures} period={period}>
      {d.entries > 0 && (
        <div className="keep">
          <h3>{t('Who came in, by the hour', 'किस घंटे में कौन आया')}</h3>
          <Legend items={hours.names.map((label, i) => ({ label, color: hours.colours[i]! }))} />
          <Columns data={hours.data} names={hours.names} colors={hours.colours} height={165} />
        </div>
      )}
      <div style={two} className="keep">
        {d.entries > 0 && <div><h3>{t('Who came', 'कौन आया')}</h3><Split tall parts={hours.kinds.map((k, i) => ({ label: hours.names[i]!, value: k.n, color: hours.colours[i]! }))} format={count} /></div>}
        {d.answers.asked > 0 && <div><h3>{t('When the guard rang a flat', 'जब गार्ड ने घंटी बजाई')}</h3><Split tall parts={parts} format={count} /><p style={{ fontSize: '8.5pt', color: '#5a685f', marginTop: '2mm' }}>{t(`${count(d.answers.onPass)} more came on a pass, which never rings.`, `${count(d.answers.onPass)} लोग पास से आए, जिस पर घंटी नहीं बजती।`)}</p></div>}
      </div>
      {d.byGate.length > 1 && <p style={{ marginTop: '5mm', color: '#2d3a33' }}>{d.byGate.map((g) => t(`${count(g.n)} through ${g.gate}`, `${placeHi(g.gate)} से ${count(g.n)}`)).join(', ')}.</p>}
    </Sheet>
  )
}
