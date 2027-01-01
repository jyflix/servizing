import { BellSlash, CalendarCheck, Checks, CurrencyInr, HandHeart, HandPalm, Megaphone, Package, ShieldWarning, UserCheck, UserPlus, Wrench, type Icon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useAct, useApi } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { Button } from '@/ui/Button'
import { Await, Empty } from '@/ui/Feedback'
import { Sheet } from '@/ui/Sheet'
import { Row, Rows, Tile } from '@/ui/Surface'
import { useFollow } from './OtherRole'

const faces: [RegExp, Icon, 'off' | 'enamel' | 'go' | 'stop' | 'bay'][] = [
  [/^sos/, ShieldWarning, 'stop'],
  [/^visit/, UserCheck, 'enamel'],
  [/^parcel/, Package, 'bay'],
  [/^ticket_(late|reopened)/, Wrench, 'stop'],
  [/^ticket/, Wrench, 'enamel'],
  [/^(bill|payment|expense)/, CurrencyInr, 'go'],
  [/^kudos/, HandHeart, 'go'],
  [/^booking/, CalendarCheck, 'go'],
  [/^upkeep_back/, HandPalm, 'bay'],
  [/^upkeep/, CalendarCheck, 'enamel'],
  [/^(link|resident|role)_/, UserPlus, 'enamel'],
]

export function InboxSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useWords()
  return (
    <Sheet open={open} onClose={onClose} title={t('Messages', 'संदेश')} kind="side" width={440}>
      <Inbox onClose={onClose} />
    </Sheet>
  )
}

function Inbox({ onClose }: { onClose: () => void }) {
  const api = useApi()
  const follow = useFollow()
  const { t, ago } = useWords()
  const list = useQuery(api.me.notifications.queryOptions({}, { staleTime: 0 }))
  const mark = useAct(api.me.markRead.mutationOptions(), { touch: ['me'], feel: 'none', quiet: true, byItself: true })
  const unread = list.data?.items.some((n) => !n.readAt)
  // Opening the list is reading it. The dots stay until it is closed, so you can still see what was new.
  useEffect(() => () => void mark.run({}), []) // eslint-disable-line react/exhaustive-deps
  return (
    <div className="pb-4">
      {unread && (
        <div className="mb-3 flex justify-end">
          <Button size="s" tone="ghost" icon={Checks} onClick={() => void mark.run({}).then(() => list.refetch())}>
            {t('Mark all as read', 'सब पढ़ लिया')}
          </Button>
        </div>
      )}
      <Await query={list} isEmpty={(d) => !d.items.length} empty={<Empty icon={BellSlash} title={t('Nothing yet', 'अभी कुछ नहीं')}>{t('Updates about your flat and your work will show here.', 'आपके फ्लैट और काम की जानकारी यहां आएगी।')}</Empty>}>
        {(d) => (
          <Rows>
            {d.items.map((n) => {
              const [, icon, tone] = faces.find(([r]) => r.test(n.kind)) ?? [null, Megaphone, 'off' as const]
              return (
                <Row
                  key={n.id}
                  lead={<Tile icon={icon} tone={tone} />}
                  title={<span className="flex items-start gap-2"><span className="min-w-0 flex-1">{n.title}</span>{!n.readAt && <span className="mt-1.5 size-2.5 shrink-0 rounded-full bg-enamel" aria-label={t('new', 'नया')} />}</span>}
                  sub={<>{n.body}<span className="mt-0.5 block text-ink-3">{ago(n.createdAt)}</span></>}
                  onClick={n.link ? () => { onClose(); follow(n.link) } : undefined}
                  chevron={false}
                />
              )
            })}
          </Rows>
        )}
      </Await>
    </div>
  )
}
