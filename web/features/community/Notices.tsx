import { useEffect } from 'react'
import { useMe } from '@/app/me'
import { useWide } from '@/lib/hooks'
import { useGo, useParam } from '@/lib/nav'
import { NoticeBoard } from './NoticeBoard'
import { NoticeDesk } from './NoticeDesk'
import { PublishNotice } from './PublishNotice'
import { useHere } from './words'

/** The notice board. People who may publish see how each notice is doing; everyone else just reads. */
export function Notices() {
  const publisher = useMe().can('notice.publish')
  const wide = useWide()
  const go = useGo()
  const here = useHere()
  const [id] = useParam('id')
  const [draft] = useParam('new')
  // A reader on a wide screen opens it beside the list. Everyone else goes to the notice's own page.
  const away = id && (publisher || !wide)
  useEffect(() => {
    if (away) go(`${here}/notices/${id}`, 'push', { replace: true })
  }, [away, id, go, here])
  if (away) return null
  if (publisher) return draft ? <PublishNotice from={draft} /> : <NoticeDesk />
  return <NoticeBoard />
}
