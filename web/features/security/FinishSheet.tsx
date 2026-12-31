import { ArrowsClockwise } from '@phosphor-icons/react'
import { useState } from 'react'
import { useWords } from '@/lib/i18n'
import { Button } from '@/ui/Button'
import { Chips, Field, Input } from '@/ui/Form'
import { Sheet } from '@/ui/Sheet'
import { WHY_MISSED } from './words'

/** Ending early is allowed, but never without naming what was left and saying why. */
export function FinishSheet({ open, onClose, left, done, waiting, busy, onRetry, onFinish }: { open: boolean; onClose: () => void; left: string[]; done: number; waiting: number; busy: boolean; onRetry: () => void; onFinish: (reason: string) => void }) {
  const { t } = useWords()
  const [why, setWhy] = useState('')
  const tapped = WHY_MISSED.some(([en]) => en === why)
  const title = !done ? t('No point has been checked yet', 'अभी एक भी पॉइंट नहीं देखा') : left.length === 1 ? t('One point is left', 'एक पॉइंट बाकी है') : t(`${left.length} points are left`, `${left.length} पॉइंट बाकी हैं`)
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      width={460}
      footer={
        waiting ? (
          <Button size="l" full icon={ArrowsClockwise} onClick={onRetry}>
            {t('Send them now', 'अभी भेजें')}
          </Button>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <Button tone="slab" size="l" onClick={onClose}>
              {t('Keep walking', 'चलते रहें')}
            </Button>
            <Button tone="stop" size="l" busy={busy} disabled={why.trim().length < 3} onClick={() => onFinish(why.trim())}>
              {t('End the round', 'गश्त खत्म करें')}
            </Button>
          </div>
        )
      }
    >
      {waiting ? (
        <p className="pb-2 text-lg">{waiting === 1 ? t('One sticker is still on this phone, waiting for a signal. Go where the phone has signal, then end the round.', 'एक स्टिकर अभी इसी फ़ोन में है। जहां नेटवर्क हो वहां जाएं, फिर गश्त खत्म करें।') : t(`${waiting} stickers are still on this phone, waiting for a signal. Go where the phone has signal, then end the round.`, `${waiting} स्टिकर अभी इसी फ़ोन में हैं। जहां नेटवर्क हो वहां जाएं, फिर गश्त खत्म करें।`)}</p>
      ) : (
        <>
          <ul className="space-y-1.5">
            {left.map((name) => (
              <li key={name} className="flex items-center gap-3 text-lg font-[620]">
                <span className="size-3.5 shrink-0 rounded-full shadow-[inset_0_0_0_2.5px_var(--stop-text)]" aria-hidden />
                {name}
              </li>
            ))}
          </ul>
          <Field label={t('Why are you ending now?', 'अभी क्यों खत्म कर रहे हैं?')} className="mt-6" hint={t('Your supervisor will read this.', 'सुपरवाइज़र इसे पढ़ेंगे।')}>
            <Chips className="mb-3" label={t('Why', 'क्यों')} value={why} onChange={(v) => setWhy(why === v ? '' : v)} options={WHY_MISSED.map(([en, hi]) => ({ value: en, label: t(en, hi) }))} />
            <Input value={tapped ? '' : why} onChange={(e) => setWhy(e.target.value)} maxLength={180} placeholder={t('Or write why', 'या कारण लिखें')} autoComplete="off" />
          </Field>
        </>
      )}
    </Sheet>
  )
}
