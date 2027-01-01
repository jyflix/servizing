import { useState } from 'react'
import { WHY_SKIP } from '@shared/upkeepWords'
import { useAct, useApi } from '@/lib/api'
import { Button } from '@/ui/Button'
import { Choice, Input } from '@/ui/Form'
import { Sheet } from '@/ui/Sheet'
import { nameOf, useUpkeepWords } from './words'

/** Leaving one check out. It is allowed, it needs a reason, and the reason stays with the machine. */
export function SkipSheet({ work, onClose, onDone }: { work: { id: string; title: string; asset: string | null; back?: { reason: string } | null } | null; onClose: () => void; onDone?: () => void }) {
  const words = useUpkeepWords()
  const { t } = words
  const [kept, setKept] = useState(work)
  if (work && work !== kept) setKept(work)
  return (
    <Sheet open={Boolean(work)} onClose={onClose} title={t('Why leave it out this time?', 'इस बार क्यों छोड़ें?')} sub={kept ? t(`${nameOf(kept, words)}. The reason stays on record, and the next one comes on its usual day.`, `${nameOf(kept, words)}। कारण दर्ज रहेगा, और अगली जांच अपने दिन पर आएगी।`) : undefined}>
      {kept && <Reasons key={kept.id} id={kept.id} told={kept.back?.reason ?? ''} onDone={() => { onClose(); onDone?.() }} />}
    </Sheet>
  )
}

function Reasons({ id, told, onDone }: { id: string; /** Why somebody could not do it, which is mostly why it is left out as well. */ told: string; onDone: () => void }) {
  const api = useApi()
  const { t, say } = useUpkeepWords()
  const [why, setWhy] = useState(told)
  const skip = useAct(api.assets.skipWork.mutationOptions(), { touch: ['assets', 'society'], feel: 'light', done: t('Left out this time', 'इस बार छोड़ दिया'), onDone })
  const ready = [...(told && !WHY_SKIP.some(([en]) => en === told) ? [{ value: told, label: say(told) }] : []), ...WHY_SKIP.map(([en, hi]) => ({ value: en, label: t(en, hi) }))]
  const known = ready.some((r) => r.value === why)
  return (
    <form className="space-y-4 pb-2" onSubmit={(e) => { e.preventDefault(); if (why.trim() && !skip.busy) void skip.run({ workId: id, reason: why.trim() }) }}>
      <Choice label={t('Reason', 'कारण')} value={known ? why : null} onChange={setWhy} options={ready} />
      <Input value={known ? '' : why} onChange={(e) => setWhy(e.target.value)} maxLength={200} autoComplete="off" placeholder={t('Or write why', 'या कारण लिखें')} aria-label={t('Reason', 'कारण')} />
      <Button type="submit" size="l" full tone="bay" busy={skip.busy} disabled={why.trim().length < 3}>{t('Leave it out this time', 'इस बार छोड़ें')}</Button>
    </form>
  )
}
