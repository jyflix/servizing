import { Camera, Flashlight } from '@phosphor-icons/react'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useWords } from '@/lib/i18n'
import { inView, type InView } from '@/lib/inView'
import { Button, IconButton, Spinner } from './Button'

interface Detector {
  detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]>
}
let detector: Promise<Detector> | null = null
/** The phone's own scanner where there is one, else a WebAssembly reader served from our own site. */
const getDetector = (): Promise<Detector> =>
  (detector ??= (async () => {
    const native = (window as unknown as { BarcodeDetector?: { new (o: object): Detector; getSupportedFormats(): Promise<string[]> } }).BarcodeDetector
    if (native && (await native.getSupportedFormats().catch(() => [] as string[])).includes('qr_code')) return new native({ formats: ['qr_code'] })
    const [{ BarcodeDetector, prepareZXingModule }, wasm] = await Promise.all([import('barcode-detector/ponyfill'), import('zxing-wasm/reader/zxing_reader.wasm?url')])
    prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasm.default : prefix + path) } })
    return new BarcodeDetector({ formats: ['qr_code'] }) as unknown as Detector
  })().catch((e: unknown) => {
    // The next one tries again.
    detector = null
    throw e
  }))

/** Since the app was opened. Somebody who has allowed the camera once scans one card after another, and should not turn it on for each. */
let allowed = false

/**
 * A camera window that reads one QR code after another, and tells each of them once (`inView`). Whoever uses it says what came of it, also
 * when it is none of ours. While `active` is false it waits with the picture on. `auto` is for where opening it was the asking. `seen` is
 * what it has told already: whoever takes the window away to show an answer keeps that, or the same code is read again as soon as it is
 * back. Always offer the six-digit code beside it: glare defeats every scanner.
 */
export function Scan({ onRead, active = true, auto = false, seen, className }: { onRead: (text: string) => void; active?: boolean; auto?: boolean; seen?: RefObject<InView | null>; className?: string }) {
  const { t } = useWords()
  const video = useRef<HTMLVideoElement>(null)
  const [state, setState] = useState<'idle' | 'starting' | 'on' | 'blocked' | 'broken'>('idle')
  const [torch, setTorch] = useState<boolean | null>(null)
  /** Undefined once the window is gone: a camera that opens after that is shut at once, or its light would stay on. */
  const stream = useRef<MediaStream | 'asked' | null | undefined>(null)
  const latest = useRef({ onRead, active })
  const own = useRef<InView | null>(null)
  const told = seen ?? own
  useEffect(() => {
    latest.current = { onRead, active }
  })

  const start = async () => {
    if (stream.current) return
    stream.current = 'asked'
    setState('starting')
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } })
      const v = video.current
      if (stream.current !== 'asked' || !v) return s.getTracks().forEach((x) => x.stop())
      stream.current = s
      const [track] = s.getVideoTracks()
      // Another app has taken it, or the phone has shut it off. The last picture would stay there as if it could still see.
      track?.addEventListener('ended', () => {
        if (stream.current !== s) return
        stream.current = null
        setState('idle')
      })
      v.srcObject = s
      await v.play()
      const caps = track?.getCapabilities?.() as { torch?: boolean } | undefined
      setTorch(caps?.torch ? false : null)
      allowed = true
      setState('on')
    } catch {
      if (stream.current === undefined) return
      if (stream.current !== 'asked') stream.current?.getTracks().forEach((x) => x.stop())
      stream.current = null
      setState('blocked')
    }
  }
  useEffect(() => {
    stream.current ??= null
    let on = true
    if (auto || allowed) void start()
    else void navigator.permissions?.query({ name: 'camera' }).then((p) => { if (on && p.state === 'granted') void start() }, () => {})
    return () => {
      on = false
      if (stream.current && stream.current !== 'asked') stream.current.getTracks().forEach((x) => x.stop())
      stream.current = undefined
    }
  }, []) // eslint-disable-line react/exhaustive-deps
  useEffect(() => {
    if (state !== 'on') return
    let on = true
    void (async () => {
      const d = await getDetector()
      while (on) {
        const v = video.current
        if (latest.current.active && v && v.readyState >= 2) {
          const found = await d.detect(v).catch(() => [])
          const text = on && latest.current.active ? (told.current ??= inView())(found.map((x) => x.rawValue)) : undefined
          if (text) {
            haptic('light')
            latest.current.onRead(text)
          }
        }
        await new Promise((r) => setTimeout(r, 160))
      }
    })().catch(() => on && setState('broken'))
    return () => {
      on = false
    }
  }, [state, told])

  const no = {
    blocked: t('The camera is blocked. Allow it in the browser settings, or type the code.', 'कैमरा बंद है। ब्राउज़र सेटिंग में चालू करें या कोड लिखें।'),
    broken: t('The scanner did not load. Try again, or type the code.', 'स्कैनर नहीं खुला। फिर से कोशिश करें या कोड लिखें।'),
  }
  return (
    <div className={cx('scheme-dark relative w-full overflow-hidden rounded-card bg-[#0b120e]', className ?? 'aspect-square', /* On a phone on its side a square would be higher than the screen. */ 'max-h-[70dvh]')}>
      <video ref={video} playsInline muted className="absolute inset-0 size-full object-cover" />
      {state !== 'on' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center">
          {state === 'starting' ? (
            <Spinner size={34} />
          ) : (
            <>
              <Camera size={44} weight="duotone" className="text-ink-3" aria-hidden />
              {state !== 'idle' && <p className="max-w-[30ch] text-ink-2">{no[state]}</p>}
              <Button tone="bay" icon={Camera} onClick={() => (state === 'broken' ? setState('on') : void start())}>
                {state === 'broken' ? t('Try again', 'फिर से कोशिश करें') : t('Turn on camera', 'कैमरा चालू करें')}
              </Button>
            </>
          )}
        </div>
      )}
      {state === 'on' && (
        <>
          <svg viewBox="0 0 100 100" className="absolute inset-[14%] size-[72%]" aria-hidden>
            {['M2 24V8a6 6 0 0 1 6-6h16', 'M76 2h16a6 6 0 0 1 6 6v16', 'M98 76v16a6 6 0 0 1-6 6H76', 'M24 98H8a6 6 0 0 1-6-6V76'].map((d) => (
              <path key={d} d={d} fill="none" stroke="var(--bay)" strokeWidth="3.4" strokeLinecap="round" />
            ))}
          </svg>
          {torch !== null && (
            <IconButton icon={Flashlight} label={t('Torch', 'टॉर्च')} tone="card" className="absolute bottom-3 right-3" onClick={() => {
              const track = video.current?.srcObject instanceof MediaStream ? video.current.srcObject.getVideoTracks()[0] : undefined
              void track?.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] }).then(() => setTorch(!torch))
            }} />
          )}
        </>
      )}
    </div>
  )
}
