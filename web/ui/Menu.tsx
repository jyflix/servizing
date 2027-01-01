import { DotsThree, type Icon } from '@phosphor-icons/react'
import { useId, useRef, type ReactNode } from 'react'
import { cx } from '@/lib/cx'
import { IconButton } from './Button'
import { useWords } from '@/lib/i18n'

export interface MenuItem {
  label: ReactNode
  icon?: Icon
  onClick: () => void
  tone?: 'plain' | 'stop'
  hidden?: boolean
}

/** Less common actions, behind three dots. Uses the browser's own popover, so it closes on Escape and outside taps. */
export function Menu({ items, label }: { items: MenuItem[]; label?: string }) {
  const { t } = useWords()
  const id = useId().replace(/[^a-z0-9]/gi, '')
  const box = useRef<HTMLDivElement>(null)
  const shown = items.filter((i) => !i.hidden)
  if (!shown.length) return null
  const place = (e: { currentTarget: HTMLElement }) => {
    const r = e.currentTarget.getBoundingClientRect()
    const el = box.current!
    const height = shown.length * 48 + 16
    el.style.right = `${Math.max(8, window.innerWidth - r.right)}px`
    el.style.top = r.bottom + height > window.innerHeight ? `${Math.max(8, r.top - height - 6)}px` : `${r.bottom + 6}px`
  }
  return (
    <>
      <IconButton icon={DotsThree} label={label ?? t('More actions', 'और विकल्प')} popoverTarget={id} onClick={place} />
      <div ref={box} id={id} popover="auto" role="menu" className="[--focus:initial] fixed inset-auto m-0 min-w-56 max-w-[80vw] origin-top-right rounded-2xl border-0 bg-raised p-2 text-ink shadow-lift transition-[opacity,transform,display,overlay] duration-150 transition-discrete starting:scale-95 starting:opacity-0">
        {shown.map((i, n) => (
          <button
            key={n}
            type="button"
            role="menuitem"
            onClick={() => {
              box.current?.hidePopover()
              i.onClick()
            }}
            className={cx('flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left font-[560] hover:bg-slab', i.tone === 'stop' && 'text-stop-text')}
          >
            {i.icon && <i.icon size={20} weight="bold" aria-hidden />}
            <span className="pt-[0.08em]">{i.label}</span>
          </button>
        ))}
      </div>
    </>
  )
}
