import { ArrowRight } from '@phosphor-icons/react'
import { useState } from 'react'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { Button } from '@/ui/Button'
import { Input } from '@/ui/Form'
import { ActionBar } from '@/ui/Page'
import type { Given, Shot } from './answers'
import { PilotLamp } from './fittings'
import { WRONG_NUMBER, WRONG_TICK } from './hindi'
import type { Check } from './Question'
import { Snap } from './Snap'
import { useUpkeepWords, withUnit } from './words'

/** Something is not right. The person who comes to mend it needs one word or one picture, so one of the two is asked for. */
export function Wrong({ check, given, shot, onShot, onDone, onBack }: { check: Check; given: Given; shot: Shot | null; onShot: (shot: Shot | null) => void; onDone: (g: Given) => void; onBack: () => void }) {
  const { t, lang, say, range } = useUpkeepWords()
  const [note, setNote] = useState(given.note ?? '')
  const words = check.kind === 'number' ? WRONG_NUMBER : WRONG_TICK
  const tapped = words.find(([en]) => en === note)
  // There is one photo for the whole check. It counts here only when it was taken here.
  const [shown, setShown] = useState(given.shown ?? false)
  const ready = note.trim().length > 1 || (shown && Boolean(shot))
  return (
    <>
      <div className="flex items-start gap-4 pt-2">
        <PilotLamp tone="stop" size={52} className="mt-1" />
        <div className="min-w-0 flex-1">
          <p className="font-[620] leading-snug text-ink-2">{say(check.label)}</p>
          <h2 className="mt-0.5 text-[1.75rem] font-[780] leading-[1.16] [font-stretch:104%]">{check.kind === 'number' ? withUnit(given.value!, check.unit) : t('Not OK', 'ठीक नहीं')}</h2>
          {check.kind === 'number' && <p className="mt-0.5 font-[600] text-stop-text">{t(`It should be ${range(check)}`, `होना चाहिए ${range(check)}`)}</p>}
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-4 pb-2 pt-5">
        <p className="t-heading">{t('What is wrong? One tap is enough.', 'क्या गड़बड़ है? एक दबाना काफ़ी है।')}</p>
        <div className="grid grid-cols-2 gap-2.5" role="group" aria-label={t('What is wrong', 'क्या गड़बड़ है')}>
          {words.map(([en, hi]) => (
            <button key={en} type="button" aria-pressed={note === en} onClick={() => { haptic('tap'); setNote(note === en ? '' : en) }} className={cx('min-h-14 rounded-2xl px-3 py-2 text-left font-[640] leading-tight transition-transform duration-100 active:scale-[0.97]', note === en ? 'bg-ink text-paper' : 'bg-card shadow-[inset_0_0_0_1.5px_var(--slab-2)]')}>
              {t(en, hi)}
            </button>
          ))}
        </div>
        <Input value={tapped ? '' : note} onChange={(e) => setNote(e.target.value)} maxLength={180} lang={lang} autoComplete="off" placeholder={t('Or say it in your words', 'या अपने शब्दों में लिखें')} aria-label={t('What is wrong', 'क्या गड़बड़ है')} />
        <Snap shot={shot} onChange={(s) => { setShown(Boolean(s)); onShot(s) }} prompt={t('Take a photo of it', 'इसकी फ़ोटो लें')} />
      </div>
      <Button tone="ghost" full onClick={onBack}>{check.kind === 'number' ? t('Type it again', 'दोबारा लिखें') : t('No, it is OK', 'नहीं, ठीक है')}</Button>
      <ActionBar className="!pt-3">
        <Button tone="bay" size="xl" full after={ArrowRight} disabled={!ready} onClick={() => onDone({ ...given, note: note.trim(), shown: shown && Boolean(shot) })}>{ready ? t('Next', 'आगे') : t('Tap what is wrong', 'गड़बड़ चुनें')}</Button>
      </ActionBar>
    </>
  )
}
