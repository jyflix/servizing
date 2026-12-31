import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { useBase } from '@/app/base'
import { cx } from '@/lib/cx'
import { goto, useMorph } from '@/lib/nav'
import { Avatar } from '@/ui/Avatar'
import { CallButton } from '@/ui/Call'
import { Lamp, type Tone } from '@/ui/Lamp'

/** Somebody on the team in a list. The whole row opens their page, and the phone button still rings them. */
export function PersonRow({ id, name, photoId, phone, lamp, live, title, end, faded, attention }: { id: string; name: string; photoId: string | null; phone?: string; lamp?: Tone; live?: boolean; title: ReactNode; end?: ReactNode; faded?: boolean; attention?: boolean }) {
  const to = `${useBase()}/team/${id}`
  const morph = useMorph(to)
  return (
    <li className={cx('relative flex min-h-[4rem] items-center gap-3 px-4 py-2.5 transition-colors duration-100 hover:bg-slab/50 active:bg-slab', attention && 'bg-bay-soft')}>
      <span className={cx('relative shrink-0', faded && 'opacity-60')} style={morph}>
        <Avatar name={name} photoId={photoId} size={42} />
        {lamp && <span className="absolute -bottom-1 -right-1 grid size-[1.05rem] place-items-center rounded-full bg-card"><Lamp tone={lamp} live={live} size={10} /></span>}
      </span>
      <span className="min-w-0 flex-1">
        <Link to={to} viewTransition onClick={() => goto('push')} className={cx('block font-[640] leading-snug outline-none after:absolute after:inset-0 after:content-[""] focus-visible:after:outline-[2.5px] focus-visible:after:-outline-offset-2 focus-visible:after:outline-enamel-text [overflow-wrap:anywhere]', faded && 'text-ink-2')}>{name}</Link>
        <span className="mt-0.5 block t-small text-ink-2 [overflow-wrap:anywhere]">{title}</span>
      </span>
      {end && <span className="shrink-0 text-right">{end}</span>}
      {phone && <CallButton phone={phone} name={name} className="relative" />}
    </li>
  )
}
