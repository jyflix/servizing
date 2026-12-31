/** Small synthesised sounds, so nothing needs downloading and the gate can ring the moment someone arrives. */
let ctx: AudioContext | null = null
let muted = false
try {
  muted = localStorage.getItem('sound') === 'off'
} catch {
  /* private mode */
}

function audio(): AudioContext | null {
  if (muted) return null
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx
  } catch {
    return null
  }
}

function note(freq: number, at: number, length: number, gain = 0.16, type: OscillatorType = 'sine'): void {
  const a = audio()
  if (!a) return
  const t = a.currentTime + at
  const osc = a.createOscillator()
  const vol = a.createGain()
  osc.type = type
  osc.frequency.value = freq
  vol.gain.setValueAtTime(0, t)
  vol.gain.linearRampToValueAtTime(gain, t + 0.012)
  vol.gain.exponentialRampToValueAtTime(0.0001, t + length)
  osc.connect(vol).connect(a.destination)
  osc.start(t)
  osc.stop(t + length + 0.02)
}

export const sound = {
  /** Ding-dong, like the bell on the door. */
  bell() {
    note(880, 0, 0.7)
    note(1760, 0, 0.35, 0.05)
    note(698.5, 0.34, 0.95)
    note(1397, 0.34, 0.45, 0.05)
  },
  yes() {
    note(659, 0, 0.16, 0.12)
    note(988, 0.1, 0.34, 0.14)
  },
  no() {
    note(196, 0, 0.22, 0.2, 'square')
    note(156, 0.24, 0.42, 0.2, 'square')
  },
  siren() {
    for (let i = 0; i < 3; i++) {
      note(960, i * 0.5, 0.26, 0.2, 'sawtooth')
      note(720, i * 0.5 + 0.25, 0.26, 0.2, 'sawtooth')
    }
  },
  stamp() {
    note(120, 0, 0.09, 0.3, 'triangle')
    note(70, 0.012, 0.14, 0.3)
  },
  /** Call inside a tap once, so later sounds are allowed. */
  unlock() {
    audio()
  },
  get muted() {
    return muted
  },
  setMuted(off: boolean) {
    muted = off
    try {
      localStorage.setItem('sound', off ? 'off' : 'on')
    } catch {
      /* private mode */
    }
  },
}
