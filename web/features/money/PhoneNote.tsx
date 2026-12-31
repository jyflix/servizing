import { brand } from '@shared/brand'
import { Mark } from '@/art/Logo'

/** A message on somebody's lock screen, before it is sent. Give it the words from `shared/messages`, so it cannot differ from what goes out. */
export function PhoneNote({ title, body, lang, caption }: { title: string; body: string; lang: 'en' | 'hi'; caption?: string }) {
  return (
    <figure>
      <div className="rounded-card bg-gradient-to-b from-[#2c3f86] to-[#7d5c78] px-4 pb-6 pt-7">
        <div className="scheme-light flex items-start gap-3 rounded-[1.25rem] bg-white/95 p-3.5 shadow-lift" lang={lang}>
          <span className="shrink-0"><Mark size={38} /></span>
          <div className="min-w-0 flex-1 leading-snug">
            <p className="flex justify-between gap-3 t-small text-ink-3"><span>{lang === 'hi' ? brand.nameHi : brand.name}</span><span>{lang === 'hi' ? 'अभी' : 'now'}</span></p>
            <p className="mt-0.5 font-[700] [overflow-wrap:anywhere]">{title}</p>
            <p className="t-label font-[480] [overflow-wrap:anywhere]">{body}</p>
          </div>
        </div>
      </div>
      {caption && <figcaption className="mt-2 text-center t-small text-ink-3">{caption}</figcaption>}
    </figure>
  )
}
