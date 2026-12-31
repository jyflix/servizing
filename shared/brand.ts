/**
 * The product's public name and voice live here and nowhere else.
 * Rename the app by changing this file (or set VITE_APP_NAME / APP_NAME at build and run time).
 */
const fromEnv = (): string | undefined => {
  try {
    const viteName = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_APP_NAME
    if (viteName) return viteName
  } catch {
    /* not running under Vite */
  }
  return (typeof process !== 'undefined' && process.env?.APP_NAME) || undefined
}

export const brand = {
  name: fromEnv() ?? 'Chowk',
  nameHi: fromEnv() ?? 'चौक',
  tagline: 'Residents, guards, crew and the office, on one live system.',
  taglineHi: 'निवासी, गार्ड, स्टाफ़ और ऑफ़िस, सब एक साथ।',
  themeColor: '#1D3BA8',
} as const
