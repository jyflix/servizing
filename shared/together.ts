/** What two people have changed at the same time, put together. For plain data, the kind that is saved as JSON. */

type Bag = Record<string, unknown>
const bag = (x: unknown): x is Bag => typeof x === 'object' && x !== null && !Array.isArray(x)

/** The same in what they say. In which order a database hands out the fields means nothing. */
export function same(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]))
  if (bag(a) && bag(b)) return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => same(a[k], b[k]))
  return Object.is(a, b)
}

/**
 * What either has taken out of a list is gone, and what either has added is in. A line that both have changed in their own way is there
 * twice: somebody will see that and take one out, while a lost one is never missed until it is needed.
 */
function lists(was: unknown[], mine: unknown[], now: unknown[]): unknown[] {
  const has = (list: unknown[], x: unknown) => list.some((y) => same(x, y))
  // The order is that of whoever has changed it, and mine when both have.
  const inOrder = same(mine.filter((x) => has(was, x)), was.filter((x) => has(mine, x)))
  const [first, other] = inOrder ? [now, mine] : [mine, now]
  const out = first.filter((x) => !has(was, x) || has(other, x))
  other.forEach((x, i) => {
    if (has(was, x) || has(out, x)) return
    const above = other.slice(0, i)
    out.splice(out.findLastIndex((y) => has(above, y)) + 1, 0, x)
  })
  return out
}

/**
 * `mine` was made from `was`, and meanwhile somebody else has saved `now`. What I left alone is theirs, and what I changed is mine.
 *
 * `depth` is how far down things stand on their own. At 0 it is all one thing, such as an account number with its IFSC: the number from one
 * person and the code from another would be an account of nobody.
 */
export function together<T>(was: unknown, mine: T, now: T, depth: number): T {
  if (same(mine, was)) return now
  if (same(now, was)) return mine
  if (Array.isArray(was) && Array.isArray(mine) && Array.isArray(now)) return lists(was, mine, now) as T
  if (!depth || !bag(was) || !bag(mine) || !bag(now)) return mine
  const out: Bag = {}
  for (const key of new Set([...Object.keys(now), ...Object.keys(mine)])) {
    const part = together(was[key], mine[key], now[key], depth - 1)
    if (part !== undefined) out[key] = part
  }
  return out as T
}
