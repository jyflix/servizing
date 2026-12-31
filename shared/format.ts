/** `HR26CK4821` to `HR 26 CK 4821` for reading. */
export const fmtVehicle = (s: string): string => s.replace(/^([A-Z]{2})(\d{1,2})([A-Z]{1,3})?(\d{4})$/, (_, a, b, c, d) => [a, b, c, d].filter(Boolean).join(' '))
/** `98xxxxxx21`, for screens that should not show a full number. */
export const maskPhone = (s: string): string => (s.length === 10 ? `${s.slice(0, 2)}xxxxxx${s.slice(8)}` : s)
export const fmtPhone = (s: string): string => (s.length === 10 ? `${s.slice(0, 5)} ${s.slice(5)}` : s)
