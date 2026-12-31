import { Plus, ShieldCheck } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { INCIDENT_KINDS, type IncidentKind } from '@shared/security'
import { useMe } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { placeHi } from '@/features/gate/placeWords'
import { useApi, useApiClient, usePages, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useNow, useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { useParam } from '@/lib/nav'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Await, Empty, SkeletonRows } from '@/ui/Feedback'
import { Status } from '@/ui/Lamp'
import { Page } from '@/ui/Page'
import { Photo } from '@/ui/Photo'
import { Rows, Section, Tile } from '@/ui/Surface'
import { IncidentPanel } from './IncidentPanel'
import { KindPad, ReportSheet } from './ReportSheet'
import { first, incidentFace, sayAgain, severityWords } from './words'

export type Incident = Out['security']['incidents']['items'][number]

/** Guards tap what happened and see what became of it. The office sees what is still open first, and closes it. */
export function Incidents() {
  const me = useMe()
  return me.can('incident.manage') || me.can('people.manage') ? <Desk /> : <Post />
}

// ── At the post ──────────────────────────────────────────────────────

function Post() {
  const client = useApiClient()
  const { t } = useWords()
  const [id, setId] = useParam('id')
  const [kind, setKind] = useState<IncidentKind | null>(null)
  const mine = usePages('security', 'incidents', { status: 'all' }, (before) => client.security.incidents.query({ status: 'all', before }), (i) => i.createdAt)
  return (
    <Page title={t('Incidents', 'घटनाएं')} actions={<TopActions />} className="min-[900px]:max-w-4xl">
      <Section title={t('What happened?', 'क्या हुआ?')}>
        <KindPad onPick={setKind} />
      </Section>
      <Await query={mine.query} skeleton={<SkeletonRows rows={3} />} isEmpty={() => !mine.items.length} empty={<p className="px-1 text-ink-2">{t('What you report stays here, with what was done about it.', 'आप जो बताएंगे वह यहां रहेगा, और यह भी कि उस पर क्या हुआ।')}</p>}>
        {() => (
          <Section title={t('What you reported', 'आपने जो बताया')}>
            <IncidentRows list={mine.items} onOpen={setId} mine />
            {mine.more && <Button tone="slab" full className="mt-3" busy={mine.loadingMore} onClick={mine.loadMore}>{t('Show older', 'और पुराने')}</Button>}
          </Section>
        )}
      </Await>
      <ReportSheet kind={kind} onClose={() => setKind(null)} />
      <IncidentPanel id={id} loaded={mine.items} onClose={() => setId(null)} />
    </Page>
  )
}

// ── In the office ────────────────────────────────────────────────────

function Desk() {
  const api = useApi()
  const me = useMe()
  const client = useApiClient()
  const { t } = useWords()
  const wide = useWide()
  const [id, setId] = useParam('id')
  const [ask, setAsk] = useState(false)
  const [kind, setKind] = useState<IncidentKind | null>(null)
  const open = useQuery(api.security.incidents.queryOptions({ status: 'open' }))
  const closed = usePages('security', 'incidents', { status: 'closed' }, (before) => client.security.incidents.query({ status: 'closed', before }), (i) => i.createdAt)
  const first60 = open.data?.items ?? []
  const sorted = [...first60].sort((a, b) => severityWords[a.severity].rank - severityWords[b.severity].rank || b.createdAt.getTime() - a.createdAt.getTime())
  return (
    <Page
      wide
      title={t('Incidents', 'घटनाएं')}
      actions={
        <>
          {/* Head office reads and closes them. Whoever is there writes them down. */}
          {me.can('incident.report') && <Button size={wide ? 'm' : 's'} icon={Plus} onClick={() => setAsk(true)}>{t('Report', 'बताएं')}</Button>}
          <TopActions />
        </>
      }
    >
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-8 gap-y-7 min-[1100px]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <Await query={open} skeleton={<SkeletonRows rows={3} />}>
          {(o) => (
            <Section title={t('Still open', 'अभी खुली')} count={o.items.length || undefined}>
              {o.items.length ? (
                <IncidentRows list={sorted} onOpen={setId} selected={id} />
              ) : (
                <div className="card">
                  <Empty compact icon={ShieldCheck} title={t('Nothing is open', 'कुछ भी खुला नहीं')}>{t('New reports from the gate and the crew show here first.', 'गेट और टीम की नई रिपोर्ट सबसे पहले यहां दिखेंगी।')}</Empty>
                </div>
              )}
            </Section>
          )}
        </Await>
        <Await query={closed.query} skeleton={<SkeletonRows rows={5} />}>
          {() =>
            closed.items.length > 0 && (
              <Section title={t('Closed', 'बंद हुई')}>
                <IncidentRows list={closed.items} onOpen={setId} selected={id} />
                {closed.more && <Button tone="slab" full className="mt-3" busy={closed.loadingMore} onClick={closed.loadMore}>{t('Show older', 'और पुरानी')}</Button>}
              </Section>
            )
          }
        </Await>
      </div>
      <ReportSheet ask={ask} kind={kind} onKind={(k) => { setAsk(false); setKind(k) }} onClose={() => { setAsk(false); setKind(null) }} />
      <IncidentPanel id={id} loaded={[...first60, ...closed.items]} onClose={() => setId(null)} />
    </Page>
  )
}

function IncidentRows({ list, onOpen, mine, selected }: { list: Incident[]; onOpen: (id: string) => void; mine?: boolean; selected?: string | null }) {
  return (
    <Rows>
      <AnimatePresence initial={false}>
        {list.map((i) => (
          <motion.li key={i.id} initial={{ opacity: 0, y: -14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 60, transition: { duration: 0.16 } }} transition={spring.calm}>
            <IncidentRow incident={i} mine={mine} on={selected === i.id} onOpen={() => onOpen(i.id)} />
          </motion.li>
        ))}
      </AnimatePresence>
    </Rows>
  )
}

function IncidentRow({ incident: i, mine, on, onOpen }: { incident: Incident; mine?: boolean; on: boolean; onOpen: () => void }) {
  const { t, pick, ago } = useWords()
  const now = useNow(30_000)
  const s = severityWords[i.severity]
  const isOpen = i.status === 'open'
  const where = [mine ? null : pick(INCIDENT_KINDS[i.kind]), t(i.place, placeHi(i.place))].filter(Boolean).join(', ')
  return (
    <button type="button" onClick={onOpen} className={cx('flex w-full items-start gap-3.5 px-4 py-3.5 text-left transition-colors duration-100 hover:bg-slab/50 active:bg-slab', on && 'bg-enamel-soft hover:bg-enamel-soft')}>
      {i.photoId && isOpen ? <Photo id={i.photoId} alt="" still className="size-14 shrink-0 rounded-xl" /> : <Tile icon={incidentFace[i.kind].icon} tone={isOpen && i.severity === 'high' ? 'stop' : 'off'} size={isOpen ? 56 : 44} />}
      <span className="min-w-0 flex-1">
        <span className={cx('block leading-snug [overflow-wrap:anywhere]', isOpen ? 'text-[1.0625rem] font-[700]' : 'font-[620]')}>{sayAgain(i.title, t)}</span>
        {where && <span className="mt-0.5 block t-label text-ink-2">{where}</span>}
        {isOpen ? (
          <span className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <Status tone={s.tone} live={i.severity === 'high'}>{t(s.en, s.hi)}</Status>
            <span className="t-small text-ink-2">{mine ? ago(i.createdAt, now) : `${first(i.reportedBy)}, ${ago(i.createdAt, now)}`}</span>
          </span>
        ) : (
          <span className="mt-1 block t-small text-ink-2">
            <span className="line-clamp-2 [overflow-wrap:anywhere]">{i.resolution}</span>
            <span className="text-ink-3">{i.closedBy && first(i.closedBy)}{i.closedAt && `, ${ago(i.closedAt, now)}`}</span>
          </span>
        )}
      </span>
    </button>
  )
}
