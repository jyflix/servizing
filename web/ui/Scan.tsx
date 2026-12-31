import { Camera, Flashlight } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import { haptic } from '@/lib/haptics'
import { useWords } from '@/lib/i18n'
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
  })())

/** A camera window that reads one QR code. Always offer the six-digit code beside it: glare defeats every scanner. */
export function Scan({ onRead, active = true }: { onRead: (text: string) => void; active?: boolean }) {
  const { t } = useWords()
  const video = useRef<HTMLVideoElement>(null)
  const [state, setState] = useState<'idle' | 'starting' | 'on' | 'blocked'>('idle')
  const [torch, setTorch] = useState<boolean | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const latest = useRef(onRead)
  useEffect(() => {
    latest.current = onRead
  })
  const stop = () => {
    stream.current?.getTracks().forEach((x) => x.stop())
    stream.current = null
  }
  useEffect(() => stop, [])
  useEffect(() => {
    if (!active) {
      stop()
      setState('idle')
    }
  }, [active])

  const start = async () => {
    setState('starting')
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } })
      stream.current = s
      video.current!.srcObject = s
      await video.current!.play()
      const caps = s.getVideoTracks()[0]?.getCapabilities?.() as { torch?: boolean } | undefined
      setTorch(caps?.torch ? false : null)
      setState('on')
    } catch {
      setState('blocked')
    }
  }
  // Whoever has allowed the camera once scans one card after another, and should not have to turn it on for each.
  useEffect(() => {
    if (!active) return
    let on = true
    void navigator.permissions?.query({ name: 'camera' }).then((p) => { if (on && p.state === 'granted') void start() }, () => {})
    return () => {
      on = false
    }
  }, [active]) // eslint-disable-line react/exhaustive-deps
  useEffect(() => {
    if (state !== 'on') return
    let on = true
    void (async () => {
      const d = await getDetector()
      while (on) {
        const v = video.current
        if (v && v.readyState >= 2) {
          const found = await d.detect(v).catch(() => [])
          if (on && found[0]?.rawValue) {
            haptic('yes')
            latest.current(found[0].rawValue)
            return
          }
        }
        await new Promise((r) => setTimeout(r, 160))
      }
    })()
    return () => {
      on = false
    }
  }, [state])

  return (
    <div className="scheme-dark relative aspect-square w-full overflow-hidden rounded-card bg-[#0b120e]">
      <video ref={video} playsInline muted className="absolute inset-0 size-full object-cover" />
      {state !== 'on' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center">
          {state === 'starting' ? (
            <Spinner size={34} />
          ) : (
            <>
              <Camera size={44} weight="duotone" className="text-ink-3" aria-hidden />
              {state === 'blocked' && <p className="max-w-[30ch] text-ink-2">{t('The camera is blocked. Allow it in the browser settings, or type the code.', 'कैमरा बंद है। ब्राउज़र सेटिंग में चालू करें या कोड लिखें।')}</p>}
              <Button tone="bay" icon={Camera} onClick={() => void start()}>
                {t('Turn on camera', 'कैमरा चालू करें')}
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
              const track = stream.current?.getVideoTracks()[0]
              void track?.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] }).then(() => setTorch(!torch))
            }} />
          )}
        </>
      )}
    </div>
  )
}
