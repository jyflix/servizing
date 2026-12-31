/** What the order of a walk depends on. */
interface Stopping {
  id: string
  place: string | null
  late: boolean
  daysLeft: number
  status: string
  mine: boolean
}
export interface Stop<T> {
  place: string | null
  list: T[]
}

/** Plant rooms first, then the gates and grounds, then the towers one after another. A terrace comes right after its own tower. */
function zone(place: string | null): [number, string] {
  if (!place) return [9, '']
  const p = place.toLowerCase()
  const tower = /\btower\s+(\w+)/.exec(p)
  if (tower && !/^(near|behind|outside)\b/.test(p)) return [3, `${tower[1]} ${p}`]
  if (/\b(room|yard|plant)\b/.test(p)) return [0, p]
  if (/\bgate\b/.test(p)) return [1, p]
  return [2, p]
}
const byZone = (a: string | null, b: string | null) => {
  const [za, na] = zone(a)
  const [zb, nb] = zone(b)
  return za - zb || na.localeCompare(nb, 'en', { numeric: true })
}

/**
 * One way round the society: everything at a place is done before moving on. The walk goes on where it was left, then to whatever is
 * late, and otherwise from the plant rooms outwards, the same way every day.
 */
export function walkOf<T extends Stopping>(items: readonly T[]): Stop<T>[] {
  const stops = new Map<string, Stop<T>>()
  for (const x of items) {
    const key = x.place?.trim().toLowerCase() ?? ''
    const stop = stops.get(key) ?? { place: x.place?.trim() || null, list: [] }
    stop.list.push(x)
    stops.set(key, stop)
  }
  const begun = (x: T) => x.status === 'in_progress' && x.mine
  const worst = (s: Stop<T>) => Math.min(...s.list.map((x) => (x.late ? x.daysLeft : 0)))
  for (const s of stops.values()) s.list.sort((a, b) => Number(begun(b)) - Number(begun(a)) || a.daysLeft - b.daysLeft)
  return [...stops.values()].sort((a, b) => Number(b.list.some(begun)) - Number(a.list.some(begun)) || worst(a) - worst(b) || byZone(a.place, b.place))
}
