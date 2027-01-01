import { Car, House, MagnifyingGlass, SignOut, UsersThree } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { fmtVehicle } from '@shared/format'
import { TopActions } from '@/app/Shell'
import { kindFace, visitorName } from '@/features/gate/words'
import { useAct, useApi, type Out } from '@/lib/api'
import { useNow, useSettled } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Await, Empty } from '@/ui/Feedback'
import { SearchInput } from '@/ui/Form'
import { Status } from '@/ui/Lamp'
import { Page } from '@/ui/Page'
import { Plate } from '@/ui/Plate'
import { Segmented } from '@/ui/Segmented'
import { Row, Rows, Section, Tile } from '@/ui/Surface'

/** Who is still inside, longest first, and whose car is that. */
export function Inside() {
  const { t } = useWords()
  const [tab, setTab] = useState<'people' | 'cars'>('people')
  return (
    <Page title={t('Inside', 'अंदर')} actions={<TopActions />}>
      <Segmented label={t('Show', 'दिखाएं')} value={tab} onChange={setTab} options={[{ value: 'people', label: t('Visitors', 'विज़िटर') }, { value: 'cars', label: t('Find a vehicle', 'गाड़ी खोजें') }]} />
      {tab === 'people' ? <People /> : <Cars />}
    </Page>
  )
}

type Inside = Out['gate']['board']['inside'][number]

function People() {
  const api = useApi()
  const { t, length } = useWords()
  const now = useNow(30_000)
  const [search, setSearch] = useState('')
  const q = useQuery(api.gate.board.queryOptions(undefined, { staleTime: 0 }))
  const out = useAct(api.gate.checkOut.mutationOptions(), { touch: ['gate'], feel: 'light' })
  const [going, setGoing] = useState<string | null>(null)
  const card = (v: Inside) => {
    const face = kindFace[v.kind]
    const child = v.kind === 'child_exit'
    return (
      <motion.li key={v.id} layout exit={{ x: -80, opacity: 0, transition: { duration: 0.18 } }} transition={spring.calm} className="card flex items-center gap-3 p-3.5">
        <Tile icon={face.icon} tone={v.overstay ? 'stop' : 'off'} size={46} />
        <div className="min-w-0 flex-1">
          <p className="text-lg font-[680] leading-tight [overflow-wrap:anywhere]">{visitorName(v)}</p>
          <p className="mt-1.5 flex flex-wrap items-center gap-2 t-small text-ink-2"><Plate label={v.unit} size="s" />{v.enteredAt && <span className="t-num">{length(now - v.enteredAt.getTime())}</span>}{v.vehicleNo && <span>{fmtVehicle(v.vehicleNo)}</span>}</p>
          {v.overstay && <Status tone="stop" className="mt-2">{t('Longer than usual', 'ज़्यादा देर हो गई')}</Status>}
        </div>
        <Button tone="slab" icon={child ? House : SignOut} busy={out.busy && going === v.id} onClick={() => { setGoing(v.id); void out.run({ visitId: v.id }) }}>{child ? t('Back', 'वापस') : t('Out', 'बाहर')}</Button>
      </motion.li>
    )
  }
  return (
    <Await query={q} isEmpty={(b) => !b.inside.length} empty={<Empty icon={UsersThree} title={t('No visitors inside', 'अंदर कोई विज़िटर नहीं')}>{t('People you let in stay on this list until they leave.', 'अंदर आए लोग जाने तक यहां दिखेंगे।')}</Empty>}>
      {(b) => {
        const s = search.trim().toLowerCase().replace(/[\s-]/g, '')
        const list = b.inside.filter((v) => !s || [v.name, v.company, v.unit, v.vehicleNo].some((x) => x.toLowerCase().replace(/[\s-]/g, '').includes(s)))
        // A child who was let out alone is the other way round: on this list until they are back.
        const children = list.filter((v) => v.kind === 'child_exit')
        return (
          <div className="space-y-4">
            <SearchInput value={search} onChange={setSearch} placeholder={t('Name, flat or vehicle', 'नाम, फ्लैट या गाड़ी')} />
            <ul className="space-y-2.5">
              <AnimatePresence initial={false} mode="popLayout">{list.filter((v) => v.kind !== 'child_exit').map(card)}</AnimatePresence>
            </ul>
            {children.length > 0 && (
              <Section title={t('Children who went out', 'बाहर गए बच्चे')} count={children.length}>
                <ul className="space-y-2.5">
                  <AnimatePresence initial={false} mode="popLayout">{children.map(card)}</AnimatePresence>
                </ul>
              </Section>
            )}
            {!list.length && <Empty compact icon={MagnifyingGlass} title={t('Nobody matches', 'कोई नहीं मिला')} />}
          </div>
        )
      }}
    </Await>
  )
}

function Cars() {
  const api = useApi()
  const { t } = useWords()
  const [text, setText] = useState('')
  const query = useSettled(text.trim(), 200)
  const q = useQuery(api.gate.findVehicle.queryOptions({ query }, { enabled: query.length >= 2 }))
  return (
    <div className="space-y-4">
      <SearchInput value={text} onChange={setText} placeholder={t('Last four digits', 'आखिरी चार अंक')} autoFocus />
      {query.length < 2 ? (
        <Empty compact icon={Car} title={t('Whose car is it?', 'किसकी गाड़ी है?')}>{t('Type any part of the number plate.', 'नंबर प्लेट का कोई भी हिस्सा लिखें।')}</Empty>
      ) : (
        <Await query={q} empty={<Empty compact icon={MagnifyingGlass} title={t('Not a resident’s vehicle', 'किसी निवासी की गाड़ी नहीं')} />}>
          {(list) => <Rows>{list.map((v) => <Row key={v.id} lead={<Tile icon={Car} />} title={<span className="text-lg t-num">{fmtVehicle(v.number)}</span>} sub={[v.colour, v.model, v.slot && t(`Slot ${v.slot}`, `स्लॉट ${v.slot}`)].filter(Boolean).join(' · ')} end={<Plate label={v.unit} />} />)}</Rows>}
        </Await>
      )}
    </div>
  )
}
