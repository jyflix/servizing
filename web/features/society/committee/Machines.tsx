import { Certificate, CheckCircle, Engine } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { count } from '@shared/money'
import { fmtDate } from '@shared/time'
import { ASSET_KINDS } from '@shared/upkeep'
import { useBase } from '@/app/base'
import { useApi, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { Button } from '@/ui/Button'
import { Await, Empty } from '@/ui/Feedback'
import { Lamp, Status, type Tone } from '@/ui/Lamp'
import { Page } from '@/ui/Page'
import { Section } from '@/ui/Surface'

export type Machine = Out['assets']['list']['items'][number]
export type Licence = Out['assets']['licences']['items'][number]
type Words = ReturnType<typeof useWords>

const names = (list: readonly string[], and: string) => (list.length > 2 ? `${list.slice(0, 2).join(', ')} ${and} ${list.length - 2}` : list.join(` ${and} `))

/** The one thing to know about the machines. */
export function machineFinding(list: readonly Machine[], { t }: Words): string {
  const down = list.filter((m) => m.status === 'down')
  const weak = list.filter((m) => m.status === 'attention')
  if (!list.length) return t('No equipment is on the register yet', 'अभी कोई मशीन दर्ज नहीं है')
  if (down.length) return t(`${names(down.map((m) => m.name), 'and')}${down.length > 2 ? ' more' : ''} ${down.length === 1 ? 'is' : 'are'} out of order`, `${names(down.map((m) => m.name), 'और')}${down.length > 2 ? ' और' : ''} बंद ${down.length === 1 ? 'है' : 'हैं'}`)
  if (weak.length) return t(`Everything runs, but ${names(weak.map((m) => m.name), 'and')}${weak.length > 2 ? ' more' : ''} ${weak.length === 1 ? 'needs' : 'need'} attention`, `सब चल रहा है, पर ${names(weak.map((m) => m.name), 'और')}${weak.length > 2 ? ' और' : ''} पर ध्यान देना है`)
  return t(`All ${count(list.length)} machines are running`, `सभी ${count(list.length)} मशीनें चल रही हैं`)
}
export function licenceFinding(list: readonly Licence[], { t }: Words): string {
  const [first] = list
  if (!first) return t('No licence is on record', 'कोई लाइसेंस दर्ज नहीं है')
  const days = Math.abs(first.daysLeft)
  if (first.daysLeft < 0) return t(`${first.title} ran out ${count(days)} ${days === 1 ? 'day' : 'days'} ago`, `${first.title} ${count(days)} दिन पहले खत्म हो गया`)
  if (first.daysLeft <= 60) return t(`${first.title} ends in ${count(days)} ${days === 1 ? 'day' : 'days'}`, `${first.title} ${count(days)} दिन में खत्म होगा`)
  return t(`All ${count(list.length)} licences are in order`, `सभी ${count(list.length)} लाइसेंस ठीक हैं`)
}

const states: Record<Machine['status'], { tone: Tone; en: string; hi: string }> = {
  down: { tone: 'stop', en: 'Out of order', hi: 'बंद है' },
  attention: { tone: 'bay', en: 'Needs attention', hi: 'ध्यान देना है' },
  running: { tone: 'go', en: 'Running', hi: 'चल रही है' },
}

/** What the society has to keep running, and the papers it has to keep valid. */
export function Machines() {
  const api = useApi()
  const base = useBase()
  const w = useWords()
  const { t, pick } = w
  const machines = useQuery(api.assets.list.queryOptions({}))
  const licences = useQuery(api.assets.licences.queryOptions())
  const [all, setAll] = useState(false)
  return (
    <Page wide title={t('Machines and licences', 'मशीनें और लाइसेंस')} back={`${base}/committee`} className="!max-w-6xl">
      <div className="grid items-start gap-7 min-[900px]:grid-cols-2">
        <Section title={machines.data ? machineFinding(machines.data.items, w) : t('Machines', 'मशीनें')}>
          <Await query={machines} isEmpty={(d) => !d.items.length} empty={<div className="card"><Empty compact icon={Engine} title={t('Nothing here yet', 'अभी कुछ नहीं है')}>{t('The office adds lifts, pumps and generators here.', 'ऑफ़िस यहां लिफ्ट, पंप और जनरेटर जोड़ता है।')}</Empty></div>}>
            {(d) => {
              const trouble = d.items.filter((m) => m.status !== 'running')
              const fine = d.items.filter((m) => m.status === 'running')
              const line = (m: Machine) => {
                const s = states[m.status]
                return (
                  <li key={m.id} className="flex items-start gap-3.5 px-4 py-3">
                    <Lamp tone={s.tone} size={11} className="mt-1.5" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-[620] leading-snug">{m.name}</span>
                      {m.status !== 'running' && m.note && <span className="mt-0.5 block t-label">{m.note}</span>}
                      <span className="mt-0.5 block t-small text-ink-2">{[pick(ASSET_KINDS[m.kind]), m.place].filter(Boolean).join(', ')}</span>
                    </span>
                    <span className="shrink-0 pt-0.5 text-right t-small text-ink-2">
                      {m.status === 'running' ? m.nextOn && (m.late ? <span className="font-[620] text-bay-text">{t('Check overdue', 'जांच बाकी')}</span> : t(`Check on ${fmtDate(m.nextOn)}`, `जांच ${fmtDate(m.nextOn)}`)) : <span className={cx('font-[620]', m.status === 'down' ? 'text-stop-text' : 'text-bay-text')}>{pick(s)}</span>}
                    </span>
                  </li>
                )
              }
              return (
                <div className="space-y-4">
                  {trouble.length > 0 && <ul className="card ruled overflow-clip">{trouble.map(line)}</ul>}
                  {fine.length > 0 && (
                    <div className="card overflow-clip">
                      <p className="flex items-center gap-2.5 px-4 py-3 font-[620]"><CheckCircle size={22} weight="fill" className="text-go-text" aria-hidden />{t(`${count(fine.length)} running as they should`, `${count(fine.length)} ठीक चल रही हैं`)}</p>
                      <ul className="ruled border-t border-line">{(all ? fine : fine.slice(0, 4)).map(line)}</ul>
                      {!all && fine.length > 4 && <Button tone="ghost" size="s" full className="rounded-none border-t border-line" onClick={() => setAll(true)}>{t(`Show ${count(fine.length - 4)} more`, `${count(fine.length - 4)} और दिखाएं`)}</Button>}
                    </div>
                  )}
                </div>
              )
            }}
          </Await>
        </Section>
        <Section title={licences.data ? licenceFinding(licences.data.items, w) : t('Licences', 'लाइसेंस')}>
          <Await query={licences} isEmpty={(d) => !d.items.length} empty={<div className="card"><Empty compact icon={Certificate} title={t('No licence is on record', 'कोई लाइसेंस दर्ज नहीं है')}>{t('Fire, lift and pollution papers belong here. Ask the office to add them.', 'आग, लिफ्ट और प्रदूषण के कागज़ यहां होने चाहिए। ऑफ़िस से जोड़ने को कहें।')}</Empty></div>}>
            {(d) => (
              <ul className="card ruled overflow-clip">
                {d.items.map((l) => (
                  <li key={l.id} className="flex items-center gap-3.5 px-4 py-3">
                    <span className="min-w-0 flex-1">
                      <span className="block font-[620] leading-snug">{l.title}</span>
                      <span className="mt-0.5 block t-small text-ink-2">{[l.authority, t(`valid till ${fmtDate(l.expiresOn, { year: true })}`, `${fmtDate(l.expiresOn, { year: true })} तक`)].filter(Boolean).join(', ')}</span>
                    </span>
                    {l.state !== 'ok' && <Status tone={l.state === 'expired' ? 'stop' : 'bay'}>{l.state === 'expired' ? t('Run out', 'खत्म') : t(`${count(l.daysLeft)} days left`, `${count(l.daysLeft)} दिन बाकी`)}</Status>}
                  </li>
                ))}
              </ul>
            )}
          </Await>
        </Section>
      </div>
    </Page>
  )
}
