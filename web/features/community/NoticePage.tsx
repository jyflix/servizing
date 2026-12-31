import { ArrowsClockwise, Trash } from '@phosphor-icons/react'
import { useState } from 'react'
import { useParams } from 'react-router'
import { useMe } from '@/app/me'
import { useAct, useApi } from '@/lib/api'
import { useMedia } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { useGo } from '@/lib/nav'
import { Menu } from '@/ui/Menu'
import { Page } from '@/ui/Page'
import { Segmented } from '@/ui/Segmented'
import { Confirm } from '@/ui/Sheet'
import { NoticeReader } from './NoticeReader'
import { NoticeReaders } from './NoticeReaders'
import { useNotice } from './useNotice'
import { useHere } from './words'

/** One notice. Readers get the words; the office also gets who has read them. */
export function NoticePage() {
  const { id = '' } = useParams()
  const { t } = useWords()
  const here = useHere()
  const publisher = useMe().can('notice.publish')
  if (publisher) return <OfficePage id={id} />
  return (
    <Page title={t('Notice', 'सूचना')} back={`${here}/notices`}>
      <NoticeReader id={id} />
    </Page>
  )
}

function OfficePage({ id }: { id: string }) {
  const api = useApi()
  const me = useMe()
  const go = useGo()
  const here = useHere()
  // Beside the notice there has to be room for names and numbers.
  const wide = useMedia('(min-width: 1180px)')
  const [tab, setTab] = useState<'who' | 'words'>('who')
  const [ask, setAsk] = useState(false)
  const n = useNotice(id).data
  // The live event refreshes the board. Asking for it here would only fetch the notice that has just gone.
  const remove = useAct(api.community.removeNotice.mutationOptions(), { done: 'Taken down', onDone: () => go(`${here}/notices`, 'pop', { replace: true }) })
  // Head office's own notices are read in every society, so only head office can take one down.
  const mayRemove = n && (!n.fromHeadOffice || me.can('org.manage'))
  const menu = n && (
    <Menu
      items={[
        { label: 'Use it again', icon: ArrowsClockwise, onClick: () => go(`${here}/notices?new=${id}`) },
        { label: 'Take it down', icon: Trash, tone: 'stop', hidden: !mayRemove, onClick: () => setAsk(true) },
      ]}
    />
  )
  return (
    <Page wide title={wide ? (n?.title ?? '\u00a0') : 'Notice'} back={`${here}/notices`} actions={menu}>
      {wide ? (
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(22rem,27rem)] items-start gap-8">
          <div className="min-w-0"><NoticeReaders noticeId={id} /></div>
          <NoticeReader id={id} bar={false} />
        </div>
      ) : (
        <>
          <Segmented label="Show" value={tab} onChange={setTab} options={[{ value: 'who', label: 'Who has read it' }, { value: 'words', label: 'The notice' }]} />
          {tab === 'who' ? <NoticeReaders noticeId={id} /> : <NoticeReader id={id} />}
        </>
      )}
      <Confirm open={ask} onClose={() => setAsk(false)} title="Take this notice down?" yes="Take it down" busy={remove.busy} onYes={() => void remove.run({ noticeId: id })} body="It goes from everyone’s board and messages at once, along with who has read it. This cannot be undone." />
    </Page>
  )
}
