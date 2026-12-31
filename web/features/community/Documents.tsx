import { FilePlus, Files, Trash } from '@phosphor-icons/react'
import { useState } from 'react'
import { fmtDate } from '@shared/time'
import { useMe } from '@/app/me'
import { TopActions } from '@/app/Shell'
import { useAct, useApi, useApiClient, usePages } from '@/lib/api'
import { cx } from '@/lib/cx'
import { useWide } from '@/lib/hooks'
import { useWords } from '@/lib/i18n'
import { useParam } from '@/lib/nav'
import { Button } from '@/ui/Button'
import { Await, Empty, Skeleton } from '@/ui/Feedback'
import { SearchInput } from '@/ui/Form'
import { Page } from '@/ui/Page'
import { Confirm } from '@/ui/Sheet'
import { AddPaper } from './AddPaper'
import { PaperIcon } from './files'
import { FileActions, FileSheet, FileView, useFile } from './FileView'
import { fileSize, isPdf, sentTo, shelves, useHere, type Paper, type StoredFile, type T } from './words'

/** The society's papers, shelf by shelf. Each says who may see it, and opens beside the list or over it. */
export function Documents() {
  const client = useApiClient()
  const me = useMe()
  const here = useHere()
  const wide = useWide()
  const { t } = useWords()
  const [id, setId] = useParam('id')
  const [search, setSearch] = useState('')
  const [adding, setAdding] = useState(false)
  const manage = me.can('document.manage')
  const resident = me.active.role === 'resident'
  const { query, items, more, loadMore, loadingMore } = usePages('community', 'documents', {}, (before) => client.community.documents.query({ before }), (d) => d.createdAt)
  const word = search.trim().toLowerCase()
  const shown = word ? items.filter((d) => `${d.title} ${d.fileName ?? ''}`.toLowerCase().includes(word)) : items
  const filled = shelves.map((s) => ({ ...s, papers: shown.filter((d) => d.category === s.id) })).filter((s) => s.papers.length)
  // On a desk there is room to have one open all the time, so the first on the shelf is.
  const open = items.find((d) => d.id === id) ?? (wide && !id ? filled[0]?.papers[0] : undefined) ?? null
  const add = manage && <Button icon={FilePlus} full={!wide} size={wide ? 'm' : 'l'} onClick={() => setAdding(true)}>Add a document</Button>
  return (
    <Page title={t('Documents', 'दस्तावेज़')} back={resident ? here : undefined} wide={wide} actions={resident ? undefined : wide ? add : <TopActions />}>
      {!wide && items.length > 0 && add}
      <Await
        query={query}
        isEmpty={() => !items.length}
        skeleton={<div className={wide ? 'grid grid-cols-[minmax(20rem,26rem)_minmax(0,1fr)] gap-7' : ''}><div className="card ruled">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="flex items-center gap-3 px-4 py-3"><Skeleton className="h-12 w-10" /><Skeleton className="h-4 w-1/2" /></div>)}</div>{wide && <Skeleton className="h-[70dvh] !rounded-card" />}</div>}
        empty={<Empty icon={Files} title={t('No documents yet', 'अभी कोई दस्तावेज़ नहीं')} action={add || undefined}>{manage ? 'Put up the by-laws, minutes and certificates people ask for, and choose who may see each one.' : t('The rules, minutes of meetings and certificates will be kept here.', 'नियम, बैठकों का ब्योरा और प्रमाणपत्र यहां रखे जाएंगे।')}</Empty>}
      >
        {() => (
          <div className={wide ? 'grid grid-cols-[minmax(20rem,26rem)_minmax(0,1fr)] items-start gap-7' : undefined}>
            <div className="space-y-4">
              {items.length > 8 && <SearchInput value={search} onChange={setSearch} placeholder={t('Find a paper', 'कागज़ खोजें')} />}
              {filled.length ? (
                <div className="card overflow-clip">
                  {filled.map((s, i) => (
                    <section key={s.id} aria-label={t(s.en, s.hi)}>
                      <h2 className={cx('flex items-center gap-2 bg-slab/55 px-4 py-2 text-ink-2 t-label', i > 0 && 'border-t border-line')}><s.icon size={18} weight="duotone" aria-hidden />{t(s.en, s.hi)}</h2>
                      <ul className="ruled border-t border-line">{s.papers.map((d) => <PaperRow key={d.id} paper={d} on={wide && open?.id === d.id} onOpen={() => setId(d.id)} />)}</ul>
                    </section>
                  ))}
                </div>
              ) : (
                <Empty compact icon={Files} title={t('Nothing by that name', 'इस नाम का कुछ नहीं')} />
              )}
              {more && <Button tone="slab" full busy={loadingMore} onClick={loadMore}>{t('Show older', 'और पुराने')}</Button>}
            </div>
            {wide ? open && <Pane key={open.id} paper={open} onGone={() => setId(null)} /> : <OverSheet paper={open} onClose={() => setId(null)} />}
          </div>
        )}
      </Await>
      {manage && <AddPaper open={adding} onClose={() => setAdding(false)} onAdded={setId} />}
    </Page>
  )
}

const mayRead = (d: Paper, t: T) => sentTo({ audience: d.audience, tower: null }, t)
const asFile = (d: Paper): StoredFile => ({ id: d.fileId, name: d.fileName ?? d.title, mime: d.mime ?? '', size: d.size ?? 0 })
const about = (d: Paper, t: T) => t(`${mayRead(d, t)} can see this. Added ${fmtDate(d.createdAt)} by ${d.by}.`, `${mayRead(d, t)} देख सकते हैं। ${d.by} ने ${fmtDate(d.createdAt)} को जोड़ा।`)

function PaperRow({ paper: d, on, onOpen }: { paper: Paper; on: boolean; onOpen: () => void }) {
  const { t } = useWords()
  const some = d.audience === 'owners' || d.audience === 'staff'
  return (
    <li>
      <button type="button" aria-pressed={on || undefined} onClick={onOpen} className={cx('flex w-full items-center gap-3 px-4 py-3 text-left transition-colors duration-100', on ? 'bg-enamel-soft' : 'hover:bg-slab/50 active:bg-slab')}>
        <PaperIcon mime={d.mime} />
        <span className="min-w-0 flex-1">
          <span className="block font-[620] leading-snug [overflow-wrap:anywhere]">{d.title}</span>
          <span className="mt-0.5 block text-ink-2 t-small">
            {fmtDate(d.createdAt)}{d.size !== null && `, ${isPdf(d.mime) ? 'PDF' : t('picture', 'तस्वीर')} ${fileSize(d.size)}`}
            <span className={cx('before:mx-1.5 before:content-["·"]', some && 'font-[650] text-bay-text')}>{some ? t(`${mayRead(d, t)} only`, `सिर्फ़ ${mayRead(d, t)}`) : mayRead(d, t)}</span>
          </span>
        </span>
      </button>
    </li>
  )
}

function Pane({ paper: d, onGone }: { paper: Paper; onGone: () => void }) {
  const { t } = useWords()
  const { file, failed, retry } = useFile(d.fileId)
  return (
    <section className="sticky top-20 space-y-4" aria-label={d.title}>
      <header>
        <h2 className="t-title [overflow-wrap:anywhere]">{d.title}</h2>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="min-w-0 flex-1 basis-64 text-ink-2 t-label">{about(d, t)}</p>
          <div className="flex items-center gap-2"><FileActions got={file} name={d.fileName ?? d.title} size="s" /><Remove paper={d} onGone={onGone} /></div>
        </div>
      </header>
      <div className="card overflow-hidden p-2"><FileView file={asFile(d)} got={file} failed={failed} retry={retry} className="h-[calc(100dvh-12.5rem)] min-h-96" /></div>
    </section>
  )
}

function OverSheet({ paper, onClose }: { paper: Paper | null; onClose: () => void }) {
  const { t } = useWords()
  const [kept, setKept] = useState(paper)
  if (paper && paper !== kept) setKept(paper)
  if (!kept) return null
  return <FileSheet file={paper ? asFile(paper) : null} title={kept.title} sub={about(kept, t)} onClose={onClose} action={<Remove paper={kept} onGone={onClose} />} />
}

function Remove({ paper: d, onGone }: { paper: Paper; onGone: () => void }) {
  const api = useApi()
  const may = useMe().can('document.manage')
  const [ask, setAsk] = useState(false)
  const remove = useAct(api.community.removeDocument.mutationOptions(), { touch: ['community'], done: 'Removed', onDone: () => { setAsk(false); onGone() } })
  if (!may) return null
  return (
    <>
      <Button tone="ghost" size="s" icon={Trash} className="!text-stop-text" onClick={() => setAsk(true)}>Remove</Button>
      <Confirm open={ask} onClose={() => setAsk(false)} title={`Remove “${d.title}”?`} yes="Remove it" busy={remove.busy} onYes={() => void remove.run({ documentId: d.id })} body="Nobody will be able to open it any more. This cannot be undone." />
    </>
  )
}
