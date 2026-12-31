import { Trash } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useParams } from 'react-router'
import { isOpen } from '@shared/tickets'
import { useBase } from '@/app/base'
import { useMe } from '@/app/me'
import { useApi } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { useGo, useParam } from '@/lib/nav'
import { Await } from '@/ui/Feedback'
import { Menu } from '@/ui/Menu'
import { Page } from '@/ui/Page'
import { CancelIt } from './Confirming'
import { useGlimpse, useTellLists } from './glimpse'
import { isMissing, NotHere, TicketBody, TicketSkeleton } from './TicketBody'
import type { Detail } from './words'

/** One complaint on a page of its own. Messages, lists and the board on a phone all lead here. */
export function TicketPage() {
  const { id = '' } = useParams()
  const api = useApi()
  const me = useMe()
  const base = useBase()
  const go = useGo()
  const { t } = useWords()
  const [fresh, setFresh] = useParam('new')
  const glimpse = useGlimpse()
  const q = useQuery(api.tickets.get.queryOptions({ ticketId: id }, { placeholderData: () => glimpse(id) }))
  useTellLists(q.isPlaceholderData ? undefined : q.data, fresh !== null)
  const crew = me.active.role === 'technician' || me.active.role === 'guard'
  const office = !crew && me.active.role !== 'resident'
  const list = crew ? base : `${base}/complaints`
  const x = q.data
  return (
    <Page wide={office && 72} className={office ? undefined : '!max-w-[72rem]'} back={list} title={x ? <span className={office ? 't-heading' : undefined}>{x.you.worker && crew ? t(`Job #${x.number}`, `काम #${x.number}`) : t(`Complaint #${x.number}`, `शिकायत #${x.number}`)}</span> : isMissing(q.error) ? <span className={office ? 't-heading' : undefined}>{t('Complaint', 'शिकायत')}</span> : ' '} actions={x && <Less ticket={x} />}>
      {isMissing(q.error) ? <NotHere onLeave={() => go(list, 'pop', { replace: true })} /> : <Await query={q} skeleton={<TicketSkeleton />}>
        {(ticket) => <TicketBody key={ticket.id} ticket={ticket} early={q.isPlaceholderData} here={`${base}/complaints/${ticket.id}`} fresh={fresh !== null} onPrinted={() => setFresh(null)} onLeave={() => go(list, 'pop')} />}
      </Await>}
    </Page>
  )
}

/** What a resident seldom needs, kept behind the dots. The office has its own menu beside the problem. */
function Less({ ticket: x }: { ticket: Detail }) {
  const { t } = useWords()
  const [cancel, setCancel] = useState(false)
  if (x.you.desk || !x.you.owner || !isOpen(x.status)) return null
  return (
    <>
      <Menu items={[{ label: t('Cancel this complaint', 'शिकायत रद्द करें'), icon: Trash, tone: 'stop', onClick: () => setCancel(true), hidden: !x.can.includes('cancel') }]} />
      <CancelIt ticket={x} open={cancel} onClose={() => setCancel(false)} />
    </>
  )
}
