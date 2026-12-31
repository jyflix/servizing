import { ArrowRight, CaretRight, CheckCircle, PencilSimple, RocketLaunch, UserPlus } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { memo, useState } from 'react'
import { Link, useViewTransitionState } from 'react-router'
import type { TreeId } from '@shared/catalog'
import { count, plural } from '@shared/money'
import { fmtDate } from '@shared/time'
import { useAct, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { goto } from '@/lib/nav'
import { spring } from '@/motion/tokens'
import { Avatar } from '@/ui/Avatar'
import { Button, ButtonLink } from '@/ui/Button'
import { CallButton } from '@/ui/Call'
import { Menu } from '@/ui/Menu'
import { Confirm } from '@/ui/Sheet'
import { EditSociety } from './EditSociety'
import { InviteSheet } from './InviteAdmin'
import { compared, views, type MeasureId, type Portfolio, type Society, type View } from './measures'
import { Stage, type From } from './Stage'
import { Strip } from './Strip'
import { FlagLine } from './Decisions'
import { kinds } from './words'

/** The society that has been asked to step forward: who it is, what is wrong there, and how it stands against the others. */
export const Forward = memo(function Forward({ society: s, portfolio, view, onView, from }: { society: Society; portfolio: Portfolio; view: View; onView: (id: MeasureId) => void; from: From }) {
  const to = `/hq/society/${s.id}`
  const going = useViewTransitionState(to)
  const [edit, setEdit] = useState(false)
  const [invite, setInvite] = useState(false)
  const flags = portfolio.attention.filter((a) => a.societyId === s.id)
  const unseen = s.attentionCount - flags.length
  return (
    <article aria-label={s.name} className="card relative">
      <style>{WALK_IN}</style>
      <div className="rounded-t-card" style={going ? { viewTransitionName: 'going-in' } : undefined}>
        <Stage society={{ id: s.id, tree: s.tree as TreeId, towers: s.towers }} lights={view.lights(s)} from={from}>
          <AnimatePresence initial={false} mode="popLayout">
            <motion.div key={s.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={{ ...spring.calm, delay: 0.05 }} className="absolute left-0 top-0 max-w-[62%] p-5">
              <h2 className="text-[1.75rem] font-[800] leading-[1.02] [font-stretch:114%]">{s.name}</h2>
              <p className="mt-1.5 t-label opacity-90">{s.city}, {s.state}</p>
              <p className="t-label opacity-90">{kinds[s.kind].label}, {plural(s.flats, 'flat')}</p>
            </motion.div>
          </AnimatePresence>
          <div className={cx('absolute right-2 top-2 z-20', 'text-inherit [&>button:hover]:bg-black/10 [&>button]:text-inherit')}>
            <Menu
              label={`More for ${s.name}`}
              items={[
                { label: 'Correct name, address or tree', icon: PencilSimple, onClick: () => setEdit(true) },
                { label: 'Invite another admin', icon: UserPlus, onClick: () => setInvite(true) },
              ]}
            />
          </div>
        </Stage>
      </div>

      <div className="p-5 pt-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          {s.admin ? (
            <div className="flex min-w-0 flex-1 basis-56 items-center gap-3">
              <Avatar name={s.admin.name} size={40} />
              <p className="min-w-0 leading-tight">
                <span className="block truncate font-[640]">{s.admin.name}</span>
                <span className="t-small text-ink-2">runs it, day to day</span>
              </p>
              <CallButton phone={s.admin.phone} name={s.admin.name} />
            </div>
          ) : (
            <div className="flex min-w-0 flex-1 basis-56 items-center gap-3">
              <p className="min-w-0 flex-1 font-[640] leading-snug">Nobody runs it yet</p>
              <Button size="s" tone="line" icon={UserPlus} onClick={() => setInvite(true)}>Invite an admin</Button>
            </div>
          )}
          <ButtonLink to={to} className="flex-1 basis-40 sm:flex-none">
            <span className="flex items-center gap-2">Go inside<ArrowRight size={18} weight="bold" aria-hidden /></span>
          </ButtonLink>
        </div>

        {s.status === 'onboarding' && <Opening society={s} />}

        {portfolio.societies.length > 1 || s.status === 'live' ? (
          <div className="mt-4 border-t border-line pt-3.5">
            <div className="mb-1 flex items-baseline justify-between gap-3">
              <h3 className="t-label font-[680]">{portfolio.societies.length > 1 ? 'Against the others' : 'This month against last'}</h3>
              {portfolio.societies.length > 1 && <p className="t-small text-ink-3">Further right is better. The ring is a month ago.</p>}
            </div>
            <ul>
              {compared.map((m) => {
                const shown = views.some((v) => v.id === m.id)
                return <Strip key={m.id} measure={m} society={s} all={portfolio.societies} on={view.id === m.id} onPick={shown ? () => onView(m.id) : undefined} />
              })}
            </ul>
          </div>
        ) : null}
        <div className="mt-3 border-t border-line pt-1">
          {flags.length > 0 ? (
            <ul className="ruled">
              {flags.slice(0, 4).map((f) => <FlagLine key={f.id} flag={f} />)}
              {flags.length + unseen > 4 && (
                <li>
                  <Link to={to} viewTransition onClick={() => goto('push')} className="flex min-h-11 items-center gap-1 t-label text-enamel-text">
                    {flags.length + unseen - 4} more inside <CaretRight size={14} weight="bold" aria-hidden />
                  </Link>
                </li>
              )}
            </ul>
          ) : (
            <p className="flex min-h-14 items-center gap-2.5 text-ink-2">
              <CheckCircle size={24} weight="duotone" className="shrink-0 text-go-text" aria-hidden />
              Nothing here needs head office today.
            </p>
          )}
        </div>

        <p className="mt-3 t-small text-ink-3">
          {count(s.occupied)} of {count(s.flats)} flats lived in.{s.liveOn && ` On the app since ${fmtDate(s.liveOn, { year: true })}.`}
        </p>
      </div>
      <EditSociety society={s} open={edit} onClose={() => setEdit(false)} />
      <InviteSheet society={invite ? { id: s.id, name: s.name } : null} onClose={() => setInvite(false)} />
    </article>
  )
})

/** Still being set up: residents cannot find it until head office opens it. */
function Opening({ society: s }: { society: Society }) {
  const api = useApi()
  const [ask, setAsk] = useState(false)
  const live = useAct(api.org.goLive.mutationOptions(), { touch: ['org'], feel: 'yes', done: `${s.name} is open to its residents`, onDone: () => setAsk(false) })
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3 rounded-control bg-enamel-soft py-3 pl-4 pr-3 text-enamel-text">
      <p className="min-w-0 flex-1 basis-52 t-label">Being set up. Residents cannot find it in the app yet.</p>
      <Button size="s" tone="line" icon={RocketLaunch} onClick={() => setAsk(true)}>Open it to residents</Button>
      <Confirm open={ask} onClose={() => setAsk(false)} tone="enamel" title={`Open ${s.name} to its residents?`} body="From now on they can find it by name and ask to join their flat. Every request still goes to the office first. It cannot be closed again." yes="Open it" busy={live.busy} onYes={() => void live.run({ societyId: s.id })} />
    </div>
  )
}

/** Going inside is walking up to the building: the picture grows past the edges as the society's own pages arrive. Coming back is the same walk, backwards. */
const WALK_IN = `
@media (prefers-reduced-motion: no-preference) {
  ::view-transition-group(going-in) { z-index: 3; animation-duration: 420ms; }
  ::view-transition-old(going-in) { transform-origin: 76% 82%; animation: going-in 420ms cubic-bezier(0.3, 0, 0.8, 0.15) both; }
  ::view-transition-new(going-in) { transform-origin: 76% 82%; animation: coming-out 380ms cubic-bezier(0.05, 0.7, 0.1, 1) both; }
}
@keyframes going-in { to { transform: scale(2.3); opacity: 0; } }
@keyframes coming-out { from { transform: scale(1.7); opacity: 0; } }
`
