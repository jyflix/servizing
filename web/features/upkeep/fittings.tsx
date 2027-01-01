import { motion } from 'motion/react'
import { cx } from '@/lib/cx'
import { spring } from '@/motion/tokens'
import type { Tone } from '@/ui/Lamp'

/** Glass, from where the light falls on it to its edge. */
const glass: Record<Tone, [string, string, string, string]> = {
  go: ['#c9ffdf', '#2fc777', '#11693a', '47 199 119'],
  bay: ['#fff3c4', '#ffc233', '#b57c00', '255 194 51'],
  stop: ['#ffd9d2', '#ee4b34', '#8f1c0d', '238 75 52'],
  enamel: ['#dce5ff', '#4a6cf0', '#1a318f', '74 108 240'],
  off: ['#aab5af', '#76837c', '#48534d', '0 0 0'],
}

/**
 * The pilot lamp from an electrical panel. Every machine has one, and it says what the words beside it say. `lit` turns the glass on;
 * without it the lamp is dark. Going from dark to lit, or from one colour to another, is a crossfade and one soft flash.
 */
export function PilotLamp({ tone, lit = true, size = 48, flash, className }: { tone: Tone; lit?: boolean; size?: number; /** Flashes once when this changes to true. */ flash?: boolean; className?: string }) {
  const [light, body, edge, glow] = glass[tone]
  const dome = (a: string, b: string, c: string) => `radial-gradient(circle at 37% 30%, ${a} 0 8%, ${b} 46%, ${c} 100%)`
  const on = lit && tone !== 'off'
  return (
    <span className={cx('relative inline-block shrink-0 rounded-full', className)} style={{ width: size, height: size, background: 'linear-gradient(150deg,#f7f9f7 8%,#b9c3bd 48%,#7f8b85)', boxShadow: '0 1px 2px rgb(0 0 0 / 0.4)' }} aria-hidden>
      <motion.span className="pointer-events-none absolute rounded-full" style={{ inset: -size * 0.5, background: `radial-gradient(closest-side, rgb(${glow} / 0.6), rgb(${glow} / 0.17) 60%, transparent)` }} initial={false} animate={{ opacity: on ? 1 : 0, scale: on ? 1 : 0.7 }} transition={spring.calm} />
      {flash && <motion.span className="pointer-events-none absolute inset-0 rounded-full" style={{ boxShadow: `0 0 0 ${size * 0.07}px rgb(${glow})` }} initial={{ scale: 1, opacity: 0.9 }} animate={{ scale: 3.1, opacity: 0 }} transition={{ duration: 0.75, ease: [0.05, 0.7, 0.1, 1] }} />}
      <span className="absolute inset-[7%] rounded-full bg-[#2d3732]" />
      <span className="absolute inset-[13%] rounded-full" style={{ background: dome(...(glass.off.slice(0, 3) as [string, string, string])) }} />
      <motion.span key={tone} className="absolute inset-[13%] rounded-full" style={{ background: dome(light, body, edge) }} initial={{ opacity: 0 }} animate={{ opacity: on ? 1 : 0.16 }} transition={spring.calm} />
      <span className="absolute left-[27%] top-[21%] h-[17%] w-[27%] -rotate-[24deg] rounded-full bg-white/65 blur-[0.5px]" />
    </span>
  )
}

const plate = {
  s: 'text-[0.8125rem] px-[1em] py-[0.12em] rounded-[4px] [--rivet:3px] [--in:3px]',
  m: 'text-[1.0625rem] px-[1.05em] py-[0.28em] rounded-[5px] [--rivet:4px] [--in:4px]',
  l: 'text-[1.5rem] px-[1em] py-[0.36em] rounded-[7px] [--rivet:6px] [--in:6px]',
}
const letters = { s: '0.8125rem', m: '1.0625rem', l: '1.5rem' }
/**
 * The metal plate riveted to a machine, with the code that is on its label. For one that hangs in a picture `fit` says how much of its width
 * the plate may take, in per cent. A long code gets smaller letters for that, because half a code is none.
 */
export function RatingPlate({ code, size = 's', fit, className }: { code: string; size?: keyof typeof plate; fit?: number; className?: string }) {
  const rivet = 'absolute size-[var(--rivet)] rounded-full bg-[radial-gradient(circle_at_35%_30%,#fff,#8b9690_60%,#5c6862)]'
  return (
    <span className={cx('relative inline-block max-w-full shrink-0 truncate whitespace-nowrap text-center align-middle font-[720] leading-[1.35] tracking-[0.02em] text-[#1d2521] [font-stretch:84%] t-num', plate[size], className)} style={{ ...(fit && { maxWidth: `${fit}cqw`, fontSize: `min(${letters[size]}, ${(fit / (code.length * 0.54 + 2.1)).toFixed(2)}cqw)` }), background: 'linear-gradient(172deg,#f3f5f3,#cdd5d0 46%,#e4e9e5 70%,#c2cbc6)', boxShadow: 'inset 0 0 0 1px #97a39c, 0 1px 1.5px rgb(0 0 0 / 0.28)' }}>
      {size === 's' ? (
        <>
          <span className={cx(rivet, 'left-[var(--in)] top-1/2 -translate-y-1/2')} aria-hidden />
          <span className={cx(rivet, 'right-[var(--in)] top-1/2 -translate-y-1/2')} aria-hidden />
        </>
      ) : (
        ['left-[var(--in)] top-[var(--in)]', 'right-[var(--in)] top-[var(--in)]', 'bottom-[var(--in)] left-[var(--in)]', 'bottom-[var(--in)] right-[var(--in)]'].map((at) => <span key={at} className={cx(rivet, at)} aria-hidden />)
      )}
      <span className="relative top-[0.05em]">{code}</span>
    </span>
  )
}
