import { useAct, useApi } from '@/lib/api'
import { Button } from '@/ui/Button'
import { Chips, Field, Input } from '@/ui/Form'
import { Sheet } from '@/ui/Sheet'
import { FilePicker } from './files'
import { useDraft } from '@/lib/draft'
import { audienceWords, shelves, type Paper, type StoredFile } from './words'

const audiences = ['residents', 'owners', 'staff', 'everyone'] as const

/** Puts a paper on a shelf: the file first, because its name usually says the rest. */
export function AddPaper({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: (id: string) => void }) {
  return (
    <Sheet open={open} onClose={onClose} kind="side" title="Add a document">
      <Form onDone={(id) => { onClose(); onAdded(id) }} />
    </Sheet>
  )
}

interface Draft {
  file: StoredFile | null
  title: string
  category: Paper['category']
  audience: Paper['audience']
}

function Form({ onDone }: { onDone: (id: string) => void }) {
  const api = useApi()
  const [{ file, title, category, audience }, set, sent] = useDraft<Draft>('paper', { file: null, title: '', category: 'rules', audience: 'residents' })
  const add = useAct(api.community.addDocument.mutationOptions(), { touch: ['community'], feel: 'yes', done: `Added. ${audienceWords[audience].en} can see it now.`, always: () => sent(), onDone: (r) => onDone(r.id) })
  const take = (f: StoredFile | null) =>
    set({ file: f, title: f && !title.trim() ? f.name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').trim().replace(/^./, (c) => c.toUpperCase()).slice(0, 120) : title })
  const missing = !file ? 'Choose the file' : !title.trim() ? 'Give it a title' : null
  return (
    <form className="space-y-6 pb-2" onSubmit={(e) => { e.preventDefault(); if (file && !missing) void add.run({ title, category, fileId: file.id, audience }) }}>
      <FilePicker value={file} onChange={take} prompt="Choose a PDF or a picture, up to 4 MB" />
      <Field label="Title" hint="What people would look for: “Clubhouse rules 2026”."><Input value={title} maxLength={120} onChange={(e) => set({ title: e.target.value })} autoComplete="off" /></Field>
      <Field label="Which shelf?"><Chips label="Kind of document" value={category} onChange={(v) => set({ category: v })} options={shelves.map((s) => ({ value: s.id, label: s.en, icon: s.icon }))} /></Field>
      <Field label="Who may see it?" hint={audience === 'owners' ? 'Tenants will not see that it exists.' : audience === 'staff' ? 'Only people who work here.' : undefined}>
        <Chips label="Who may see it" value={audience} onChange={(v) => set({ audience: v })} options={audiences.map((a) => ({ value: a, label: audienceWords[a].en }))} />
      </Field>
      <Button type="submit" size="l" full tone={missing ? 'slab' : 'enamel'} busy={add.busy} disabled={Boolean(missing)}>{missing ?? 'Add it'}</Button>
    </form>
  )
}
