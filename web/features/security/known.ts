import { sha256 } from '@shared/ids'

/**
 * Which point a sticker belongs to, learnt from the stickers this phone has read before. In a basement without signal it lets the
 * guard see the right name at once. Only a fingerprint of each code is kept, so nobody can copy the codes out of the phone.
 */
const SHELF = 'known-stickers'
const MOST = 200

function load(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(SHELF) ?? '{}') as Record<string, string>
  } catch {
    return {}
  }
}
/** Browsers only hash on a safe connection. Without one the app simply does not know. */
const print = async (code: string): Promise<string | null> => (await sha256(code).catch(() => null))?.slice(0, 24) ?? null

export async function whose(code: string): Promise<string | null> {
  const key = await print(code)
  return key ? (load()[key] ?? null) : null
}
export async function remember(code: string, pointId: string): Promise<void> {
  const key = await print(code)
  if (!key) return
  try {
    const all = Object.entries(load()).filter(([k, id]) => k !== key && id !== pointId)
    localStorage.setItem(SHELF, JSON.stringify(Object.fromEntries([...all.slice(1 - MOST), [key, pointId]])))
  } catch {
    /* storage blocked */
  }
}

/** Phones without a scanner of their own download one the first time. That has to happen at the gate, not in the basement. */
export function fetchReader(): void {
  if ('BarcodeDetector' in window) return
  void Promise.all([import('barcode-detector/ponyfill'), import('zxing-wasm/reader/zxing_reader.wasm?url').then((m) => fetch(m.default))]).catch(() => {})
}
