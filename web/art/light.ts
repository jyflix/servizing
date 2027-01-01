import type { DayPart } from '@shared/time'

/** The colours of the place at four times of day. Scenes use these instead of theme colours: outside is outside. */
export interface Light {
  sky: [string, string, string]
  far: string
  mid: string
  /** Lit and shaded sides of a wall. The sun is at the upper left. */
  wall: string
  wallShade: string
  trim: string
  glass: string
  glassShade: string
  lit: string
  ground: string
  groundEdge: string
  road: string
  mark: string
  leafShade: number
  /** Share of windows with a light on. */
  glow: number
  dark: boolean
}

export const lights: Record<DayPart, Light> = {
  dawn: {
    sky: ['#8fb0d6', '#f3cdb4', '#fbe7d3'],
    far: '#d9bfb9', mid: '#c3aeb0', wall: '#fbf1e4', wallShade: '#dcc9bd', trim: '#a9917f', glass: '#7e9cbb', glassShade: '#6684a4', lit: '#ffd98a',
    ground: '#9db58c', groundEdge: '#7f9a70', road: '#8d8a86', mark: '#f7efe2', leafShade: 0.16, glow: 0.35, dark: false,
  },
  day: {
    sky: ['#5ba3e0', '#9ccbf0', '#dff0fa'],
    far: '#b9d6e8', mid: '#9dc0d6', wall: '#fffaf0', wallShade: '#ddd8cb', trim: '#b3a890', glass: '#6f9dc4', glassShade: '#5784ac', lit: '#ffe6a3',
    ground: '#8fbf78', groundEdge: '#6fa35c', road: '#8a9094', mark: '#ffffff', leafShade: 0.14, glow: 0.06, dark: false,
  },
  dusk: {
    sky: ['#2c3f86', '#c96f63', '#f6a866'],
    far: '#a8657a', mid: '#8a5a78', wall: '#76608a', wallShade: '#54466e', trim: '#443a5e', glass: '#3a3664', glassShade: '#2e2b54', lit: '#ffd272',
    ground: '#5c6f55', groundEdge: '#485b47', road: '#5d5662', mark: '#e8c9a8', leafShade: 0.22, glow: 0.62, dark: true,
  },
  night: {
    sky: ['#070d2b', '#14214f', '#2b3f78'],
    far: '#1b2a59', mid: '#162349', wall: '#4a5a88', wallShade: '#303e6b', trim: '#26335d', glass: '#1a2650', glassShade: '#131d42', lit: '#ffcf6b',
    ground: '#22392f', groundEdge: '#182b23', road: '#2c3346', mark: '#8c96b5', leafShade: 0.3, glow: 0.5, dark: true,
  },
}

/**
 * For whatever stands on the sky: the ink of its words, and the ring around what has the keyboard's focus. Neither can come from the theme. At night a
 * blue ring would be lost on the sky, and by day the pale one of the dark theme.
 */
export const onSky = (light: Light): string => (light.dark ? 'on-fill text-white' : 'text-[#14201a] [--focus:#14201a]')

/** The same "random" every time for the same place, so windows do not flicker when a page redraws. */
export function steady(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}
export const seedOf = (s: string): number => [...s].reduce((h, c) => (h * 33 + c.charCodeAt(0)) % 100003, 7)

/** Mixes a hex colour towards black. */
export function shade(hex: string, by: number): string {
  const n = parseInt(hex.slice(1), 16)
  const f = (v: number) => Math.round(v * (1 - by)).toString(16).padStart(2, '0')
  return `#${f(n >> 16)}${f((n >> 8) & 255)}${f(n & 255)}`
}
export function tint(hex: string, by: number): string {
  const n = parseInt(hex.slice(1), 16)
  const f = (v: number) => Math.round(v + (255 - v) * by).toString(16).padStart(2, '0')
  return `#${f(n >> 16)}${f((n >> 8) & 255)}${f(n & 255)}`
}
