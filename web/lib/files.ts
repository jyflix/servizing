import { useEffect, useState } from 'react'
import { sayUnreached } from './api'
import { sayHere } from './i18n'
import { authHeaders, session } from './session'

export type PhotoKind = 'ticket' | 'visitor' | 'parcel' | 'helper' | 'avatar' | 'document' | 'bill' | 'payment' | 'patrol' | 'incident' | 'upkeep'

/** Shrinks a phone photo from megabytes to about 150 KB before it leaves the phone. */
export async function shrink(file: Blob, max = 1400): Promise<Blob> {
  if (!file.type.startsWith('image/')) return file
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const small = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.78))
  return small ?? file
}

/** Uploads a photo or a PDF and returns its id. Throws a sentence people can read. */
export async function upload(file: File | Blob, kind: PhotoKind, name = ''): Promise<string> {
  let body: Blob
  try {
    body = await shrink(file)
  } catch {
    throw new Error(sayHere('We could not read that photo. Please try another.', 'यह फ़ोटो नहीं खुली। दूसरी चुनें।'))
  }
  const res = await session.transport.fetch(`/api/files?kind=${kind}&name=${encodeURIComponent(name)}`, { method: 'POST', headers: { ...authHeaders(), 'content-type': body.type || 'application/octet-stream' }, body }).catch(() => {
    throw new Error(sayUnreached())
  })
  const out = (await res.json().catch(() => null)) as { id?: string; message?: string } | null
  if (!res.ok || !out?.id) throw new Error(out?.message ?? sayHere('The upload did not go through. Please try again.', 'फ़ोटो नहीं पहुंची। फिर कोशिश करें।'))
  cache.set(out.id, URL.createObjectURL(body))
  return out.id
}

const cache = new Map<string, string>()
const loading = new Map<string, Promise<string>>()

async function load(id: string): Promise<string> {
  const res = await session.transport.fetch(`/api/files/${id}`, { headers: authHeaders() })
  if (!res.ok) throw new Error('missing')
  const url = URL.createObjectURL(await res.blob())
  cache.set(id, url)
  return url
}

/** An address an `<img>` can use, or null while it loads or when it is gone. */
export function useFileUrl(id: string | null | undefined): { url: string | null; failed: boolean } {
  const direct = !session.transport.virtual && !session.token
  const [state, setState] = useState<{ id: string | null; url: string | null; failed: boolean }>({ id: null, url: null, failed: false })
  useEffect(() => {
    if (!id || direct || cache.has(id)) return
    let on = true
    const job = loading.get(id) ?? load(id)
    loading.set(id, job)
    job.then(
      (url) => on && setState({ id, url, failed: false }),
      () => on && setState({ id, url: null, failed: true }),
    ).finally(() => loading.delete(id))
    return () => {
      on = false
    }
  }, [id, direct])
  if (!id) return { url: null, failed: false }
  if (cache.has(id)) return { url: cache.get(id)!, failed: false }
  if (direct) return { url: `/api/files/${id}`, failed: false }
  return state.id === id ? state : { url: null, failed: false }
}
