import { UserPlus, UsersThree } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useMe } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useApi } from '@/lib/api'
import { useWide } from '@/lib/hooks'
import { useParam } from '@/lib/nav'
import { Button } from '@/ui/Button'
import { Await, Empty, Skeleton, SkeletonRows } from '@/ui/Feedback'
import { Page } from '@/ui/Page'
import { Segmented } from '@/ui/Segmented'
import { InviteSheet } from './Invite'
import { StaffAll } from './StaffAll'
import { StaffNow } from './StaffNow'
import { useDays } from './words'

/** The team: who is here this minute first, then everyone and how their month is going. */
export function Staff() {
  const api = useApi()
  const me = useMe()
  const wide = useWide()
  const { t } = useDays()
  const [tab, setTab] = useParam('tab')
  const [invite, setInvite] = useState(false)
  const q = useQuery(api.team.staff.queryOptions())
  const mayAdd = me.can('staff.manage')
  const add = <Button icon={UserPlus} size={wide ? 'm' : 's'} onClick={() => setInvite(true)}>{wide ? t('Add someone', 'किसी को जोड़ें') : t('Add', 'जोड़ें')}</Button>
  return (
    <Page title={t('Team', 'टीम')} wide actions={<>{mayAdd && add}<TopActions /></>}>
      <Await
        query={q}
        skeleton={<div className="space-y-6"><Skeleton className="h-44 rounded-card" /><SkeletonRows rows={6} /></div>}
        isEmpty={(d) => !d.items.length}
        empty={<Empty icon={UsersThree} title={t('Nobody on the team yet', 'टीम में अभी कोई नहीं')} action={mayAdd ? add : undefined}>{t('Add guards, crew and office staff, and send each of them a joining link.', 'गार्ड, क्रू और ऑफिस के लोगों को जोड़ें और जुड़ने का लिंक भेजें।')}</Empty>}
      >
        {(d) =>
          wide ? (
            <div className="space-y-8"><StaffNow staff={d.items} /><StaffAll staff={d.items} /></div>
          ) : (
            <div className="space-y-5">
              <Segmented label={t('Show', 'दिखाएं')} value={tab === 'all' ? 'all' : 'now'} onChange={(v) => setTab(v === 'all' ? 'all' : null)} options={[{ value: 'now', label: t('Right now', 'अभी') }, { value: 'all', label: t('Everyone', 'सभी लोग') }]} />
              {tab === 'all' ? <StaffAll staff={d.items} /> : <StaffNow staff={d.items} />}
            </div>
          )
        }
      </Await>
      <InviteSheet open={invite} onClose={() => setInvite(false)} staff={q.data?.items ?? []} />
    </Page>
  )
}
