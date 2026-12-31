import { Check, Keyboard, QrCode, Warning } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import { haptic } from '@/lib/haptics'
import { useWords } from '@/lib/i18n'
import { Button } from '@/ui/Button'
import { Chips, Field, Input } from '@/ui/Form'
import { PhotoPicker } from '@/ui/Photo'
import { Scan } from '@/ui/Scan'
import { Sheet } from '@/ui/Sheet'
import type { Outcome, Reading } from './stickers'
import { PROBLEMS, sayNo } from './words'

const STICKER = /^CP-[0-9A-Z-]{4,20}$/

/**
 * What was typed, as the sticker has it. Most codes are eight letters and digits without O, I or L, so those are read as the
 * digits they look like. Short ones are letters and a number, such as `CP-GUL-01`, and the dash is easy to leave out.
 */
function asPrinted(text: string): string | null {
  const t = text.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/^CP(?=.{5})/, '')
  if (t.length === 8) return `CP-${t.replace(/O/g, '0').replace(/[IL]/g, '1')}`
  const short = /^([A-Z]{2,5})(\d{2,3})$/.exec(t)
  return short ? `CP-${short[1]}-${short[2]}` : null
}

type Step = 'read' | 'look' | 'wrong'

/** Read the sticker, look around, and say whether all is well. The answer goes with the sticker, because a point is ticked only once. */
export function ScanSheet({ open, onClose, next, about, read }: { open: boolean; onClose: () => void; next: string | null; /** The point of a sticker this phone has seen before, and whether it is done already. */ about: (code: string) => Promise<{ name: string; seen: boolean } | null>; read: (r: Reading) => Promise<Outcome> }) {
  const { t } = useWords()
  const [step, setStep] = useState<Step>('read')
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [typing, setTyping] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [turn, setTurn] = useState(0)
  useEffect(() => {
    if (!open) return
    setStep('read')
    setTyping(false)
    setError(null)
  }, [open])

  const refuse = (why: string) => {
    haptic('no')
    setError(why)
    setTurn((n) => n + 1)
  }
  const found = async (text: string) => {
    const c = text.trim().toUpperCase()
    if (!STICKER.test(c)) return refuse(t('This is not a patrol sticker. Look for the one with the name of the point.', 'यह गश्त का स्टिकर नहीं है। पॉइंट के नाम वाला स्टिकर देखें।'))
    const point = await about(c)
    if (point?.seen) return refuse(point.name ? t(`${point.name} is already checked on this round.`, `${point.name} इस गश्त में देख लिया है।`) : t('This point is already checked on this round.', 'यह पॉइंट इस गश्त में देख लिया है।'))
    setError(null)
    setCode(c)
    setName(point?.name ?? '')
    setStep('look')
  }
  const send = async (r: Omit<Reading, 'code'>) => {
    const out = await read({ code, ...r })
    if (typeof out === 'string') return onClose()
    haptic('no')
    setError(sayNo(out.no, t))
    setStep('read')
  }
  const title = { read: t('Scan the sticker', 'स्टिकर स्कैन करें'), look: t('Look around. Is all well here?', 'चारों ओर देखें। सब ठीक है?'), wrong: t('What is wrong here?', 'यहां क्या गड़बड़ है?') }[step]
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      sub={step === 'look' ? <span className="flex items-center gap-1.5 text-go-text"><Check size={17} weight="bold" aria-hidden />{name || t('Sticker read', 'स्टिकर पढ़ लिया')}</span> : step === 'read' && next ? t(`Next: ${next}`, `अगला: ${next}`) : undefined}
      width={440}
    >
      {step === 'read' ? (
        <div className="space-y-4 pb-2">
          {error && (
            <p role="alert" className="flex items-start gap-2.5 rounded-control bg-stop-soft px-4 py-3 font-[600] text-stop-text">
              <Warning size={22} weight="fill" className="mt-0.5 shrink-0" aria-hidden />
              {error}
            </p>
          )}
          {typing ? <TypeCode onCode={(c) => void found(c)} /> : <Camera key={turn} onRead={(text) => void found(text)} />}
          <Button tone="line" size="l" full icon={typing ? QrCode : Keyboard} onClick={() => { setError(null); setTyping(!typing) }}>
            {typing ? t('Use the camera', 'कैमरे से स्कैन करें') : t('Type the code instead', 'कोड लिखकर बताएं')}
          </Button>
        </div>
      ) : (
        <Answer key={code} wrong={step === 'wrong'} onWrong={(w) => setStep(w ? 'wrong' : 'look')} onSend={send} />
      )}
    </Sheet>
  )
}

/** The camera, already on: tapping "Scan" was the asking. */
function Camera({ onRead }: { onRead: (text: string) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const asked = useRef(false)
  useEffect(() => {
    if (asked.current) return
    asked.current = true
    box.current?.querySelector('button')?.click()
  }, [])
  return (
    <div ref={box}>
      <Scan onRead={onRead} />
    </div>
  )
}

/** The code printed under the square, for when the camera will not focus. */
function TypeCode({ onCode }: { onCode: (code: string) => void }) {
  const { t } = useWords()
  const [text, setText] = useState('')
  const code = asPrinted(text)
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (code) onCode(code)
      }}
    >
      <Field label={t('Code on the sticker', 'स्टिकर पर लिखा कोड')} hint={t('It is printed under the square.', 'यह चौकोर निशान के नीचे लिखा है।')}>
        <span className="relative block">
          <span className="pointer-events-none absolute left-4 top-1/2 z-10 -translate-y-1/2 pt-[0.1em] text-2xl font-[700] text-ink-3">CP-</span>
          <Input value={text} onChange={(e) => setText(e.target.value.toUpperCase().replace(/^CP-/, ''))} autoFocus autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} maxLength={14} enterKeyHint="go" className="h-16 pl-[4.3rem] text-2xl font-[720] tracking-[0.08em] t-num" />
        </span>
      </Field>
      <Button type="submit" size="xl" full disabled={!code}>
        {t('Check this code', 'यह कोड जांचें')}
      </Button>
    </form>
  )
}

/** The reason for walking there at all: look around, then answer. */
function Answer({ wrong, onWrong, onSend }: { wrong: boolean; onWrong: (wrong: boolean) => void; onSend: (r: Omit<Reading, 'code'>) => Promise<void> }) {
  const { t } = useWords()
  const [note, setNote] = useState('')
  const [photos, setPhotos] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const send = (r: Omit<Reading, 'code'>) => {
    if (busy) return
    setBusy(true)
    void onSend(r).finally(() => setBusy(false))
  }
  if (!wrong)
    return (
      <div className="grid gap-3 pb-2 pt-1">
        <Button tone="line" size="xl" full icon={Warning} disabled={busy} onClick={() => onWrong(true)}>
          {t('Something is wrong', 'कुछ गड़बड़ है')}
        </Button>
        <Button tone="go" size="xl" full icon={Check} busy={busy} className="!min-h-24 text-2xl" onClick={() => send({ ok: true, note: '' })}>
          {t('Yes, all fine', 'हां, सब ठीक है')}
        </Button>
      </div>
    )
  const tapped = PROBLEMS.some(([en]) => en === note)
  return (
    <div className="space-y-5 pb-2">
      <div className="space-y-3">
        <Chips label={t('What is wrong', 'क्या गड़बड़ है')} value={note} onChange={(v) => setNote(note === v ? '' : v)} options={PROBLEMS.map(([en, hi]) => ({ value: en, label: t(en, hi) }))} />
        <Input value={tapped ? '' : note} onChange={(e) => setNote(e.target.value)} maxLength={140} placeholder={t('Or say it in your words', 'या अपने शब्दों में लिखें')} aria-label={t('What is wrong', 'क्या गड़बड़ है')} autoComplete="off" />
      </div>
      <PhotoPicker ids={photos} onChange={setPhotos} kind="patrol" max={1} prompt={t('Take a photo of it', 'इसकी फ़ोटो लें')} />
      <Button tone="bay" size="xl" full busy={busy} disabled={note.trim().length < 2} onClick={() => send({ ok: false, note: note.trim(), photoId: photos[0] })}>
        {t('Report it and carry on', 'बता दें और आगे बढ़ें')}
      </Button>
      <Button tone="ghost" full disabled={busy} onClick={() => onWrong(false)}>
        {t('No, all is well', 'नहीं, सब ठीक है')}
      </Button>
    </div>
  )
}
