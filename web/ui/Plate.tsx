import type { CSSProperties } from 'react'
import { cx } from '@/lib/cx'

const sizes = {
  s: 'text-[0.8125rem] px-[0.4em] py-[0.16em] rounded-[0.3125rem] [--rim:1px] [--gap:1.5px]',
  m: 'text-[1.0625rem] px-[0.5em] py-[0.2em] rounded-plate [--rim:1.5px] [--gap:2px]',
  l: 'text-[1.625rem] px-[0.5em] py-[0.22em] rounded-[0.625rem] [--rim:2px] [--gap:3px]',
  xl: 'text-[3.25rem] px-[0.42em] py-[0.18em] rounded-[1rem] [--rim:3.5px] [--gap:5px]',
}

/** A flat's identity, everywhere: the enamel plate screwed to its door. */
export function Plate({ label, size = 'm', className, style }: { label: string; size?: keyof typeof sizes; className?: string; style?: CSSProperties }) {
  return (
    <span
      style={style}
      className={cx(
        'inline-block shrink-0 whitespace-nowrap [forced-color-adjust:none] bg-[#1d3ba8] text-center font-bold leading-[1.12] tracking-[0.015em] text-white [font-stretch:80%]',
        'shadow-[inset_0_0_0_var(--gap)_#1d3ba8,inset_0_0_0_calc(var(--gap)+var(--rim))_#fff,0_1px_1.5px_rgb(10_18_50/0.35)]',
        sizes[size],
        className,
      )}
    >
      <span className="relative top-[0.055em]">{label}</span>
    </span>
  )
}
