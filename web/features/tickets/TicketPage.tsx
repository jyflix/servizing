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
import { TicketBody, TicketSkeleton } from './TicketBody'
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
  const q = useQuery(api.tickets.get.queryOptions({ ticketId: id }))
  const crew = me.active.role === 'technician' || me.active.role === 'guard'
  const list = crew ? base : `${base}/complaints`
  const x = q.data
  return (
    <Page className="!max-w-[72rem]" back={list} title={x ? <span className="t-heading">{x.you.worker && crew ? t(`Job #${x.number}`, `काम #${x.number}`) : t(`Complaint #${x.number}`, `शिकायत #${x.number}`)}</span> : ' '} actions={x && <Less ticket={x} />}>
      <Await query={q} skeleton={<TicketSkeleton />}>
        {(ticket) => <TicketBody key={ticket.id} ticket={ticket} here={`${base}/complaints/${ticket.id}`} fresh={fresh !== null} onPrinted={() => setFresh(null)} onLeave={() => go(list, 'pop')} />}
      </Await>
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
