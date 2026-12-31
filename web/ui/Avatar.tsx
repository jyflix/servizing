import { cx } from '@/lib/cx'
import { useFileUrl } from '@/lib/files'

/** Uniform cloth colours. A person keeps theirs everywhere. */
const cloth = [
  ['#DCE4FA', '#1D3BA8'], ['#FBE3C2', '#7A4A00'], ['#D9EDDF', '#12613A'], ['#F6DCE9', '#8A2C66'], ['#D8ECF2', '#0F6076'], ['#F9DDD5', '#9A2C18'], ['#E9E1F5', '#573690'], ['#E6E8D3', '#55601A'],
] as const
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)
export const initials = (name: string): string => {
  const words = name.trim().split(/\s+/).filter(Boolean)
  return ((words[0]?.[0] ?? '?') + (words.length > 1 ? words[words.length - 1]![0] : '')).toUpperCase()
}

export function Avatar({ name, photoId, size = 40, className }: { name: string; photoId?: string | null; size?: number; className?: string }) {
  const { url } = useFileUrl(photoId)
  const [bg, fg] = cloth[hash(name) % cloth.length]!
  return (
    <span className={cx('relative grid shrink-0 place-items-center overflow-hidden rounded-[32%] font-bold [font-stretch:90%]', className)} style={{ width: size, height: size, fontSize: size * 0.4, background: bg, color: fg }} aria-hidden>
      {url ? <img src={url} alt="" className="absolute inset-0 size-full object-cover" /> : <span className="relative top-[0.05em]">{initials(name)}</span>}
    </span>
  )
}
