import { ArrowRight, HouseLine, PaperPlaneRight } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { useWords } from '@/lib/i18n'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Chips, Field, Textarea } from '@/ui/Form'
import { CodeWindows, Keypad } from '@/ui/Keypad'
import { Stamp, Tick } from '@/ui/Moments'
import { PhotoPicker } from '@/ui/Photo'
import { Plate } from '@/ui/Plate'
import { Sheet } from '@/ui/Sheet'
import { useStep } from './acts'
import { useDraft } from './draft'
import { kitFor, sayDone } from './kit'
import type { Detail } from './words'

type At = 'photo' | 'words' | 'code' | 'done'

/** Finishing a job: show it, say it, and let the resident sign it with four digits. One thing on the screen at a time. */
export function Finish({ ticket: x, open, onClose, onNext }: { ticket: Detail; open: boolean; onClose: () => void; onNext: () => void }) {
  const { t } = useWords()
  const [at, setAt] = useState<At>('photo')
  const [closed, setClosed] = useState(false)
  const done = at === 'done'
  const titles: Record<At, string> = {
    photo: t('Show the finished work', 'पूरा काम दिखाएं'),
    words: t('What did you do?', 'क्या किया?'),
    code: t('Ask for the 4-digit code', '4 अंकों का कोड पूछें'),
    done: '',
  }
  const leave = () => {
    onClose()
    if (done) onNext()
    else setTimeout(() => setAt('photo'), 300)
  }
  return (
    <Sheet open={open} onClose={leave} title={done ? undefined : titles[at]} sub={at === 'code' ? t('It is in the resident’s app, on this complaint.', 'यह निवासी के ऐप में, इसी शिकायत पर है।') : undefined}>
      <Steps ticket={x} at={at} onStep={setAt} closed={closed} onFinished={(withCode) => { setClosed(withCode); setAt('done') }} onNext={leave} />
    </Sheet>
  )
}

function Steps({ ticket: x, at, onStep, closed, onFinished, onNext }: { ticket: Detail; at: At; onStep: (at: At) => void; closed: boolean; onFinished: (withCode: boolean) => void; onNext: () => void }) {
  const { t, lang } = useWords()
  const kit = kitFor(x.category, x.sub)
  const [photos, setPhotos, shot] = useDraft<string[]>(`${x.id}/after`, [])
  const [picked, setPicked, said] = useDraft<string[]>(`${x.id}/did`, [])
  const [words, setWords, wrote] = useDraft(`${x.id}/done`, '')
  const [code, setCode] = useState('')
  const [shake, setShake] = useState(0)
  // What went wrong is said under the digits, where the eyes are, and goes away with the next try.
  const step = useStep(x.id, { quiet: true })
  // A photo of the finished work may already be there, added while the job was going on.
  const shown = photos.length > 0 || x.photos.some((p) => p.stage === 'after' && p.createdAt >= x.clockFrom)
  const note = sayDone(kit.did.filter(([en]) => picked.includes(en)), words)
  const finish = async (withCode?: string) => {
    const now = await step.run('resolve', { note, photoIds: photos, code: withCode })
    if (now) {
      for (const sent of [shot, said, wrote]) sent()
      return onFinished(now.status === 'closed')
    }
    if (withCode) {
      setShake((n) => n + 1)
      setCode('')
    }
  }
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div key={at} initial={{ opacity: 0, x: 36 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24, transition: { duration: 0.09 } }} transition={spring.base} className="pb-2">
        {at === 'photo' && (
          <div className="space-y-5">
            <div className={photos.length ? undefined : '[&>div>div>button]:h-48 [&>div>div>button]:flex-col [&>div>div>button]:!border-enamel-text [&>div>div>button]:bg-enamel-soft [&>div>div>button]:!text-enamel-text [&>div>div>button>svg]:size-16 [&>div>div>button>span]:text-xl [&>div>div>button>span]:font-[700]'}>
              <PhotoPicker ids={photos} onChange={setPhotos} kind="ticket" max={4} prompt={t('Take a photo', 'फ़ोटो लें')} />
            </div>
            {shown ? <Button size="xl" full after={ArrowRight} onClick={() => onStep('words')}>{t('Next', 'आगे')}</Button> : <p className="pb-2 text-center text-ink-2">{t('The resident sees it before they confirm.', 'पुष्टि से पहले निवासी यह फ़ोटो देखेंगे।')}</p>}
          </div>
        )}
        {at === 'words' && (
          <div className="space-y-5">
            <Chips label={t('What did you do?', 'क्या किया?')} value={picked} onChange={(v) => setPicked(picked.includes(v) ? picked.filter((y) => y !== v) : [...picked, v])} options={kit.did.map(([en, hi]) => ({ value: en, label: t(en, hi) }))} />
            <Field label={t('Anything else', 'और कुछ')} optional={picked.length > 0}>
              <Textarea value={words} onChange={(e) => setWords(e.target.value)} maxLength={300} rows={2} lang={lang} />
            </Field>
            {x.unitId ? (
              <Button size="xl" full after={ArrowRight} disabled={note.length < 3} onClick={() => onStep('code')}>{t('Next', 'आगे')}</Button>
            ) : (
              <>
                {step.error && <p role="alert" className="text-center text-stop-text t-label">{step.error}</p>}
                <Button size="xl" tone="go" full icon={PaperPlaneRight} disabled={note.length < 3} busy={step.busy} onClick={() => void finish()}>{t('Send it to be checked', 'जांच के लिए भेजें')}</Button>
              </>
            )}
          </div>
        )}
        {at === 'code' && (
          <div className="space-y-5">
            <CodeWindows value={code} length={4} shake={shake} />
            <p role="alert" className="mx-auto -my-1 flex min-h-11 max-w-[36ch] items-center justify-center text-center leading-tight text-stop-text t-label">{!code && !step.busy && step.error ? (step.error.startsWith('That code') ? t('That code is not right. Ask them to read it out again.', 'कोड सही नहीं है। दोबारा पढ़कर बताने को कहें।') : step.error) : null}</p>
            <Keypad size="l" value={code} onChange={(v) => !step.busy && setCode(v)} length={4} onFull={(v) => void finish(v)} />
            <Button size="l" tone="slab" full icon={HouseLine} busy={step.busy} onClick={() => void finish()}>
              {t('Nobody at home, finish without it', 'घर पर कोई नहीं, बिना कोड के पूरा करें')}
            </Button>
          </div>
        )}
        {at === 'done' && (
          <div className="flex flex-col items-center gap-5 pt-2 text-center" role="status">
            {closed ? <span className="py-3"><Stamp size="l">{t('Closed', 'बंद')}</Stamp></span> : <Tick size={96} />}
            <div>
              {x.unit && <Plate label={x.unit} size="l" className="mb-3" />}
              <p className="t-title">{closed ? t('Signed by the resident', 'निवासी ने पुष्टि कर दी') : t('Work done', 'काम पूरा हुआ')}</p>
              <p className="mx-auto mt-1.5 max-w-[30ch] text-ink-2">{closed ? t('Nothing more to do here.', 'यहां अब कुछ नहीं करना है।') : x.unitId ? t('The resident will confirm it in their app.', 'निवासी अपने ऐप में पुष्टि करेंगे।') : t('The office will check it and close it.', 'ऑफिस जांचकर बंद करेगा।')}</p>
            </div>
            <Button size="xl" full onClick={onNext}>{t('Back to my jobs', 'मेरे काम पर वापस')}</Button>
          </div>
        )}
      </motion.div>
    </AnimatePresence>
  )
}
