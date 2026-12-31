import { TREES, type TreeId } from '@shared/catalog'
import { lights, seedOf } from '@/art/light'
import { Tower, towerHeight, towerWidth } from '@/art/parts'
import { useSociety } from '@/app/me'
import { cx } from '@/lib/cx'

const night = lights.night
const CELL = 14
const GROUND = '3.75rem'
/** `lit` is done, `half` is on the way, `dark` is not yet, and `none` is a flat this is not for. */
export type Light = 'lit' | 'half' | 'dark' | 'none'
const colours: Record<Light, string> = { lit: '#ffd36e', half: '#4fb3cf', dark: night.glass, none: night.wall }

export interface LitTower {
  id: string
  name: string
  floors: number
  perFloor: number
  light: (floor: number, place: number) => Light
  /** Said under the tower: `31 of 44`. */
  words: string
}

/** The society at night, where a window is a flat and a lit one has answered. Tapping a tower looks at that tower only. */
export function LitTowers({ towers, picked, onPick, legend }: { towers: LitTower[]; picked: string | null; onPick: (id: string | null) => void; legend: { light: Light; label: string }[] }) {
  const accent = TREES[useSociety().tree as TreeId].bloom
  return (
    <div className="scheme-dark overflow-hidden rounded-card" style={{ background: `linear-gradient(to top, ${night.ground} ${GROUND}, ${night.groundEdge} ${GROUND} calc(${GROUND} + 3px), transparent 0), linear-gradient(${night.sky[0]}, ${night.sky[1]} 55%, ${night.sky[2]} 85%)` }}>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 px-5 pt-4">
        {legend.map((l) => (
          <li key={l.light} className="flex items-center gap-2 text-white/80 t-small">
            <span className="h-3 w-2.5 rounded-[2px] shadow-[0_0_0_1px_rgb(255_255_255/0.3)]" style={{ background: colours[l.light] }} aria-hidden />
            {l.label}
          </li>
        ))}
      </ul>
      <div className="scroll-x px-2.5 pt-5">
        <div className="mx-auto flex min-w-fit items-end justify-center gap-1">
          {towers.map((t) => {
            const on = picked === t.id
            const w = towerWidth(t.perFloor, CELL)
            const h = towerHeight(t.floors, CELL)
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={on}
                aria-label={`Tower ${t.name}: ${t.words}`}
                onClick={() => onPick(on ? null : t.id)}
                className={cx('min-w-[4.25rem] rounded-t-2xl px-1.5 pt-2 text-center text-white transition-[background-color,opacity] duration-150', on ? 'bg-white/14' : 'hover:bg-white/8', picked && !on && 'opacity-50')}
                style={{ flex: `${w} 1 0`, maxWidth: `${(w / CELL) * 1.5}rem` }}
              >
                <svg viewBox={`-2 ${-h} ${w + 4} ${h}`} className="block h-auto w-full" aria-hidden>
                  <Tower x={0} floors={t.floors} perFloor={t.perFloor} cell={CELL} light={night} accent={accent} seed={seedOf(t.id)} name={t.name} window={(f, p) => colours[t.light(f, p)]} />
                </svg>
                <span className="flex flex-col justify-center leading-tight" style={{ height: GROUND }}><span className="t-label font-[700]">{t.name}</span><span className="whitespace-nowrap text-white/75 t-small t-num">{t.words}</span></span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
