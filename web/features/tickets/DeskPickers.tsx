import { Buildings, MagnifyingGlass, User, X } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react'
import { CATEGORIES } from '@shared/catalog'
import { fmtPhone } from '@shared/format'
import { rupees } from '@shared/money'
import { OPEN_STATUSES } from '@shared/tickets'
import { useBase } from '@/app/base'
import { useSociety } from '@/app/me'
import { FlatPicker } from '@/features/gate/FlatPicker'
import { useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useSettled } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Await, Empty } from '@/ui/Feedback'
import { Chips, Field, Input, PhoneInput, SearchInput } from '@/ui/Form'
import { Plate } from '@/ui/Plate'
import { Sheet } from '@/ui/Sheet'
import { Row, Rows, Section } from '@/ui/Surface'
import type { Spot } from './DraftSlip'
import { CategoryIcon, categoryIcon, priorityWords, TicketRow } from './face'
import { placeHi, placesFor } from './places'
import type { Problem } from './raise'
import type { Draft } from './RaiseDetails'
import { TowerGrid } from './TowerGrid'

export interface Caller extends Spot {
  unitId?: string
}
type Who = { name: string; phone: string | null }

/** Enter takes the first match, so a flat is three keys and a tap on Enter. */
function useEnter(box: RefObject<HTMLElement | null>, run: () => void) {
  const latest = useRef(run)
  latest.current = run
  useEffect(() => {
    const el = box.current
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || !(e.target instanceof HTMLInputElement)) return
      e.preventDefault()
      latest.current()
    }
    el?.addEventListener('keydown', key)
    return () => el?.removeEventListener('keydown', key)
  }, [box])
}

/** One box for the flat, the name or the number, whichever the caller says first. Shared places wait below it, one letter each. */
export function FindCaller({ onPick }: { onPick: (c: Caller, who?: Who) => void }) {
  const api = useApi()
  const { t } = useWords()
  const society = useSociety()
  const box = useRef<HTMLDivElement>(null)
  const [text, setText] = useState('')
  const [towers, setTowers] = useState(false)
  const query = useSettled(text.trim(), 180)
  const q = useQuery(api.people.search.queryOptions({ query }, { enabled: query.length >= 2 }))
  const amenities = useQuery(api.amenities.list.queryOptions(undefined, { staleTime: 5 * 60_000 }))
  const flats = useQuery(api.gate.flats.queryOptions(undefined, { staleTime: 5 * 60_000 }))
  const groups = useMemo(() => placesFor(flats.data?.map((x) => x.name) ?? [], society.gates, amenities.data ?? []), [flats.data, society.gates, amenities.data])
  const near = query.length >= 2 ? groups.flatMap((g) => g.list.map((p) => p.name)).filter((p) => query.toLowerCase().split(/\s+/).every((w) => p.toLowerCase().includes(w))).slice(0, 5) : []
  const people = q.data?.people.slice(0, 8) ?? []
  const units = (q.data?.flats ?? []).slice(0, 8)
  const main = (u: (typeof units)[number]): Who | undefined => (u.main ? { name: u.main, phone: null } : undefined)
  useEnter(box, () => {
    if (units[0]) onPick({ unitId: units[0].unitId, unit: units[0].unit, place: '' }, main(units[0]))
    else if (people[0]) onPick({ unitId: people[0].unitId, unit: people[0].unit, place: '' }, people[0])
    else if (near[0]) onPick({ place: near[0] })
  })
  const inTowers = groups.slice(0, -1)
  const around = groups[groups.length - 1]
  return (
    <div ref={box} className="space-y-4">
      <div className="flex gap-2.5">
        <SearchInput className="min-w-0 flex-1" autoFocus value={text} onChange={setText} placeholder={t('Flat, name or phone', 'फ्लैट, नाम या फ़ोन')} />
        <Button tone="slab" icon={Buildings} onClick={() => setTowers(true)}>{t('Towers', 'टावर')}</Button>
      </div>
      {query.length >= 2 ? (
        <Await query={q}>
          {() =>
            units.length + people.length + near.length ? (
              <Rows>
                {units.map((u) => <Row key={u.unitId} lead={<Plate label={u.unit} />} title={u.main ?? t('Empty flat', 'खाली फ्लैट')} sub={t(`Tower ${u.tower}`, `टावर ${u.tower}`)} onClick={() => onPick({ unitId: u.unitId, unit: u.unit, place: '' }, main(u))} />)}
                {people.map((p) => <Row key={p.id} lead={<Plate label={p.unit} />} title={p.name} sub={p.phone ? <span className="t-num">{fmtPhone(p.phone)}</span> : undefined} onClick={() => onPick({ unitId: p.unitId, unit: p.unit, place: '' }, p)} />)}
                {near.map((p) => <Row key={p} lead={<Buildings size={26} weight="duotone" className="text-ink-2" aria-hidden />} title={t(p, placeHi(p))} sub={t('Shared area', 'साझा जगह')} onClick={() => onPick({ place: p })} />)}
              </Rows>
            ) : (
              <Empty compact icon={MagnifyingGlass} title={t('Nobody matches', 'कोई नहीं मिला')} action={<Button tone="slab" onClick={() => onPick({ place: text.trim() })}>{t(`Use "${text.trim()}" as the place`, `"${text.trim()}" को जगह मानें`)}</Button>}>{t('Try the flat number, or the last four digits of the phone.', 'फ्लैट नंबर या फ़ोन के आखिरी चार अंक लिखें।')}</Empty>
            )
          }
        </Await>
      ) : (
        <div className="card p-4">
          <h3 className="t-label text-ink-2">{t('Or a shared area', 'या कोई साझा जगह')}</h3>
          {inTowers.length > 0 && (
            <div className="mt-3"><TowerGrid groups={inTowers} onPick={(place) => onPick({ place })} /></div>
          )}
          {around && (
            <ul className="mt-3 flex flex-wrap gap-1.5 border-t border-line pt-3.5">
              {around.list.map((p) => <li key={p.name}><button type="button" onClick={() => onPick({ place: p.name })} className="flex min-h-11 items-center gap-2 rounded-xl bg-slab px-3.5 font-[600] transition-transform duration-100 hover:bg-slab-2 active:scale-95"><p.icon size={18} weight="duotone" className="text-ink-2" aria-hidden />{t(p.en, p.hi)}</button></li>)}
            </ul>
          )}
        </div>
      )}
      <Sheet open={towers} onClose={() => setTowers(false)} title={t('Which flat?', 'कौन सा फ्लैट?')} width={640}>
        <div className="pb-2"><FlatPicker picked={[]} onPick={(f) => { setTowers(false); onPick({ unitId: f.id, unit: f.label, place: '' }, f.names[0] ? { name: f.names[0], phone: null } : undefined) }} /></div>
      </Sheet>
    </div>
  )
}

/** Who was chosen, who the crew should ring, and what this flat already has open, so nobody raises it twice. */
export function Chosen({ caller, draft, onDraft, onClear }: { caller: Caller; draft: Draft; onDraft: Dispatch<SetStateAction<Draft>>; onClear: () => void }) {
  const api = useApi()
  const base = useBase()
  const { t } = useWords()
  const [edit, setEdit] = useState(false)
  // A dark staircase is reported by everybody who walks up it. Whoever takes the fifth call should see the first.
  const about = caller.unitId ? { unitId: caller.unitId } : { search: caller.place.slice(0, 60) }
  const open = useQuery(api.tickets.list.queryOptions({ ...about, status: [...OPEN_STATUSES, 'resolved'] }, { enabled: Boolean(caller.unitId || caller.place) }))
  const flat = useQuery(api.people.flat.queryOptions({ unitId: caller.unitId ?? '' }, { enabled: Boolean(caller.unitId) }))
  const phone = draft.phone || flat.data?.people.find((p) => p.name === draft.name)?.phone || flat.data?.homePhone || ''
  const known = (open.data?.items ?? []).filter((x) => caller.unitId || (!x.unit && x.place.toLowerCase() === caller.place.toLowerCase()))
  const spot = caller.unit ?? caller.place
  const spotHi = caller.unit ?? placeHi(caller.place)
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={spring.base} className="space-y-3">
      <div className="card @container p-4">
        <div className="flex items-center gap-3 @min-[26rem]:gap-4">
          {caller.unit ? <Plate label={caller.unit} size="l" /> : <Buildings size={34} weight="duotone" className="text-ink-2" aria-hidden />}
          <div className="min-w-0 flex-1">
            <p className="truncate font-[660]">{caller.unit ? draft.name || t('Nobody lives here', 'यहां कोई नहीं रहता') : t(caller.place, placeHi(caller.place))}</p>
            {phone && <p className="text-ink-2 t-label t-num">{fmtPhone(phone)}</p>}
          </div>
          {caller.unit && !edit && <Button size="s" tone="ghost" icon={User} title={t('Someone else', 'कोई और')} className="@max-[26rem]:!gap-0 @max-[26rem]:!px-3" onClick={() => setEdit(true)}><span className="@max-[26rem]:sr-only">{t('Someone else', 'कोई और')}</span></Button>}
          <button type="button" onClick={onClear} aria-label={t('Choose again', 'दोबारा चुनें')} className="grid size-11 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-slab"><X size={20} weight="bold" aria-hidden /></button>
        </div>
        {edit && (
          <div className="mt-4 grid gap-3 border-t border-line pt-4 min-[560px]:grid-cols-2">
            <Field label={t('Who to call', 'किसे फ़ोन करें')}><Input value={draft.name} onChange={(e) => onDraft((d) => ({ ...d, name: e.target.value }))} maxLength={80} autoComplete="off" /></Field>
            <Field label={t('Mobile', 'मोबाइल')}><PhoneInput value={draft.phone} onChange={(e) => onDraft((d) => ({ ...d, phone: e.target.value }))} autoComplete="off" /></Field>
          </div>
        )}
      </div>
      {known.length > 0 && (
        <div>
          <p className="mb-1.5 px-1 text-bay-text t-label">{known.length === 1 ? t(`${spot} already has one open`, `${spotHi} की एक शिकायत पहले से खुली है`) : t(`${spot} already has ${known.length} open`, `${spotHi} की ${known.length} शिकायतें पहले से खुली हैं`)}</p>
          <Rows>{known.slice(0, 4).map((x) => <TicketRow key={x.id} ticket={x} to={`${base}/complaints/${x.id}`} />)}</Rows>
        </div>
      )}
    </motion.div>
  )
}

const everything: (Problem & { words: string })[] = CATEGORIES.flatMap((category) => category.subs.map((sub) => ({ category, sub, words: `${sub.en} ${sub.hi} ${category.en} ${category.hi}`.toLowerCase() })))

/** Type "tap" or "fan" and it is there. Or open a kind and look. */
export function FindProblem({ home, value, onPick }: { home: boolean; value: Problem | null; onPick: (p: Problem | null) => void }) {
  const { t } = useWords()
  const box = useRef<HTMLDivElement>(null)
  const [text, setText] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const fits = everything.filter((x) => (home ? x.category.where !== 'common' : x.category.where !== 'home'))
  const typed = text.trim().toLowerCase()
  const shown = typed ? fits.filter((x) => typed.split(/\s+/).every((w) => x.words.includes(w))).slice(0, 8) : open ? fits.filter((x) => x.category.id === open) : []
  const kinds = [...new Set(fits.map((x) => x.category))]
  useEnter(box, () => {
    if (typed && shown[0]) onPick(shown[0])
  })
  return (
    <Section title={t('What is wrong?', 'क्या दिक्कत है?')}>
      <div ref={box}>
        {value ? (
          <div className="card flex items-center gap-4 p-4">
            <CategoryIcon id={value.category.id} size={32} className="shrink-0 text-enamel-text" />
            <p className="min-w-0 flex-1 leading-snug"><span className="block font-[660]">{t(value.sub.en, value.sub.hi)}</span><span className="text-ink-2 t-label">{t(value.category.en, value.category.hi)}</span></p>
            <button type="button" onClick={() => { setText(''); onPick(null) }} aria-label={t('Choose again', 'दोबारा चुनें')} className="grid size-11 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-slab"><X size={20} weight="bold" aria-hidden /></button>
          </div>
        ) : (
          <div className="space-y-3">
            <SearchInput autoFocus value={text} onChange={setText} placeholder={t('Tap, fan, lift, seepage', 'नल, पंखा, लिफ्ट, सीलन')} />
            {!typed && <Chips label={t('Kind of problem', 'किस तरह की')} value={open} onChange={(v) => setOpen(open === v ? null : v)} options={kinds.map((c) => ({ value: c.id, label: t(c.en, c.hi), icon: categoryIcon(c.id) }))} />}
            {shown.length > 0 && (
              <Rows>
                {shown.map((x) => (
                  <Row
                    key={`${x.category.id}.${x.sub.id}`}
                    lead={<CategoryIcon id={x.category.id} size={26} className={x.sub.priority === 'emergency' ? 'text-stop-text' : 'text-ink-2'} />}
                    title={t(x.sub.en, x.sub.hi)}
                    sub={typed ? t(x.category.en, x.category.hi) : undefined}
                    end={x.sub.priority === 'emergency' || x.sub.priority === 'high' ? <span className={cx('t-label', x.sub.priority === 'emergency' ? 'text-stop-text' : 'text-bay-text')}>{t(priorityWords[x.sub.priority].en, priorityWords[x.sub.priority].hi)}</span> : home && x.sub.labourPaise ? <span className="text-ink-2 t-label t-num">{rupees(x.sub.labourPaise)}</span> : undefined}
                    onClick={() => onPick(x)}
                  />
                ))}
              </Rows>
            )}
            {typed && !shown.length && <Empty compact icon={MagnifyingGlass} title={t('No such problem in the list', 'सूची में ऐसी दिक्कत नहीं')} action={<Button tone="slab" onClick={() => onPick(fits.find((x) => x.category.id === 'other' && x.sub.id === 'other')!)}>{t('Write it as something else', 'कुछ और में लिखें')}</Button>} />}
          </div>
        )}
      </div>
    </Section>
  )
}
