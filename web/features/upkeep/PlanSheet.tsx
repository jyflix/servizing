import { CaretRight, ListChecks, PauseCircle, PlayCircle } from '@phosphor-icons/react'
import { useQueryClient } from '@tanstack/react-query'
import { useMemo, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { SKILLS, type Skill } from '@shared/catalog'
import { addDays, istDay } from '@shared/time'
import { ASSET_KINDS } from '@shared/upkeep'
import { useBase } from '@/app/base'
import { useKeptFields } from '@/features/people/fields'
import { type In, useAct, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { goto } from '@/lib/nav'
import { Button } from '@/ui/Button'
import { Skeleton } from '@/ui/Feedback'
import { Field, Input, Select } from '@/ui/Form'
import { Confirm, Sheet } from '@/ui/Sheet'
import { asLines, ChecklistEditor, type LineDraft } from './ChecklistEditor'
import { useRegister } from './known'
import { MachinePicture } from './machineArt'
import { SheetFoot } from './SheetFoot'
import { forTowers, STARTERS, type Starter } from './starters'
import { KINDS, often, RHYTHMS, SKILL_LIST, useUpkeepWords, type Detail, type Machine, type Plan } from './words'
import { WhoPicker } from './WhoPicker'

/** What the sheet is opened for: a plan there is, or a new one for a machine, for a round, or for something still to be chosen. */
export type PlanAsk = { plan: Plan } | { plan: null; assetId?: string | null }

export function PlanSheet({ ask, onClose }: { ask: PlanAsk | null; onClose: () => void }) {
  const { t } = useUpkeepWords()
  const [kept, setKept] = useState<{ ask: PlanAsk; n: number } | null>(null)
  if (ask && ask !== kept?.ask) setKept({ ask, n: (kept?.n ?? 0) + 1 })
  const { query, machines } = useRegister({ enabled: Boolean(ask) })
  return (
    <Sheet careful={Boolean(kept?.ask.plan)} open={Boolean(ask)} onClose={onClose} kind="side" width={600} title={kept?.ask.plan ? t('Change the plan', 'प्लान बदलें') : t('Plan a check', 'जांच का प्लान')}>
      {kept && (query.data ? <Form key={kept.n} ask={kept.ask} machines={machines} onDone={onClose} /> : <div className="space-y-4"><Skeleton className="h-14" /><Skeleton className="h-40" /></div>)}
    </Sheet>
  )
}

function Form({ ask, machines, onDone }: { ask: PlanAsk; machines: Machine[]; onDone: () => void }) {
  const { plan } = ask
  const words = useUpkeepWords()
  const { t, say, date, name, place } = words
  const api = useApi()
  const { pathname } = useLocation()
  const base = useBase()
  const today = istDay()
  const first = plan ? plan.assetId : ask.plan === null ? ask.assetId : undefined
  const f = useKeptFields(`plan-${plan?.id ?? `new-${first ?? ''}`}`, {
    /** A machine, `round` for a walk without one, or nothing chosen yet. */
    about: first === undefined ? '' : (first ?? 'round'),
    title: plan?.title ?? '',
    days: plan?.everyDays ?? 30,
    skill: (plan?.skill as Skill | undefined) ?? ('multi_skill' as Skill),
    who: (plan?.assigneeId ?? null) as string | null,
    next: plan ? (plan.active || plan.nextOn >= today ? plan.nextOn : today) : addDays(today, 1),
    lines: useMemo<LineDraft[]>(() => asLines(plan?.checklist ?? []), [plan]),
  }, plan !== null)
  const { about, title, days, skill, who, next, lines } = f.v
  const [stop, setStop] = useState(false)
  const machine = machines.find((m) => m.id === about)
  const itsPage = `${base}/equipment/${about}`
  const towers = useMemo(() => [...new Set(machines.flatMap((m) => /\bTower (\w+)/.exec(m.place)?.[1] ?? []))], [machines])
  const ready = about ? STARTERS[about === 'round' ? 'round' : (machine?.kind ?? 'other')] : []
  const queryClient = useQueryClient()
  // Written into what is on the page at once: opened again before the refresh is here, it must not show, and then save, the plan as it was.
  const keep = (now: In['assets']['savePlan']) => {
    const put = <P extends { id: string }>(p: P): P => (p.id === now.id ? { ...p, ...now, id: p.id } : p)
    queryClient.setQueriesData<{ items: Plan[] }>({ queryKey: [['assets', 'plans']] }, (d) => d && { ...d, items: d.items.map(put) })
    queryClient.setQueriesData<Detail>({ queryKey: [['assets', 'get']] }, (d) => d && { ...d, plans: d.plans.map(put) })
  }
  const save = useAct(api.assets.savePlan.mutationOptions(), { touch: ['assets', 'society'], feel: 'yes', done: (_, input) => (input.active === false ? t('Stopped. Nothing more comes up for it.', 'रोक दिया। अब कोई जांच नहीं आएगी।') : plan ? t('Saved', 'सेव हो गया') : t(`Planned. The first one is on ${date(input.nextOn)}.`, `प्लान बन गया। पहली जांच ${date(input.nextOn)} को।`)), onDone: (_, input) => { keep(input); f.sent(); onDone() } })

  const take = (s: Starter) => {
    const its = forTowers(s, towers)
    f.set('title', its.title)
    f.set('days', its.days)
    f.set('skill', its.skill)
    f.set('who', null)
    f.set('lines', asLines(its.checks))
  }
  const send = () => void (save.busy || save.run({ id: plan?.id, assetId: about === 'round' ? null : about, title: title.trim(), everyDays: days, skill, checklist: lines.map((l) => ({ id: l.id, label: l.label.trim(), kind: l.kind, unit: l.unit, min: l.min, max: l.max })), assigneeId: who, nextOn: next, active: true }))
  // Stopping leaves the plan as it was saved, whatever has been typed above in the meantime.
  const end = () => void (save.busy || !plan || save.run({ id: plan.id, assetId: plan.assetId, title: plan.title, everyDays: plan.everyDays, skill: plan.skill as Skill, checklist: plan.checklist, assigneeId: plan.assigneeId, nextOn: plan.nextOn, active: false }))
  const bad = lines.some((l) => l.min !== undefined && l.max !== undefined && l.min > l.max)
  const missing = !about ? t('Choose the machine', 'मशीन चुनें') : !title.trim() ? t('Say what has to be done', 'क्या करना है, लिखें') : !lines.length ? t('Add something to check', 'जांच की लाइन जोड़ें') : lines.some((l) => !l.label.trim()) ? t('One line is still empty', 'एक लाइन खाली है') : bad ? t('A lowest is above its highest', 'एक रेंज उल्टी है') : next < today && !(plan?.active && next === plan.nextOn) ? t('That day has gone by', 'यह तारीख निकल चुकी है') : null
  const custom = !RHYTHMS.some((r) => r.days === days)
  const chip = (on: boolean) => cx('min-h-11 rounded-full px-4 t-label transition-colors duration-100', on ? 'bg-ink text-paper' : 'bg-card shadow-[inset_0_0_0_1.5px_var(--slab-2)] hover:bg-slab')

  return (
    <form className="space-y-6 pb-2" onSubmit={(e) => { e.preventDefault(); if (!missing && days) send() }}>
      {first !== undefined && machine ? (
        <About to={pathname === itsPage ? null : itsPage}>
          <MachinePicture kind={machine.kind} height={48} className="shrink-0" />
          <span className="min-w-0 flex-1"><span className="block t-heading">{name(machine.name)}</span><span className="block text-ink-2 t-label">{place(machine.place)}</span></span>
        </About>
      ) : (
        <Field label={t('For which machine?', 'किस मशीन के लिए?')}>
          <Select value={about} onChange={(e) => f.set('about', e.target.value)}>
            <option value="" disabled>{t('Choose', 'चुनें')}</option>
            <option value="round">{t('None, it is a round of the place', 'कोई नहीं, यह राउंड है')}</option>
            {KINDS.filter((k) => machines.some((m) => m.kind === k)).map((k) => (
              <optgroup key={k} label={ASSET_KINDS[k][words.lang]}>
                {machines.filter((m) => m.kind === k).map((m) => <option key={m.id} value={m.id}>{name(m.name)}{m.place && `, ${place(m.place)}`}</option>)}
              </optgroup>
            ))}
          </Select>
        </Field>
      )}
      {!plan && ready.length > 0 && !lines.length && (
        <section>
          <p className="mb-2 t-label">{t('Start from a ready list', 'तैयार सूची से शुरू करें')}</p>
          <ul className="space-y-2">
            {ready.map((s) => (
              <li key={s.title}>
                <button type="button" onClick={() => take(s)} className="flex min-h-16 w-full items-center gap-3.5 rounded-control bg-enamel-soft px-4 py-3 text-left text-enamel-text transition-transform duration-100 active:scale-[0.985]">
                  <ListChecks size={26} weight="duotone" className="shrink-0" aria-hidden />
                  <span className="min-w-0"><span className="block font-[680] leading-snug">{say(s.title)}</span><span className="block t-label">{often(s.days, t)}, {t(`${s.checks.length} things to check`, `${s.checks.length} चीज़ें`)}</span></span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {(plan || about) && (
        <>
          <Field label={t('What has to be done', 'क्या करना है')}><Input value={title} onChange={(e) => f.set('title', e.target.value)} maxLength={80} autoComplete="off" placeholder={about === 'round' ? 'Leak round' : 'Monthly service'} /></Field>
          <div className="space-y-3">
            <p className="t-label">{t('How often', 'कितने दिन में')}</p>
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('How often', 'कितने दिन में')}>
              {RHYTHMS.map((r) => <button key={r.days} type="button" aria-pressed={days === r.days} onClick={() => f.set('days', r.days)} className={chip(days === r.days)}>{t(r.en, r.hi)}</button>)}
              <label className={cx('flex items-center gap-1.5 !pr-2', chip(custom))}>
                {t('Every', 'हर')}
                <input inputMode="numeric" value={custom ? String(days || '') : ''} onChange={(e) => f.set('days', Math.min(3650, Number(e.target.value.replace(/\D/g, '')) || 0))} aria-label={t('Days between two checks', 'दो जांच के बीच के दिन')} className="w-12 rounded-lg bg-slab px-1.5 py-1 text-center text-ink outline-none t-num focus:shadow-[inset_0_0_0_2px_var(--enamel-text)]" />
                {t('days', 'दिन')}
              </label>
            </div>
          </div>
          <Field label={plan?.active ? t('Next one on', 'अगली कब') : t('First one on', 'पहली कब')} hint={days > 0 ? t(`${date(next)}, then ${often(days, t).toLowerCase()}. It comes up for the crew a week before.`, `${date(next)}, फिर ${often(days, t)}। एक हफ़्ता पहले टीम को दिखेगी।`) : undefined}>
            <Input type="date" value={next} min={plan?.late ? plan.nextOn : today} onChange={(e) => e.target.value && f.set('next', e.target.value)} />
          </Field>
          <div className="space-y-3">
            <Field label={t('Which trade it needs', 'किसका काम है')}><Select value={skill} onChange={(e) => { f.set('skill', e.target.value as Skill); f.set('who', null) }}>{SKILL_LIST.map((s) => <option key={s} value={s}>{SKILLS[s][words.lang]}</option>)}</Select></Field>
            <div><p className="mb-1.5 t-label">{t('Who it is given to', 'किसे दी जाए')}</p><WhoPicker key={skill} skill={skill} value={who} onChange={(id) => f.set('who', id)} /></div>
          </div>
          <div>
            <p className="mb-1.5 flex items-baseline justify-between t-label"><span>{t('What to check, in the order of the walk', 'क्या-क्या देखना है, इसी क्रम में')}</span><span className="text-ink-3 t-num">{lines.length}</span></p>
            <ChecklistEditor lines={lines} onChange={(l) => f.set('lines', l)} />
          </div>
        </>
      )}
      <SheetFoot>
        {plan?.active && <Button type="button" size="l" tone="slab" icon={PauseCircle} onClick={() => setStop(true)}>{t('Stop', 'रोकें')}</Button>}
        <Button type="submit" size="l" full tone={missing || !days ? 'slab' : 'enamel'} icon={plan && !plan.active ? PlayCircle : undefined} busy={save.busy} disabled={Boolean(missing) || !days}>{missing ?? (!plan ? t('Plan it', 'प्लान बनाएं') : plan.active ? t('Save', 'सेव करें') : t('Start it again', 'फिर शुरू करें'))}</Button>
      </SheetFoot>
      <Confirm open={stop} onClose={() => setStop(false)} title={t('Stop this plan?', 'यह प्लान रोकें?')} body={t('Nothing more comes up for it, and the one that is waiting goes. What was done stays on record, and you can start it again at any time.', 'इसकी कोई नई जांच नहीं आएगी। पुराना रिकॉर्ड रहेगा और इसे कभी भी फिर शुरू कर सकते हैं।')} yes={t('Stop it', 'रोक दें')} busy={save.busy} onYes={end} />
    </form>
  )
}

/** The machine it is about. It leads to that machine, unless that is the page we are on. */
function About({ to, children }: { to: string | null; children: ReactNode }) {
  const look = 'flex items-center gap-4 rounded-card bg-slab/70 px-4 py-3'
  if (!to) return <div className={look}>{children}</div>
  return (
    <Link to={to} viewTransition onClick={() => goto('push')} className={cx(look, 'transition-colors hover:bg-slab')}>
      {children}
      <CaretRight size={16} weight="bold" className="shrink-0 text-ink-3" aria-hidden />
    </Link>
  )
}
