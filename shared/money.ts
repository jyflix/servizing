/** Money is held in whole paise so that sums are exact. */
export type Paise = number

const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })
const inr2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** `₹12,480`, or `₹12,480.50` when there are paise to show. */
export function rupees(paise: Paise, opts: { always2?: boolean; sign?: boolean } = {}): string {
  const abs = Math.abs(paise)
  const text = opts.always2 || abs % 100 !== 0 ? inr2.format(abs / 100) : inr.format(abs / 100)
  const sign = paise < 0 ? '−' : opts.sign ? '+' : ''
  return `${sign}₹${text}`
}

/** `₹4.2 L`, `₹1.35 Cr`, for tiles where the exact figure sits one tap away. */
export function rupeesShort(paise: Paise): string {
  const r = Math.abs(paise) / 100
  const sign = paise < 0 ? '−' : ''
  const trim = (n: number, d: number) => n.toFixed(d).replace(/\.?0+$/, '')
  // What rounds up to a hundred of one unit is one of the next: ₹1 L, and never ₹100K.
  if (r >= 99.95e5) return `${sign}₹${trim(r / 1e7, 2)} Cr`
  if (r >= 99.95e3) return `${sign}₹${trim(r / 1e5, 1)} L`
  if (r >= 1e4) return `${sign}₹${trim(r / 1e3, 1)}K`
  return `${sign}₹${inr.format(Math.round(r))}`
}

export const toPaise = (rupeeAmount: number): Paise => Math.round(rupeeAmount * 100)

/** Rounds to the nearest whole rupee, as society bills are. */
export const roundRupee = (paise: Paise): Paise => Math.round(paise / 100) * 100

export const count = (n: number): string => inr.format(n)
/**
 * A share out of a hundred, or null when there is nothing to take a share of.
 * 100 and 0 are promises ("everyone has paid"), so they are only given when exactly true.
 */
export function share(part: number, whole: number): number | null {
  if (whole <= 0) return null
  if (part >= whole) return 100
  return part <= 0 ? 0 : Math.min(99, Math.max(1, Math.round((part / whole) * 100)))
}
export const percent = (part: number, whole: number): string => `${share(part, whole) ?? 0}%`
export const plural = (n: number, one: string, many = `${one}s`): string => `${count(n)} ${n === 1 ? one : many}`

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen']
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']
const below100 = (n: number): string => (n < 20 ? ONES[n]! : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`)

/** Indian-system words for a receipt: `Rupees Four Thousand Two Hundred Fifty only`. */
export function rupeesInWords(paise: Paise): string {
  let n = Math.floor(Math.abs(paise) / 100)
  const p = Math.abs(paise) % 100
  if (n === 0 && p === 0) return 'Rupees Zero only'
  const parts: string[] = []
  const take = (size: number, label: string) => {
    const q = Math.floor(n / size)
    if (q > 0) parts.push(`${q >= 100 ? rupeesInWords(q * 100).replace(/^Rupees | only$/g, '') : below100(q)} ${label}`)
    n %= size
  }
  take(1e7, 'Crore')
  take(1e5, 'Lakh')
  take(1e3, 'Thousand')
  take(100, 'Hundred')
  if (n > 0) parts.push(below100(n))
  const rupeePart = parts.length ? `Rupees ${parts.join(' ')}` : ''
  const paisePart = p ? `${below100(p)} Paise` : ''
  return `${[rupeePart, paisePart].filter(Boolean).join(' and ')} only`
}
