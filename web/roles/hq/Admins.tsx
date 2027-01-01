import { ArrowsClockwise, Buildings, LinkSimple, UserPlus } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { fmtPhone } from '@shared/format'
import { plural } from '@shared/money'
import { DAY } from '@shared/time'
import { TopActions } from '@/app/Shell'
import { useAct, useApi, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useNow, useWide } from '@/lib/hooks'
import { goto, useSearchBox } from '@/lib/nav'
import { Avatar } from '@/ui/Avatar'
import { Button, ButtonLink, IconButton } from '@/ui/Button'
import { CallButton } from '@/ui/Call'
import { Await, Empty, SkeletonRows } from '@/ui/Feedback'
import { SearchInput } from '@/ui/Form'
import { Status } from '@/ui/Lamp'
import { Page } from '@/ui/Page'
import { Sheet } from '@/ui/Sheet'
import { AddColleague, Colleagues, OnlyYou } from './Colleagues'
import { TreeDot } from './Compare'
import { InviteSheet } from './InviteAdmin'
import { JoinLink, type Seat } from './JoinLink'
import { seen } from './words'

type Place = Out['org']['admins'][number]
type Person = Place['admins'][number]

/** After this long without a sign of an admin, head office may want to ring. */
const QUIET_DAYS = 7
const SEARCH_FROM = 9

/** Who runs which society, whether they have been seen, the societies that nobody runs yet, and who else is at head office. */
export function Admins() {
  const api = useApi()
  const wide = useWide()
  const q = useQuery(api.org.admins.queryOptions())
  const colleagues = useQuery(api.org.colleagues.queryOptions()).data
  const [adding, setAdding] = useState(false)
  const { text, setText } = useSearchBox()
  const [invite, setInvite] = useState<{ id: string; name: string } | null>(null)
  const [link, setLink] = useState<{ seat: Seat; society: string } | null>(null)
  const active = (s: Place) => s.admins.filter((a) => a.status === 'active')
  const people = new Set(q.data?.flatMap((s) => active(s).map((a) => a.userId))).size
  const list = useMemo(() => {
    const want = text.trim().toLowerCase()
    return (q.data ?? []).filter((s) => !want || [s.society, s.city, s.code, ...s.admins.flatMap((a) => [a.name, a.phone])].some((x) => x.toLowerCase().includes(want)))
  }, [q.data, text])
  const empty = list.filter((s) => !active(s).length)
  const run = list.filter((s) => active(s).length)
  return (
    <Page wide title="Admins" sub={q.data && `${plural(people, 'person', 'people')} running ${plural(q.data.length, 'society', 'societies')}`} actions={wide ? undefined : <TopActions />}>
      {colleagues?.length === 1 && <OnlyYou onAdd={() => setAdding(true)} />}
      <Await query={q} skeleton={<SkeletonRows rows={6} />} empty={<Empty icon={Buildings} title="No societies yet" action={<ButtonLink to="/hq/new">Set up a society</ButtonLink>}>Each society gets its admin when you set it up.</Empty>}>
        {(all) => (
          <div className="space-y-6">
            {all.length >= SEARCH_FROM && <SearchInput value={text} onChange={setText} placeholder="Society, name or number" className="min-[900px]:max-w-80" />}
            {empty.length > 0 && (
              <section aria-label="Societies without an admin" className="overflow-clip rounded-card bg-bay-soft text-bay-text">
                <h2 className="px-4 pt-4 t-heading">Nobody runs {empty.length === 1 ? 'this one' : `these ${empty.length}`} yet</h2>
                <ul>
                  {empty.map((s) => (
                    <li key={s.societyId} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3.5">
                      <Name place={s} className="flex-1 basis-48" />
                      <Button icon={UserPlus} onClick={() => setInvite({ id: s.societyId, name: s.society })} className="max-[480px]:w-full">Invite an admin</Button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {run.length > 0 && (
              <ul className="card @container ruled overflow-clip">
                {run.map((s) => (
                  <li key={s.societyId} className="gap-x-6 px-4 py-3.5 @min-[50rem]:grid @min-[50rem]:grid-cols-[minmax(0,17rem)_minmax(0,1fr)_auto] @min-[50rem]:items-start @min-[50rem]:px-5">
                    <div className="flex items-center gap-2">
                      <Name place={s} className="flex-1 @min-[50rem]:min-h-12" />
                      <IconButton icon={UserPlus} label={`Invite another admin for ${s.society}`} onClick={() => setInvite({ id: s.societyId, name: s.society })} className="-mr-1 text-enamel-text @min-[50rem]:hidden" />
                    </div>
                    <ul className="mt-2.5 space-y-3.5 @min-[50rem]:mt-0">
                      {s.admins.map((a) => <Admin key={a.membershipId} person={a} society={{ id: s.societyId, name: s.society }} onLink={(seat) => setLink({ seat, society: s.society })} />)}
                    </ul>
                    <Button size="s" tone="ghost" icon={UserPlus} onClick={() => setInvite({ id: s.societyId, name: s.society })} className="mt-1 @max-[50rem]:hidden">Invite another</Button>
                  </li>
                ))}
              </ul>
            )}
            {!list.length && <div className="card"><Empty title="Nobody by that name" action={<Button tone="slab" onClick={() => setText('')}>Show everyone</Button>}>Try the society, or part of the number.</Empty></div>}
          </div>
        )}
      </Await>
      {colleagues && colleagues.length > 1 && <Colleagues people={colleagues} onAdd={() => setAdding(true)} />}
      <AddColleague open={adding} onClose={() => setAdding(false)} people={colleagues ?? []} />
      <InviteSheet society={invite} onClose={() => setInvite(null)} />
      <LinkSheet link={link} onClose={() => setLink(null)} />
    </Page>
  )
}

const Name = ({ place: s, className }: { place: Place; className?: string }) => (
  <Link to={`/hq/society/${s.societyId}`} viewTransition onClick={() => goto('push')} className={cx('group flex min-w-0 items-center gap-3', className)}>
    <TreeDot tree={s.tree} />
    <span className="min-w-0 leading-tight">
      <span className="block truncate font-[700] underline-offset-4 group-hover:underline">{s.society}</span>
      <span className="block truncate t-small opacity-80">{s.city}{s.status === 'onboarding' && ', being set up'}</span>
    </span>
  </Link>
)

function Admin({ person: a, society, onLink }: { person: Person; society: { id: string; name: string }; onLink: (seat: Seat) => void }) {
  const api = useApi()
  const now = useNow(60_000)
  // The old link dies when a new one is made, so this is a button to press and not something a page does by itself.
  const renew = useAct(api.org.inviteAdmin.mutationOptions(), { touch: ['org'], onDone: onLink })
  // Where no codes are sent, a forgotten PIN leaves no other way in.
  const codes = useQuery(api.auth.status.queryOptions(undefined, { staleTime: Infinity })).data?.canSendCodes ?? true
  const link = <Button size="s" tone="ghost" className="max-[480px]:-ml-3.5 min-[481px]:-mr-3.5" icon={a.joining === 'invited' ? LinkSimple : ArrowsClockwise} busy={renew.busy} onClick={() => void renew.run({ societyId: society.id, name: a.name, phone: a.phone })}>Make a new link</Button>
  const away = a.lastSeenAt ? Math.floor((now - a.lastSeenAt.getTime()) / DAY) : null
  const gone = a.status === 'suspended'
  return (
    <li className={cx('flex flex-wrap items-center gap-x-3 gap-y-2 min-[481px]:flex-nowrap', gone && 'opacity-80')}>
      <Avatar name={a.name} size={42} />
      <div className="min-w-32 flex-1 basis-32 leading-tight">
        <p className="font-[640] leading-tight [overflow-wrap:anywhere]">{a.name}</p>
        <p className="mt-0.5 t-small text-ink-2 t-num">+91 {fmtPhone(a.phone)}</p>
      </div>
      <div className="t-label text-ink-2 max-[480px]:order-last max-[480px]:w-full max-[480px]:pl-[3.375rem] min-[481px]:max-w-[13rem] min-[481px]:text-right">
        {gone ? (
          <Status tone="off">No longer has access</Status>
        ) : a.joining === 'joined' && a.lastSeenAt ? (
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 min-[481px]:justify-end">
            {away! >= QUIET_DAYS ? <span className="font-[640] text-bay-text">Not seen for {plural(away!, 'day')}</span> : <span>Last here {seen(a.lastSeenAt, now)}</span>}
            {!codes && link}
          </span>
        ) : (
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 min-[481px]:justify-end">
            <Status tone={a.joining === 'invited' ? 'enamel' : 'stop'}>{a.joining === 'invited' ? 'Has not opened the link yet' : 'The link ran out unopened'}</Status>
            {link}
          </span>
        )}
      </div>
      {!gone && <CallButton phone={a.phone} name={a.name} />}
    </li>
  )
}
function LinkSheet({ link, onClose }: { link: { seat: Seat; society: string } | null; onClose: () => void }) {
  const [kept, setKept] = useState(link)
  if (link && link !== kept) setKept(link)
  return (
    <Sheet open={Boolean(link)} onClose={onClose} title={kept ? `A new link for ${kept.seat.name.split(' ')[0]}` : ''} sub="The one before it has stopped working.">
      {kept && <div className="space-y-6 pb-2"><JoinLink seat={kept.seat} society={kept.society} /><Button tone="slab" full onClick={onClose}>Done</Button></div>}
    </Sheet>
  )
}
