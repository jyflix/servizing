import { CaretDown, UserFocus } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useAct, useApi, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWords } from '@/lib/i18n'
import { Avatar } from '@/ui/Avatar'
import { Spinner } from '@/ui/Button'
import { Await, Empty, Skeleton } from '@/ui/Feedback'
import { Sheet } from '@/ui/Sheet'
import { useKeep } from './acts'
import { firstOf, reasonIn, type Detail } from './words'

type Candidate = Out['tickets']['candidates'][number]

/** Who could take this, best first, each with the plain reason they are where they are. One tap gives it to them. */
export function Candidates({ ticketId, onGiven, few = 3 }: { ticketId: string; onGiven?: (now: Detail) => void; few?: number }) {
  const api = useApi()
  const { t } = useWords()
  const keep = useKeep()
  const [all, setAll] = useState(false)
  const [asked, setAsked] = useState<string | null>(null)
  const q = useQuery(api.tickets.candidates.queryOptions({ ticketId }, { staleTime: 0 }))
  const assign = useAct(api.tickets.assign.mutationOptions(), {
    touch: ['tickets', 'team'],
    feel: 'yes',
    done: (now) => (now.assignee ? t(`Given to ${now.assignee.name}`, `${now.assignee.name} को सौंपा`) : null),
    onDone: (now) => {
      keep(now)
      onGiven?.(now)
    },
  })
  return (
    <Await query={q} skeleton={<div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[4.25rem]" />)}</div>} empty={<Empty compact icon={UserFocus} title={t('No crew here yet', 'अभी कोई टीम नहीं')}>{t('Add maintenance staff first, then give out the work.', 'पहले मेंटेनेंस स्टाफ़ जोड़ें।')}</Empty>}>
      {(list) => {
        const fits = list.filter((c) => c.fits || c.current)
        const lead = Math.max(few, Math.min(fits.length, 5))
        const shown = all ? list : list.slice(0, lead)
        return (
          <div>
            <ol className="card ruled overflow-clip">
              {shown.map((c, i) => (
                <Person key={c.userId} who={c} rank={i + 1} busy={assign.busy && asked === c.userId} off={assign.busy} onGive={() => { setAsked(c.userId); void assign.run({ ticketId, userId: c.userId }) }} />
              ))}
            </ol>
            {!all && list.length > shown.length && (
              <button type="button" onClick={() => setAll(true)} className="mt-1 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl t-label text-enamel-text hover:bg-slab/60">
                {t(`${list.length - shown.length} more people`, `${list.length - shown.length} और लोग`)}
                <CaretDown size={15} weight="bold" aria-hidden />
              </button>
            )}
          </div>
        )
      }}
    </Await>
  )
}

function Person({ who: c, rank, busy, off, onGive }: { who: Candidate; rank: number; busy: boolean; off: boolean; onGive: () => void }) {
  const { t } = useWords()
  const best = rank === 1 && c.fits
  // Somebody who is not here can still be asked, so the reason has to stay readable. Only the face steps back.
  const away = !c.here && !c.current
  return (
    <li>
      <button type="button" disabled={off || c.current} onClick={onGive} aria-label={t(`Give it to ${c.name}. ${c.reason}`, `${c.name} को दें। ${reasonIn(c.reason, t)}`)} className="group flex min-h-[4.25rem] w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors duration-100 hover:bg-slab/50 active:bg-slab disabled:cursor-default">
        <span className="w-4 shrink-0 text-center t-label text-ink-3 t-num" aria-hidden>{rank}</span>
        <Avatar name={c.name} photoId={c.photoId} size={42} className={away ? 'opacity-60' : undefined} />
        <span className="min-w-0 flex-1">
          <span className={cx('block truncate font-[650] leading-snug', away && 'text-ink-2')}>{c.name}</span>
          <span className="block t-small leading-snug text-ink-2">{reasonIn(c.reason, t)}</span>
        </span>
        <span className={cx('grid min-h-9 min-w-14 shrink-0 place-items-center rounded-xl px-3 font-[650] t-label', c.current ? 'text-ink-3' : best ? 'bg-enamel text-white enamelled' : 'bg-slab group-hover:bg-slab-2')}>{busy ? <Spinner size={18} /> : c.current ? t('Has it', 'इनके पास') : t('Give', 'दें')}</span>
      </button>
    </li>
  )
}

/** The same choice, for a card on the board. Works from the keyboard, where dragging does not. */
export function AssignSheet({ ticket, onClose }: { ticket: { id: string; title: string; assignee: { name: string } | null; unit: string | null; place: string } | null; onClose: () => void }) {
  const { t } = useWords()
  const [kept, setKept] = useState(ticket)
  if (ticket && ticket !== kept) setKept(ticket)
  if (!kept) return null
  return (
    <Sheet open={Boolean(ticket)} onClose={onClose} title={kept.assignee ? t(`Move it from ${firstOf(kept.assignee.name)} to`, `${firstOf(kept.assignee.name)} से किसको दें?`) : t('Who should go?', 'कौन जाए?')} sub={`${kept.unit ?? kept.place}, ${kept.title}`} width={480}>
      <div className="pb-2">
        <Candidates ticketId={kept.id} few={5} onGiven={onClose} />
      </div>
    </Sheet>
  )
}
