/** What may stand in a field for money while somebody types: digits, one point, and two places behind it. Commas and signs fall away. */
export function asTyped(text: string): string {
  const [whole = '', ...behind] = text.replace(/[^\d.]/g, '').split('.')
  return behind.length ? `${whole}.${behind.join('').slice(0, 2)}` : whole
}
export const paiseIn = (typed: string): number | null => (/\d/.test(typed) ? Math.round(Number(typed) * 100) : null)
export const rupeesIn = (paise: number | null): string => (paise === null ? '' : paise % 100 ? (paise / 100).toFixed(2) : String(paise / 100))
