import { ArrowRight } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { useMe } from '@/app/me'
import { useAct, useApi, type Out } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { spring } from '@/motion/tokens'
import { Avatar } from '@/ui/Avatar'
import { Button } from '@/ui/Button'
import { Chips, Field, Input } from '@/ui/Form'
import { CodeInput } from '@/ui/Keypad'
import { Sheet } from '@/ui/Sheet'
import { PoliceCheck } from './helperBits'
import type { MyHelper } from './MyHelpers'
import { first, helperWords } from './words'

type Linked = Out['helpers']['link']
/** A helper who is on the list already, whose usual time changes. */
type Known = Pick<MyHelper, 'helperId' | 'name' | 'unitId' | 'usualAt'>

/** Six digits from the card, and the time they usually come. With `known`, a new time for somebody on the list: the card proves again who it is. */
export function AddHelper({ open, onClose, known }: { open: boolean; onClose: () => void; known?: Known }) {
  const { t } = useWords()
  const [made, setMade] = useState<Linked | null>(null)
  const close = () => {
    onClose()
    setTimeout(() => setMade(null), 300)
  }
  return (
    <Sheet open={open} onClose={close} title={made ? t('On your list', 'सूची में जुड़ गए') : known ? t(`When does ${first(known.name)} usually come?`, `${first(known.name)} आमतौर पर कब आते हैं?`) : t('Add a helper', 'सहायक जोड़ें')} sub={made ? undefined : known ? t('Type the code on their card once more, so we know it is them.', 'कार्ड का कोड एक बार और लिखें, ताकि पक्का हो कि वही हैं।') : t('Ask them for the card the guard gave them.', 'उनसे गार्ड का दिया कार्ड मांगें।')} width={440}>
      <AnimatePresence mode="wait" initial={false}>
        {made ? (
          <motion.div key="made" initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={spring.lively} className="pb-2">
            <div className="flex items-center gap-4">
              <Avatar name={made.name} photoId={made.photoId} size={76} />
              <div className="min-w-0">
                <p className="t-title [overflow-wrap:anywhere]">{made.name}</p>
                <p className="mt-1 t-label text-ink-2">{t(helperWords[made.kind].en, helperWords[made.kind].hi)}</p>
              </div>
            </div>
            <PoliceCheck on={made.verifiedOn} className="mt-4 t-label" />
            <p className="mt-4 text-ink-2">{t('You get a note when they come in at the gate, and their days are counted here.', 'गेट पर आते ही आपको सूचना मिलेगी, और उनके दिन यहां गिने जाएंगे।')}</p>
            <Button size="l" full className="mt-6" onClick={close}>{t('Done', 'ठीक है')}</Button>
          </motion.div>
        ) : (
          <motion.div key="form" exit={{ opacity: 0, transition: { duration: 0.1 } }}>
            <LinkForm onMade={known ? onClose : setMade} known={known} />
          </motion.div>
        )}
      </AnimatePresence>
    </Sheet>
  )
}

function LinkForm({ onMade, known }: { onMade: (h: Linked) => void; known?: Known }) {
  const api = useApi()
  const me = useMe()
  const { t } = useWords()
  const homes = me.homes.filter((h) => h.status === 'active' && h.livesHere)
  const [unitId, setUnitId] = useState(known?.unitId ?? homes[0]?.unitId ?? '')
  const [code, setCode] = useState('')
  const [usualAt, setUsualAt] = useState(known?.usualAt ?? '')
  const [shake, setShake] = useState(0)
  const link = useAct(api.helpers.link.mutationOptions(), {
    touch: ['helpers'], feel: 'yes', quiet: true, onDone: onMade,
    // Somebody else's card changes somebody else's time. Better said than found out later.
    done: (h) => (!known ? null : h.helperId === known.helperId ? t('The new time is saved', 'नया समय सेव हो गया') : t(`That card belongs to ${h.name}, so their time was changed`, `यह कार्ड ${h.name} का है, इसलिए उनका समय बदला गया`)),
  })
  const send = async () => {
    const ok = await link.run({ unitId, code, ...(usualAt || known ? { usualAt } : {}) })
    if (!ok) setShake((n) => n + 1)
  }
  const when = <Field label={known ? t('They come at', 'आने का समय') : t('Usually comes at', 'आमतौर पर कब आते हैं')} hint={t('You can leave this empty.', 'इसे खाली छोड़ सकते हैं।')}><Input type="time" value={usualAt} onChange={(e) => setUsualAt(e.target.value)} /></Field>
  return (
    <form className="space-y-6 pb-2" onSubmit={(e) => { e.preventDefault(); if (code.length === 6) void send() }}>
      {known && when}
      <CodeInput label={t('Code on their card', 'कार्ड का कोड')} length={6} value={code} onChange={(v) => { setCode(v); link.reset() }} shake={shake} error={link.error} autoFocus={!known} />
      {!known && homes.length > 1 && <Field label={t('Which flat', 'कौन सा फ्लैट')}><Chips label={t('Which flat', 'कौन सा फ्लैट')} value={unitId} onChange={setUnitId} options={homes.map((h) => ({ value: h.unitId, label: h.label }))} /></Field>}
      {!known && when}
      <Button type="submit" size="l" full after={known ? undefined : ArrowRight} busy={link.busy} disabled={code.length !== 6 || !unitId}>{known ? t('Save the time', 'समय सेव करें') : t('Add to my list', 'मेरी सूची में जोड़ें')}</Button>
      {!known && <p className="t-small text-ink-3">{t('No card yet? Send them to the main gate with an ID. The guard registers them in two minutes.', 'कार्ड नहीं है? उन्हें पहचान पत्र के साथ मेन गेट भेजें। गार्ड दो मिनट में रजिस्टर कर देगा।')}</p>}
    </form>
  )
}
