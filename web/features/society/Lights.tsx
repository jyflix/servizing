import { useEffect, useLayoutEffect, useRef } from 'react'
import { fillOf } from './lens'
import type { Box } from './street'

export interface Pane extends Box {
  /** When the wave gets here: 0 at the first window of the ground floor, 1 at the last one under the roof. */
  turn: number
}

/** The wave takes this long from the bottom to the top; each window then takes its own short while. */
const CLIMB = 400
const OUT = 90
const UP = 230
/** How long the front of the wave stays in a window: quick to come, slower to fade. */
const FRONT = 45
const FADE = 75
const SHEEN = FRONT + FADE * 4

interface Lamp {
  fill: number
  shine: number
  rgb: RGB
  alarm: boolean
}
type RGB = readonly [number, number, number]
const DARK: Lamp = { fill: 0, shine: 0, rgb: [0, 0, 0], alarm: false }
interface Bulb {
  from: Lamp
  to: Lamp
  at: number
  /** False when nothing changes here, so that a live update moves only the windows it is about. */
  moves: boolean
  sheen: boolean
}

const rgbOf = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as RGB
const same = (a: Lamp, b: Lamp) => a.fill === b.fill && a.shine === b.shine && a.alarm === b.alarm && a.rgb.every((v, i) => v === b.rgb[i])

/** One window at one moment: the old light goes out, then the new one comes up from the sill. */
function lampAt(b: Bulb, now: number): Lamp {
  const t = now - b.at
  if (!b.moves || t >= OUT + UP) return b.to
  if (t <= 0) return b.from
  if (t < OUT) return b.from.fill ? { ...b.from, shine: b.from.shine * (1 - t / OUT) } : DARK
  const k = 1 - (1 - (t - OUT) / UP) ** 3
  return b.to.fill ? { ...b.to, fill: b.to.fill * k, shine: b.to.shine * Math.min(1, k * 1.6), alarm: b.to.alarm && k > 0.9 } : DARK
}

/**
 * The light in the windows, drawn over the dark glass of the buildings. One canvas holds all of them: a wave through three
 * hundred flats costs the same as redrawing one small picture, and between waves nothing runs at all.
 *
 * `levels` is null while the answer is on its way. The lights go out from the ground up in the meantime, which is the first
 * half of the wave, so the switch answers at once on a slow line too. A new `question` always sends a wave through the whole
 * building; a flat that changes under the same question changes by itself, because that is news about that flat.
 */
export function Lights({ width, height, panes, question, levels, colours, flash, alarm, glow, only, still }: { width: number; height: number; panes: readonly Pane[]; question: string; levels: readonly number[] | null; colours: readonly string[]; flash: string; alarm: boolean; glow: boolean; only: number | null; still: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const bulbs = useRef<Bulb[]>([])
  const frame = useRef(0)
  /** How strongly each level shows while one of them is picked out. */
  const dim = useRef({ from: 1, to: 1, at: 0, only: null as number | null })
  const asked = useRef({ question: '', answered: false })
  const front = useRef(flash)
  front.current = flash
  const latest = useRef({ width, height, panes, glow, levels })
  latest.current = { width, height, panes, glow, levels }

  const draw = (now: number): boolean => {
    const el = canvas.current
    const ctx = el?.getContext('2d')
    if (!el || !ctx) return false
    const { panes: all, glow: glows, levels: known } = latest.current
    const scale = el.width / Math.max(1, latest.current.width)
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    ctx.clearRect(0, 0, latest.current.width, latest.current.height)
    const d = dim.current
    const back = d.from + (d.to - d.from) * Math.min(1, (now - d.at) / 140)
    let busy = now - d.at < 140
    const lamps = all.map((_, i) => {
      const b = bulbs.current[i]
      if (!b) return DARK
      if ((b.moves || b.sheen) && now - b.at < SHEEN) busy = true
      return lampAt(b, now)
    })
    const strength = (i: number) => (d.only === null || known?.[i] === d.only ? 1 : back)
    // A few lamps in the dark glow. When the whole tower is lit the glows would run together into fog.
    const haze = 0.42 * (1 - 0.72 * (lamps.filter((l) => l.fill).length / Math.max(1, lamps.length)))
    if (glows)
      all.forEach((p, i) => {
        const l = lamps[i]!
        if (!l.fill || !l.shine) return
        const r = p.w * 1.5
        ctx.globalAlpha = haze * l.shine * strength(i) * (0.55 + l.fill * 0.45)
        ctx.drawImage(halo(l.rgb), p.x + p.w / 2 - r, p.y + p.h / 2 - r, r * 2, r * 2)
      })
    all.forEach((p, i) => {
      const l = lamps[i]!
      if (l.fill && l.shine) {
        const tall = Math.max(1.5, p.h * l.fill)
        ctx.globalAlpha = l.shine * strength(i)
        ctx.fillStyle = `rgb(${l.rgb.join(' ')})`
        ctx.fillRect(p.x, p.y + p.h - tall, p.w, tall)
        if (p.w > 13) {
          // The bar of a sliding window, once there is room for it.
          ctx.globalAlpha *= 0.26
          ctx.fillStyle = '#0b1230'
          ctx.fillRect(p.x + p.w / 2 - 0.5, p.y + p.h - tall, 1, tall)
        }
        if (l.alarm) {
          ctx.globalAlpha = l.shine * strength(i)
          ctx.strokeStyle = '#fff'
          ctx.lineWidth = Math.min(2, p.w * 0.12)
          ctx.strokeRect(p.x - 1.5, p.y - 1.5, p.w + 3, p.h + 3)
        }
      }
      // The front of the wave lights every pane for a blink, dark ones too, so the eye sees it climb.
      const b = bulbs.current[i]
      const t = b ? now - b.at : -1
      if (b?.sheen && t > 0 && t < SHEEN) {
        ctx.globalAlpha = 0.8 * (t < FRONT ? t / FRONT : Math.exp((FRONT - t) / FADE)) * back
        ctx.fillStyle = front.current
        ctx.fillRect(p.x, p.y, p.w, p.h)
      }
    })
    ctx.globalAlpha = 1
    return busy
  }
  const run = () => {
    cancelAnimationFrame(frame.current)
    const step = (now: number) => {
      if (draw(now)) frame.current = requestAnimationFrame(step)
    }
    // At once, so a page that has just been laid out never shows an empty building for a frame.
    if (draw(performance.now())) frame.current = requestAnimationFrame(step)
  }

  useLayoutEffect(() => {
    const el = canvas.current!
    const dpr = Math.min(2.5, window.devicePixelRatio || 1)
    el.width = Math.round(width * dpr)
    el.height = Math.round(height * dpr)
    run()
  }, [width, height, panes, glow]) // eslint-disable-line react/exhaustive-deps

  useLayoutEffect(() => {
    const now = performance.now()
    const before = bulbs.current.length === panes.length ? bulbs.current : []
    const whole = question !== asked.current.question || (levels !== null && !asked.current.answered)
    asked.current = { question, answered: levels !== null }
    bulbs.current = panes.map((p, i) => {
      const level = levels?.[i] ?? 0
      const to: Lamp = level ? { fill: fillOf(level), shine: 1, rgb: rgbOf(colours[level - 1]!), alarm: alarm && level === 4 } : DARK
      const old = before[i]
      // Nothing new for this window: whatever it is in the middle of goes on, even when the page has just been laid out again.
      if (old && !whole && same(old.to, to)) return old
      const from = old ? lampAt(old, now) : DARK
      return { from, to, at: still ? -1e6 : now + (whole ? p.turn * CLIMB : 0), moves: !same(from, to), sheen: whole && levels !== null }
    })
    run()
  }, [question, levels, colours, alarm, panes, still]) // eslint-disable-line react/exhaustive-deps

  useEffect(() => {
    const now = performance.now()
    const d = dim.current
    const current = d.from + (d.to - d.from) * Math.min(1, (now - d.at) / 140)
    dim.current = { from: current, to: only === null ? 1 : 0.1, at: still ? -1e6 : now, only: only ?? d.only }
    run()
  }, [only, still]) // eslint-disable-line react/exhaustive-deps

  useEffect(() => () => cancelAnimationFrame(frame.current), [])
  return <canvas ref={canvas} aria-hidden className="pointer-events-none absolute left-0 top-0" style={{ width, height }} />
}

const halos = new Map<string, HTMLCanvasElement>()
/** A soft round glow, painted once for each colour. */
function halo(rgb: RGB): HTMLCanvasElement {
  const key = rgb.join()
  let el = halos.get(key)
  if (!el) {
    el = document.createElement('canvas')
    el.width = el.height = 64
    const ctx = el.getContext('2d')!
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 32)
    g.addColorStop(0, `rgb(${rgb.join(' ')} / 0.9)`)
    g.addColorStop(0.45, `rgb(${rgb.join(' ')} / 0.28)`)
    g.addColorStop(1, `rgb(${rgb.join(' ')} / 0)`)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 64, 64)
    halos.set(key, el)
  }
  return el
}
