import { ArrowDown, ArrowUp, ArrowsClockwise, DotsSixVertical, MapPinPlus, PencilSimple, Plus, Power, Printer } from '@phosphor-icons/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Reorder, useDragControls } from 'motion/react'
import { useEffect, useState, type KeyboardEvent } from 'react'
import { DAY, HOUR } from '@shared/time'
import { useKeptFields } from '@/features/people/fields'
import { sayError, useApi, useApiClient, type Out } from '@/lib/api'
import { cx } from '@/lib/cx'
import { haptic } from '@/lib/haptics'
import { useNow, useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { toast } from '@/lib/toast'
import { spring } from '@/motion/tokens'
import { Button } from '@/ui/Button'
import { Await, Empty, SkeletonRows } from '@/ui/Feedback'
import { Field, Input } from '@/ui/Form'
import { Lamp } from '@/ui/Lamp'
import { Menu } from '@/ui/Menu'
import { Confirm, Sheet } from '@/ui/Sheet'
import { Section } from '@/ui/Surface'
import { useOnce } from './once'
import { Preview, PrintSheet } from './Stickers'
import { first } from './words'

export type Point = Out['security']['checkpoints'][number]

/** The points of the round in the order they are walked, and the stickers that prove somebody was there. */
export function Points() {
  const api = useApi()
  const { t } = useWords()
  const q = useQuery(api.security.checkpoints.queryOptions())
  const [edit, setEdit] = useState<Point | 'new' | null>(null)
  return (
    <Await
      query={q}
      skeleton={<SkeletonRows rows={7} />}
      empty={
        <Empty icon={MapPinPlus} title={t('No points yet', 'अभी कोई पॉइंट नहीं')} action={<Button icon={Plus} onClick={() => setEdit('new')}>{t('Add the first point', 'पहला पॉइंट जोड़ें')}</Button>}>
          {t('A point is a place every round must pass: a lobby, the pump room, the back wall.', 'पॉइंट वह जगह है जहां हर गश्त को जाना है: लॉबी, पंप रूम, पीछे की दीवार।')}
          <EditSheet point={edit} onClose={() => setEdit(null)} onPrint={() => {}} />
        </Empty>
      }
    >
      {(points) => <Way points={points} edit={edit} setEdit={setEdit} />}
    </Await>
  )
}

function Way({ points, edit, setEdit }: { points: Point[]; edit: Point | 'new' | null; setEdit: (p: Point | 'new' | null) => void }) {
  const api = useApi()
  const client = useApiClient()
  const queryClient = useQueryClient()
  const { t } = useWords()
  const wide = useWide()
  const on = points.filter((p) => p.active)
  const off = points.filter((p) => !p.active)
  const [order, setOrder] = useState(on.map((p) => p.id))
  const [print, setPrint] = useState<Point[] | null>(null)
  const [renew, setRenew] = useState<Point | null>(null)
  const saved = on.map((p) => p.id).join()
  // Every point that moved is saved by itself, and the list comes back after each. Until the last one is in, the order on screen stands.
  const [keeping, setKeeping] = useState(0)
  useEffect(() => {
    if (!keeping) setOrder(saved ? saved.split(',') : [])
  }, [saved, keeping])
  const save = useOnce(api.security.saveCheckpoint.mutationOptions(), { touch: ['security'], feel: 'light' })

  // One call for each point that moved: the server keeps a number per point rather than a list.
  const keep = async (ids: string[]) => {
    setKeeping((n) => n + 1)
    try {
      for (const [sort, id] of ids.entries()) {
        const p = points.find((x) => x.id === id)
        if (p && p.sort !== sort) await client.security.saveCheckpoint.mutate({ id, name: p.name, place: p.place, sort })
      }
    } catch (e) {
      toast(sayError(e), { tone: 'bad' })
    }
    await queryClient.invalidateQueries({ queryKey: [['security', 'checkpoints']] })
    setKeeping((n) => n - 1)
  }
  const move = (id: string, by: number) => {
    const at = order.indexOf(id)
    const to = at + by
    if (to < 0 || to >= order.length) return
    const next = [...order]
    next.splice(to, 0, ...next.splice(at, 1))
    haptic('tap')
    setOrder(next)
    void keep(next)
  }
  const turn = (p: Point, active: boolean) => void save.run({ id: p.id, name: p.name, place: p.place, active }).then((ok) => ok && toast(active ? t(`${p.name} is back on the round`, `${p.name} फिर गश्त में है`) : t(`${p.name} is off the round`, `${p.name} गश्त से हटा दिया`), { tone: 'good', action: active ? undefined : { label: t('Undo', 'वापस लाएं'), run: () => turn(p, true) } }))
  const shown = order.map((id) => on.find((p) => p.id === id)).filter((p) => p !== undefined)
  // Mostly all of them were seen on one and the same round. That is said once, and a row only speaks up when its point was left out.
  const newest = on.reduce<Point['last']>((a, p) => (p.last && (!a || p.last.at > a.at) ? p.last : a), null)
  const leftOut = (p: Point) => Boolean(newest) && (!p.last || newest!.at.getTime() - p.last.at.getTime() > 3 * HOUR)

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-8 gap-y-7 min-[1100px]:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="min-w-0 space-y-7">
        <Section title={t('On the round', 'गश्त में')} count={on.length} action={<Button size="s" tone="slab" icon={Plus} onClick={() => setEdit('new')}>{t('Add a point', 'पॉइंट जोड़ें')}</Button>}>
          {newest && <LastSeen last={newest} left={on.filter((p) => p.last && leftOut(p)).length} never={on.filter((p) => !p.last).length} />}
          <Reorder.Group axis="y" values={order} onReorder={setOrder} className="card ruled overflow-clip" as="ol">
            {shown.map((p, i) => (
              <Item
                key={p.id}
                point={p}
                nth={i + 1}
                speaks={!newest || leftOut(p)}
                onOpen={() => setEdit(p)}
                onMove={(by) => move(p.id, by)}
                onDrop={() => void keep(order)}
                menu={[
                  { label: t('Rename', 'नाम बदलें'), icon: PencilSimple, onClick: () => setEdit(p) },
                  { label: t('Move up', 'ऊपर करें'), icon: ArrowUp, onClick: () => move(p.id, -1), hidden: i === 0 },
                  { label: t('Move down', 'नीचे करें'), icon: ArrowDown, onClick: () => move(p.id, 1), hidden: i === shown.length - 1 },
                  { label: t('Print its sticker', 'इसका स्टिकर छापें'), icon: Printer, onClick: () => setPrint([p]) },
                  { label: t('Give it a new sticker', 'नया स्टिकर बनाएं'), icon: ArrowsClockwise, onClick: () => setRenew(p) },
                  { label: t('Take it off the round', 'गश्त से हटाएं'), icon: Power, tone: 'stop', onClick: () => turn(p, false) },
                ]}
              />
            ))}
          </Reorder.Group>
          {!wide && on.length > 0 && <Button full tone="line" size="l" icon={Printer} className="mt-3" onClick={() => setPrint(on)}>{t('Print the stickers', 'स्टिकर छापें')}</Button>}
        </Section>
        {off.length > 0 && (
          <Section title={t('Switched off', 'बंद किए हुए')}>
            <ul className="card ruled overflow-clip">
              {off.map((p) => (
                <li key={p.id} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="min-w-0 flex-1 font-[600] text-ink-2 [overflow-wrap:anywhere]">{p.name}</span>
                  <Button size="s" tone="slab" disabled={save.busy} onClick={() => turn(p, true)}>{t('Put it back', 'वापस जोड़ें')}</Button>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </div>
      {wide && on.length > 0 && (
        <Section title={t('Stickers', 'स्टिकर')} action={<Button size="s" icon={Printer} onClick={() => setPrint(on)}>{t(`Print all ${on.length}`, `सभी ${on.length} छापें`)}</Button>}>
          <Preview points={shown.slice(0, 6)} />
        </Section>
      )}
      <EditSheet point={edit} onClose={() => setEdit(null)} onPrint={(p) => setPrint([p])} />
      <RenewSheet point={renew} onClose={() => setRenew(null)} onPrint={(p) => setPrint([p])} />
      <PrintSheet points={print} onClose={() => setPrint(null)} />
    </div>
  )
}

/** Whether anybody is walking the whole way, in one line above the points. */
function LastSeen({ last, left, never }: { last: NonNullable<Point['last']>; left: number; never: number }) {
  const { t, ago } = useWords()
  const when = ago(last.at, useNow(60_000))
  const rest = left
    ? t(left === 1 ? 'One point was left out.' : `${left} points were left out.`, `${left} पॉइंट छूटे।`)
    : never
      ? t(never === 1 ? 'One point is still waiting for its first visit.' : `${never} points are still waiting for their first visit.`, `${never} पॉइंट अभी तक नहीं देखे गए।`)
      : t('Every point was seen.', 'सभी पॉइंट देखे गए।')
  return (
    <p className={cx('mb-3 flex items-start gap-2.5 px-1 t-label', left ? 'text-bay-text' : 'text-ink-2')}>
      <Lamp tone={left || never ? 'bay' : 'go'} className="mt-[0.35em]" />
      {t(`Last round ${when} by ${first(last.by)}. ${rest}`, `पिछली गश्त ${when}, ${first(last.by)}। ${rest}`)}
    </p>
  )
}

function Item({ point: p, nth, speaks, menu, onOpen, onMove, onDrop }: { point: Point; nth: number; speaks: boolean; menu: React.ComponentProps<typeof Menu>['items']; onOpen: () => void; onMove: (by: number) => void; onDrop: () => void }) {
  const { t, ago } = useWords()
  const now = useNow(60_000)
  const drag = useDragControls()
  const [held, setHeld] = useState(false)
  const stale = !p.last || now - p.last.at.getTime() > 2 * DAY
  const keys = (e: KeyboardEvent) => {
    const by = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
    if (!by) return
    e.preventDefault()
    onMove(by)
  }
  return (
    <Reorder.Item value={p.id} dragListener={false} dragControls={drag} transition={spring.base} onDragStart={() => { setHeld(true); haptic('light') }} onDragEnd={() => { setHeld(false); onDrop() }} className={cx('relative flex items-center gap-1 bg-card pl-1 pr-2', held && 'z-10 rounded-control shadow-lift')}>
      <button type="button" onPointerDown={(e) => drag.start(e)} onKeyDown={keys} aria-label={t(`Move ${p.name}. Use the up and down arrow keys.`, `${p.name} को ऊपर या नीचे करें`)} className="grid size-11 shrink-0 cursor-grab touch-none place-items-center rounded-xl text-ink-3 hover:bg-slab active:cursor-grabbing">
        <DotsSixVertical size={22} weight="bold" aria-hidden />
      </button>
      <button type="button" onClick={onOpen} className="flex min-h-[3.75rem] min-w-0 flex-1 items-center gap-3.5 rounded-xl py-2 text-left">
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-bay text-bay-ink t-label font-[760] t-num" aria-hidden>{nth}</span>
        <span className="min-w-0 flex-1">
          <span className="block font-[640] leading-snug [overflow-wrap:anywhere]">{p.name}</span>
          {p.place && <span className="block t-small text-ink-2 [overflow-wrap:anywhere]">{p.place}</span>}
        </span>
        {speaks && (
          <span className={cx('shrink-0 text-right t-small', stale ? 'font-[650] text-bay-text' : 'text-ink-2')}>
            {p.last ? <>{ago(p.last.at, now)}<span className="block text-ink-3">{first(p.last.by)}</span></> : t('Never visited', 'कभी नहीं देखा')}
          </span>
        )}
      </button>
      <Menu label={t(`More for ${p.name}`, `${p.name} के और विकल्प`)} items={menu} />
    </Reorder.Item>
  )
}

function EditSheet({ point, onClose, onPrint }: { point: Point | 'new' | null; onClose: () => void; onPrint: (p: Point) => void }) {
  const { t } = useWords()
  const [kept, setKept] = useState(point)
  if (point && point !== kept) setKept(point)
  return (
    <Sheet careful={kept !== 'new'} open={Boolean(point)} onClose={onClose} title={kept === 'new' ? t('A new point', 'नया पॉइंट') : t('Rename the point', 'पॉइंट का नाम बदलें')} width={460}>
      {kept && <EditForm key={kept === 'new' ? 'new' : kept.id} point={kept === 'new' ? null : kept} onDone={onClose} onPrint={onPrint} />}
    </Sheet>
  )
}
function EditForm({ point, onDone, onPrint }: { point: Point | null; onDone: () => void; onPrint: (p: Point) => void }) {
  const api = useApi()
  const { t } = useWords()
  const f = useKeptFields(`point-${point?.id ?? 'new'}`, { name: point?.name ?? '', place: point?.place ?? '' }, point !== null)
  const save = useOnce(api.security.saveCheckpoint.mutationOptions(), { touch: ['security'], quiet: true, feel: 'yes' })
  return (
    <form
      className="space-y-5 pb-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (save.busy || !f.v.name.trim()) return
        void save.run({ id: point?.id, name: f.v.name, place: f.v.place }).then((out) => {
          if (!out) return
          f.sent()
          if (save.left()) return
          onDone()
          // A new point is no use without its sticker, and a renamed one still carries the old name on the wall.
          if (!point || point.name !== f.v.name.trim()) onPrint({ id: out.id, code: out.code, name: f.v.name.trim(), place: f.v.place.trim(), sort: 0, active: true, last: null })
        })
      }}
    >
      <Field label={t('Name', 'नाम')} error={save.error}>
        <Input {...f.bind('name')} maxLength={60} autoFocus autoComplete="off" />
      </Field>
      <Field label={t('Where the sticker is', 'स्टिकर कहां लगा है')} optional hint={t('Helps a new guard find it in the dark.', 'नए गार्ड को अंधेरे में ढूंढने में मदद मिलेगी।')}>
        <Input {...f.bind('place')} maxLength={80} autoComplete="off" />
      </Field>
      <Button type="submit" size="l" full busy={save.busy} disabled={!f.v.name.trim()}>
        {point ? t('Save', 'सेव करें') : t('Add it to the round', 'गश्त में जोड़ें')}
      </Button>
    </form>
  )
}

/** For when a photo of a sticker has been going round. */
function RenewSheet({ point, onClose, onPrint }: { point: Point | null; onClose: () => void; onPrint: (p: Point) => void }) {
  const api = useApi()
  const { t } = useWords()
  const [kept, setKept] = useState(point)
  if (point && point !== kept) setKept(point)
  const save = useOnce(api.security.saveCheckpoint.mutationOptions(), { touch: ['security'], feel: 'yes', open: Boolean(point), done: t('The old sticker no longer works', 'पुराना स्टिकर अब काम नहीं करेगा') })
  return (
    <Confirm
      open={Boolean(point)}
      onClose={onClose}
      tone="enamel"
      title={t(`New sticker for ${kept?.name ?? ''}?`, `${kept?.name ?? ''} का नया स्टिकर?`)}
      body={t('The one on the wall stops working at once. Print the new one and put it up before the next round.', 'दीवार वाला स्टिकर तुरंत बंद हो जाएगा। नया छापकर अगली गश्त से पहले लगा दें।')}
      yes={t('Make a new one', 'नया बनाएं')}
      busy={save.busy}
      onYes={() =>
        kept &&
        void save.run({ id: kept.id, name: kept.name, place: kept.place, newCode: true }).then((out) => {
          if (!out || save.left()) return
          onClose()
          onPrint({ ...kept, code: out.code })
        })
      }
    />
  )
}
