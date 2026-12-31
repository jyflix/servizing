import { CheckCircle, PaperPlaneRight, PencilSimple, WarningCircle } from '@phosphor-icons/react'
import { useState } from 'react'
import { Button } from '@/ui/Button'
import { Field, Textarea } from '@/ui/Form'
import { ActionBar } from '@/ui/Page'
import { markOf, type Answers } from './answers'
import { Snap, Thumb } from './Snap'
import { useUpkeepWords, withUnit, type Order } from './words'

/** The end of the walk around the machine: what was found, a photo, and off it goes. */
export function HandIn({ order: w, answers, set, onTake, onDrop, onOpen, onSend }: { order: Order; answers: Answers; set: (change: Partial<Answers>) => void; onTake: (file: Blob) => Promise<void>; onDrop: () => void; onOpen: (id: string) => void; onSend: () => Promise<void> }) {
  const { t, lang, say } = useUpkeepWords()
  const [busy, setBusy] = useState(false)
  const wrong = w.checks.filter((c) => markOf(c, answers.given[c.id]) === 'wrong')
  const send = () => {
    if (busy) return
    setBusy(true)
    void onSend().finally(() => setBusy(false))
  }
  return (
    <>
      <div className="flex-1 space-y-5 pt-2">
        <div className="flex items-start gap-3.5">
          {wrong.length ? <WarningCircle size={44} weight="fill" className="shrink-0 text-stop" aria-hidden /> : <CheckCircle size={44} weight="fill" className="shrink-0 text-go" aria-hidden />}
          <div className="min-w-0 pt-0.5">
            <h2 className="text-[1.75rem] font-[780] leading-[1.16] [font-stretch:104%]">{!wrong.length ? t('Everything is OK', 'सब ठीक है') : wrong.length === 1 ? t('One thing is not right', 'एक चीज़ ठीक नहीं') : t(`${wrong.length} things are not right`, `${wrong.length} चीज़ें ठीक नहीं`)}</h2>
            <p className="mt-0.5 text-ink-2">{wrong.length ? t('A complaint goes to the supervisor with this.', 'इसके साथ सुपरवाइज़र को शिकायत जाएगी।') : t(`${w.checks.length} of ${w.checks.length} checked`, `सभी ${w.checks.length} चीज़ें देख लीं`)}</p>
          </div>
        </div>
        {wrong.length > 0 && (
          <ul className="card ruled">
            {wrong.map((c) => {
              const g = answers.given[c.id]!
              return (
                <li key={c.id}>
                  <button type="button" onClick={() => onOpen(c.id)} className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left active:bg-slab">
                    <span className="min-w-0 flex-1">
                      <span className="block font-[640] leading-snug">{say(c.label)}</span>
                      <span className="mt-0.5 block font-[600] text-stop-text t-label">{[c.kind === 'number' ? withUnit(g.value!, c.unit) : null, g.note && say(g.note)].filter(Boolean).join(', ') || t('See the photo', 'फ़ोटो देखें')}</span>
                    </span>
                    {g.shot && <Thumb shot={g.shot} className="size-14 shrink-0" />}
                    <PencilSimple size={20} weight="bold" className="shrink-0 text-ink-3" aria-hidden />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        {/* What is wrong has pictures of its own, taken where it was found. */}
        {(!wrong.length || answers.shot) && <Snap shot={answers.shot} onTake={onTake} onDrop={onDrop} prompt={t('Add a photo of the machine', 'मशीन की फ़ोटो जोड़ें')} tall />}
        <Field optional label={t('Anything the next person should know', 'अगले आदमी को कुछ बताना है')}>
          <Textarea value={answers.note} onChange={(e) => set({ note: e.target.value })} maxLength={400} rows={2} lang={lang} className="min-h-[4.5rem]" />
        </Field>
      </div>
      <ActionBar>
        <Button size="xl" tone="go" full icon={PaperPlaneRight} busy={busy} onClick={send}>{t('Hand it in', 'जांच जमा करें')}</Button>
      </ActionBar>
    </>
  )
}
