import { CheckCircle, PaperPlaneTilt, Trash } from '@phosphor-icons/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { motion } from 'motion/react'
import { useMemo, useState } from 'react'
import type { TreeId } from '@shared/catalog'
import { count, percent, plural } from '@shared/money'
import { dayPart, fmtWhen } from '@shared/time'
import { lights } from '@/art/light'
import { sayError, useApi } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useNow, useWide } from '@/lib/hooks'
import { toast } from '@/lib/toast'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Skeleton, SkeletonRows, Trouble } from '@/ui/Feedback'
import { Ticker } from '@/ui/Moments'
import { Confirm, Sheet } from '@/ui/Sheet'
import { Row, Rows, Section } from '@/ui/Surface'
import { TreeDot } from './Compare'
import { noticesOf, takeDown, useReaders, type Copy, type Readers } from './inside'
import type { Society } from './measures'
import { Street, useTall, type Plot } from './Street'

export interface Sent {
  title: string
  at: Date
  by: string
  /** `every society`, `Neem Grove and Champa Vihar` */
  to: string
  /** How many people, when it has only just gone. */
  reach?: number
  copies: Copy[]
}
const whole = (n: number) => count(Math.round(n))

/** It has gone. The street goes dark, and a window lights for every reader. */
export function SentNow({ sent, societies, onAgain }: { sent: Sent; societies: Society[]; onAgain: () => void }) {
  const wide = useWide()
  const light = lights[dayPart(useNow(60_000))]
  const [words, tall] = useTall<HTMLElement>()
  const readers = useReaders(sent.copies)
  const reached = societies.filter((s) => sent.copies.some((c) => c.societyId === s.id))
  const plots = useMemo(
    (): Plot[] =>
      reached.map((s) => {
        const r = readers.by.get(s.id)
        const windows = s.towers.reduce((n, t) => n + t.floors * t.perFloor, 0)
        return { id: s.id, name: s.name, city: s.city, tree: s.tree as TreeId, towers: s.towers, tone: null, lights: { lit: r?.reach ? (r.read / r.reach) * windows : 0 }, figure: !r ? 'Sent' : r.reach ? `${r.read} of ${r.reach} read` : 'Nobody yet' }
      }),
    [reached, readers.by],
  )
  return (
    <div className="mx-auto w-full max-w-[110rem]">
      <Street plots={plots} picked={[]} onPick={() => {}} label="Who has read it" headroom={Math.max(wide ? 110 : 128, tall + 10)}>
        <header ref={words} className={cx('absolute inset-x-0 top-0 px-4 pt-[calc(1rem+var(--safe-top))] md:px-6 md:pt-5', light.dark ? 'text-white' : 'text-[#14201a]')}>
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex items-center gap-1.5 t-label font-[660]"><CheckCircle size={20} weight="fill" aria-hidden />Sent to {sent.to}</motion.p>
          <motion.h1 initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={spring.calm} className="mt-1 text-[clamp(1.6rem,1.1rem+1.6vw,2.4rem)] font-[800] leading-[1.04] [font-stretch:115%]">
            On <Ticker value={sent.reach ?? 0} format={whole} /> phones
          </motion.h1>
          <p className="mt-1 t-label opacity-90">Each window that lights up is somebody who has read it.</p>
        </header>
      </Street>
      <div className="mx-auto max-w-3xl space-y-6 px-4 pb-12 pt-6 md:px-6">
        <p className="px-1 t-title">{sent.title}</p>
        <ReaderRows sent={sent} societies={societies} readers={readers} />
        <Button size="l" full onClick={onAgain}>Write another</Button>
      </div>
    </div>
  )
}

function ReaderRows({ sent, societies, readers }: { sent: Sent; societies: Society[]; readers: ReturnType<typeof useReaders> }) {
  if (readers.failed) return <Trouble compact error={new Error('We could not find out who has read it.')} retry={readers.retry} />
  const all = [...readers.by.values()].filter((r): r is Readers => Boolean(r))
  const sum = (k: keyof Readers) => all.reduce((n, r) => n + r[k], 0)
  return (
    <div>
      <ul className="card ruled overflow-clip">
        {sent.copies.map(({ societyId }) => {
          const s = societies.find((x) => x.id === societyId)
          const r = readers.by.get(societyId)
          if (!s) return null
          return (
            <li key={societyId} className="px-4 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className="flex min-w-0 items-center gap-2 font-[620]"><TreeDot tree={s.tree} /><span className="truncate">{s.name}</span></span>
                {r ? <span className="shrink-0 t-num">{r.reach ? <><b className="font-[720]">{percent(r.read, r.reach)}</b> <span className="ml-1 t-small text-ink-2">{count(r.read)} of {count(r.reach)}</span></> : <span className="t-small text-ink-2">Nobody to read it</span>}</span> : <Skeleton className="h-4 w-20" />}
              </div>
              <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-slab"><motion.span initial={false} animate={{ scaleX: r?.reach ? r.read / r.reach : 0 }} transition={spring.calm} className="block h-full origin-left rounded-full bg-go" /></span>
              {r && (r.acknowledged > 0 || r.coming > 0) && <p className="mt-1.5 t-small text-ink-2">{[r.acknowledged > 0 && `${count(r.acknowledged)} confirmed`, r.coming > 0 && `${count(r.coming)} coming`].filter(Boolean).join(', ')}</p>}
            </li>
          )
        })}
      </ul>
      {all.length > 1 && !readers.pending && <p className="mt-3 px-1 font-[640]">{count(sum('read'))} of {count(sum('reach'))} people have read it.</p>}
    </div>
  )
}

/** What head office has sent before, newest first. Pieced together from the societies' own boards and the history, because nothing keeps the list in one place. */
export function SentBefore({ societies }: { societies: Society[] }) {
  const api = useApi()
  const [open, setOpen] = useState<Sent | null>(null)
  const first = societies[0]!.id
  // A notice to everybody hangs on every board, so any one of them will do.
  const boards = useQuery({
    queryKey: [['community', 'notices'], { headOffice: first }],
    queryFn: async () => (await Promise.all([noticesOf(first, 'all'), noticesOf(first, 'archive')])).flatMap((x) => x.items.filter((n) => n.fromHeadOffice)),
  })
  const history = useQuery(api.org.audit.queryOptions({ search: 'sent "' }))
  const list = useMemo((): (Sent & { key: string; find?: boolean })[] => {
    const all = (boards.data ?? []).map((n) => ({ key: n.id, title: n.title, at: n.createdAt, by: n.by, to: 'every society', copies: societies.map((s) => ({ societyId: s.id, noticeId: n.id })) }))
    const some = (history.data?.items ?? [])
      .filter((i) => i.action === 'notice.broadcast' && !i.summary.endsWith(' to every society'))
      .map((i) => {
        const said = /^.*? sent "(.*)" to (.+)$/s.exec(i.summary)
        return { key: i.id, title: said?.[1] ?? i.summary, at: i.at, by: i.who, to: said?.[2] ?? 'some societies', copies: [], find: true }
      })
    return [...all, ...some].sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 30)
  }, [boards.data, history.data, societies])
  if (boards.isPending || history.isPending) return <Section title="Sent before"><SkeletonRows rows={2} /></Section>
  if (boards.isLoadingError && history.isLoadingError) return <Section title="Sent before"><div className="card"><Trouble compact error={boards.error} retry={() => { void boards.refetch(); void history.refetch() }} /></div></Section>
  return (
    <Section title="Sent before" count={list.length || undefined}>
      {list.length ? (
        <Rows>
          {list.map((s) => <Row key={s.key} title={s.title} sub={`${fmtWhen(s.at)}, to ${s.to}, by ${s.by}`} onClick={() => setOpen(s)} chevron />)}
        </Rows>
      ) : (
        <p className="card flex items-center gap-3 p-4 text-ink-2"><PaperPlaneTilt size={24} weight="duotone" className="shrink-0" aria-hidden />What you send is kept here, with who has read it.</p>
      )}
      <SentSheet sent={open} societies={societies} onClose={() => setOpen(null)} />
    </Section>
  )
}

function SentSheet({ sent, societies, onClose }: { sent: (Sent & { key?: string; find?: boolean }) | null; societies: Society[]; onClose: () => void }) {
  const [kept, setKept] = useState(sent)
  if (sent && sent !== kept) setKept(sent)
  return (
    <Sheet open={Boolean(sent)} onClose={onClose} kind="side" title={kept?.title} sub={kept && `${fmtWhen(kept.at)}, to ${kept.to}, by ${kept.by}`}>
      {kept && (kept.find ? <Found sent={kept} societies={societies} onClose={onClose} /> : <Reading sent={kept} societies={societies} onClose={onClose} />)}
    </Sheet>
  )
}

/** The copies of a notice sent to some societies: each board is asked for the one with this title from that minute. */
function Found({ sent, societies, onClose }: { sent: Sent; societies: Society[]; onClose: () => void }) {
  const q = useQuery({
    queryKey: [['community', 'notices'], { copies: sent.title, at: sent.at.getTime() }],
    queryFn: async (): Promise<Copy[]> => {
      const boards = await Promise.all(societies.map(async (s) => {
        const mine = (n: { title: string; createdAt: Date; fromHeadOffice: boolean }) => !n.fromHeadOffice && n.title === sent.title && Math.abs(n.createdAt.getTime() - sent.at.getTime()) < 60_000
        const up = (await noticesOf(s.id, 'all')).items.find(mine) ?? (await noticesOf(s.id, 'archive')).items.find(mine)
        return up ? { societyId: s.id, noticeId: up.id } : null
      }))
      return boards.filter((c): c is Copy => c !== null)
    },
  })
  if (q.isPending) return <SkeletonRows rows={3} />
  if (q.isLoadingError) return <Trouble compact error={q.error} retry={() => void q.refetch()} />
  if (!q.data.length) return <p className="py-6 text-center text-ink-2">It has been taken down since.</p>
  return <Reading sent={{ ...sent, copies: q.data }} societies={societies} onClose={onClose} />
}

function Reading({ sent, societies, onClose }: { sent: Sent; societies: Society[]; onClose: () => void }) {
  const queryClient = useQueryClient()
  const readers = useReaders(sent.copies)
  const [ask, setAsk] = useState(false)
  const [busy, setBusy] = useState(false)
  const remove = async () => {
    setBusy(true)
    try {
      // The same notice on every board goes with one word. Copies are taken down one by one.
      for (const c of sent.copies.filter((x, i) => sent.copies.findIndex((y) => y.noticeId === x.noticeId) === i)) await takeDown(c)
      toast('Taken down everywhere', { tone: 'good' })
      onClose()
    } catch (e) {
      toast(sayError(e), { tone: 'bad' })
    } finally {
      setBusy(false)
      setAsk(false)
      void queryClient.invalidateQueries({ queryKey: [['community']] })
    }
  }
  return (
    <div className="space-y-6 pb-2">
      <ReaderRows sent={sent} societies={societies} readers={readers} />
      <Button tone="ghost" icon={Trash} full className="!text-stop-text" onClick={() => setAsk(true)}>Take it down</Button>
      <Confirm open={ask} onClose={() => setAsk(false)} title="Take it down?" body={`"${sent.title}" goes from the notice board and from people's messages in ${sent.copies.length === 1 ? 'this society' : plural(sent.copies.length, 'society', 'societies')}.`} yes="Take it down" busy={busy} onYes={() => void remove()} />
    </div>
  )
}
