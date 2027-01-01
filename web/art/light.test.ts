import { describe, expect, it } from 'vitest'
import { lights, onSky } from './light'

/** How strong a colour is for the eye, and how far two of them are apart: 3 is enough for a ring, words need 4.5. */
const strength = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.05 + 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}
const apart = (a: string, b: string): number => Math.max(strength(a), strength(b)) / Math.min(strength(a), strength(b))

describe('whatever stands on the sky', () => {
  it.each(Object.entries(lights))('can be read, and the keyboard focus on it can be seen: %s', (_, light) => {
    const look = onSky(light)
    const ink = look.includes('text-white') ? '#ffffff' : /text-\[(#\w{6})\]/.exec(look)![1]!
    const ring = look.includes('on-fill') ? '#ffffff' : /--focus:(#\w{6})/.exec(look)![1]!
    // Words and buttons keep to the upper part. Down at the edge of the city an evening sky is as bright as day.
    expect(apart(ink, light.sky[0])).toBeGreaterThan(4.5)
    for (const sky of light.sky.slice(0, 2)) expect(apart(ring, sky)).toBeGreaterThan(3)
  })
})
