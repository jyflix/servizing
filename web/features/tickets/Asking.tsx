import { useBase } from '@/app/base'
import type { Out } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import { useGo, useMorph } from '@/lib/nav'
import { Button } from '@/ui/Button'
import { Tile } from '@/ui/Surface'
import { useStep } from './acts'
import { categoryIcon } from './face'
import { firstOf, titleOf } from './words'

/** Fixed, says the crew. The answer is one tap, on the list of complaints and on the first page alike. */
export function Asking({ ticket: x }: { ticket: Out['tickets']['mine']['items'][number] }) {
  const base = useBase()
  const go = useGo()
  const { t } = useWords()
  const to = `${base}/complaints/${x.id}`
  const step = useStep(x.id, { onDone: () => go(`${to}?rate=1`) })
  const morph = useMorph(to)
  return (
    <section style={morph} className="rounded-card bg-card p-4 shadow-[inset_0_0_0_2.5px_var(--go)]">
      <button type="button" onClick={() => go(to)} className="flex w-full items-center gap-3.5 text-left">
        <Tile icon={categoryIcon(x.category)} tone="go" size={46} />
        <span className="min-w-0 flex-1">
          <span className="block t-heading">{t('Is this fixed?', 'क्या यह ठीक हो गया?')}</span>
          <span className="mt-0.5 block t-label text-ink-2 [overflow-wrap:anywhere]">{titleOf(x, t)}{x.assignee && `, ${firstOf(x.assignee.name)}`}</span>
        </span>
      </button>
      <div className="mt-3.5 grid grid-cols-2 gap-2.5">
        <Button tone="slab" size="l" onClick={() => go(`${to}?not-fixed=1`)}>{t('Not yet', 'अभी नहीं')}</Button>
        <Button tone="go" size="l" busy={step.busy} onClick={() => void step.run('close')}>{t('Yes, fixed', 'हां, ठीक है')}</Button>
      </div>
    </section>
  )
}
