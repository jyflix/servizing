import { ArrowLeft, Check } from '@phosphor-icons/react'
import { messages } from '@shared/messages'
import { fmtTime } from '@shared/time'
import { Mark } from '@/art/Logo'
import { useNow } from '@/lib/hooks'
import { Button } from '@/ui/Button'
import { NoticePaper } from './NoticePaper'
import type { Notice } from './words'

const WIDE = 390
const SHOWN = 330

/** What will land on a resident's phone: the alert as it pops up, and the notice as it opens. Drawn with the very same parts. */
export function PhonePreview({ notice }: { notice: Notice }) {
  const now = useNow(30_000)
  const alert = messages.notice({ title: notice.title || 'Title', body: notice.body || 'The words of the notice' }).en
  return (
    <div className="mx-auto w-fit" aria-label="How it looks on a phone" role="img">
      <div className="rounded-[2.75rem] bg-[light-dark(#0f1714,#33423b)] p-[0.6rem] shadow-lift" inert>
        <div className="relative overflow-hidden rounded-[2.2rem] bg-paper" style={{ width: SHOWN, height: 620 }}>
          <div className="origin-top-left" style={{ width: WIDE, height: 620 * (WIDE / SHOWN), transform: `scale(${SHOWN / WIDE})` }}>
            <div className="flex h-full flex-col">
              <p className="flex shrink-0 items-center justify-between px-7 pt-3 font-[680] t-num"><span>{fmtTime(now).replace(/ .m$/, '')}</span><span className="h-6 w-24 rounded-full bg-[#0f1714]" /><span className="h-3 w-6 rounded-[4px] border-2 border-ink" /></p>
              <div className="shrink-0 px-3 pt-3">
                <div className="flex items-start gap-3 rounded-[1.4rem] bg-raised p-3.5 shadow-lift">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white"><Mark size={30} /></span>
                  <p className="min-w-0 flex-1 leading-snug">
                    <span className="flex items-baseline justify-between gap-2"><span className="min-w-0 truncate font-[700]">{alert.title}</span><span className="shrink-0 text-ink-3 t-small">now</span></span>
                    <span className="line-clamp-2 text-ink-2 t-label [overflow-wrap:anywhere]">{alert.body}</span>
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-3 px-4 pb-2 pt-4"><ArrowLeft size={23} weight="bold" /><span className="t-title">Notice</span></div>
              <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6"><NoticePaper notice={notice} still>{notice.asksRsvp && <Asks />}</NoticePaper></div>
              {notice.needsAck && <div className="shrink-0 bg-paper px-4 pb-7 pt-2"><Button size="l" full icon={Check}>I have read this</Button></div>}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

const Asks = () => (
  <div className="mt-6 border-t border-line pt-5">
    <p className="t-heading">Are you coming?</p>
    <div className="mt-3 grid grid-cols-2 gap-2.5 text-center font-[660]"><span className="rounded-2xl bg-slab py-4">Coming</span><span className="rounded-2xl bg-slab py-4">Not coming</span></div>
  </div>
)
