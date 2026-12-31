import { count, plural } from '@shared/money'
import type { Out } from '@/lib/api'

export type FacadeData = Out['society']['facade']
export type Lens = FacadeData['lens']
export type TowerData = FacadeData['towers'][number]
export type FlatData = TowerData['flats'][number]

/**
 * The light behind a window, for levels 1 to 4. Level 0 is dark glass. How far up the light comes says the same as its colour,
 * so nobody has to tell amber from orange. Every pair was checked for colour-blind eyes on both kinds of glass.
 */
const TROUBLE = ['#fff3cf', '#ffc81f', '#ff861a', '#ec2b36'] as const
const LAMP = ['#8a6a33', '#c99a45', '#e6bf6f', '#ffe3a0'] as const
const COOL = ['#3a86a0', '#58b2c8', '#8ad9e6', '#d4f8fa'] as const

interface Question {
  /** On the switch. */
  label: string
  lights: readonly string[]
  /** The front of the wave when this question is asked. */
  flash: string
  /** The worst level gets a white frame as well. Only for lenses where more is worse. */
  alarm: boolean
  /** Words short enough for five columns on a phone. The server's own words are used where there is room. */
  short: readonly string[]
}

export const questions: Record<Lens, Question> = {
  complaints: { label: 'Complaints', lights: TROUBLE, flash: '#ffe3a0', alarm: true, short: ['None', 'One', '2 or more', 'Late', 'Emergency'] },
  dues: { label: 'Dues', lights: TROUBLE, flash: '#ffe3a0', alarm: true, short: ['Paid up', 'Not due', '30 days', '60 days', 'Longer'] },
  occupancy: { label: 'Homes', lights: LAMP, flash: '#ffe3a0', alarm: false, short: ['Vacant', '', 'Rented', '', 'Owner'] },
  visitors: { label: 'Visitors', lights: COOL, flash: '#d4f8fa', alarm: false, short: ['None', 'One', 'Two', 'Three', '4 or more'] },
}

/** How much of the window is lit. The first step is a good third, or it would be a sliver at the size of a real window. */
export const fillOf = (level: number): number => [0, 0.38, 0.58, 0.79, 1][level] ?? 1

/** What the picture says, in one sentence. */
export function finding({ lens, legend, towers }: FacadeData): string {
  const at = (level: number) => legend.find((l) => l.level === level)?.flats ?? 0
  const all = towers.reduce((n, t) => n + t.flats.length, 0)
  const some = at(1) + at(2) + at(3) + at(4)
  if (lens === 'complaints') {
    if (at(4)) return at(4) === 1 ? `There is an emergency at ${worst(towers)}` : `There are emergencies in ${at(4)} flats`
    if (at(3)) return some === at(3) ? `${plural(at(3), 'flat')} ${at(3) === 1 ? 'has' : 'have'} waited past the deadline` : `${count(at(3))} of the ${count(some)} flats with a complaint ${at(3) === 1 ? 'has' : 'have'} waited past the deadline`
    return some ? `${plural(some, 'flat')} ${some === 1 ? 'has' : 'have'} a complaint open, and none is late` : 'No flat has a complaint open'
  }
  if (lens === 'dues') {
    const late = at(2) + at(3) + at(4)
    if (!late) return at(1) ? `Nobody is overdue. ${plural(at(1), 'flat')} still ${at(1) === 1 ? 'has' : 'have'} time to pay` : 'Every flat has paid'
    return at(4) ? `${plural(late, 'flat')} ${late === 1 ? 'is' : 'are'} overdue, ${count(at(4))} for more than 60 days` : `${plural(late, 'flat')} ${late === 1 ? 'is' : 'are'} overdue, none for more than 60 days`
  }
  if (lens === 'occupancy') return `${count(some)} of ${count(all)} flats are lived in${at(2) ? `, ${count(at(2))} of them rented` : ''}`
  return some ? `${plural(some, 'flat')} ${some === 1 ? 'has' : 'have'} had visitors today` : 'No visitors yet today'
}
const worst = (towers: TowerData[]) => towers.flatMap((t) => t.flats).find((f) => f.level === 4)?.label ?? 'one flat'

/** The page that explains a window. What a flat owes is explained by its account, everything else by the flat itself. */
export const flatPage = (base: string, lens: Lens, flatId: string): string => `${base}/${lens === 'dues' ? 'dues' : 'people'}/${flatId}`
