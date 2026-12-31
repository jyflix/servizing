import type { Skill } from '@shared/catalog'
import type { CheckItem } from '@shared/settings'
import type { AssetKind } from '@shared/upkeep'

export type Draft = Omit<CheckItem, 'id'> & { id?: string }
export interface Starter {
  title: string
  days: number
  skill: Skill
  checks: Draft[]
}
const tick = (label: string): Draft => ({ label, kind: 'tick' })
const number = (label: string, unit: string, min?: number, max?: number): Draft => ({ label, kind: 'number', unit, min, max })

/**
 * Lists to begin with, so that nobody has to invent one at a desk. They are what the makers ask for in broad terms; the ranges are
 * the usual ones and are there to be corrected from the machine's own plate. Every line of them is known in Hindi too.
 */
export const STARTERS: Record<AssetKind | 'round', Starter[]> = {
  lift: [{ title: 'Monthly service', days: 30, skill: 'lift', checks: [tick('Doors open and close smoothly'), tick('Alarm and intercom answer'), tick('Rescue device brings it to a floor'), number('Levelling at the ground floor', 'mm', 0, 8), tick('Light and fan work inside'), tick('Guide rails greased')] }],
  dg: [
    { title: 'Weekly test run', days: 7, skill: 'electrician', checks: [number('Oil pressure', 'bar', 2, 5), number('Coolant temperature', '°C', 60, 92), number('Battery', 'volt', 12, 14.5), number('Diesel in the tank', '%', 40, 100), tick('No oil or diesel leak'), tick('Took the load within 15 seconds')] },
  ],
  pump: [
    { title: 'Morning check', days: 1, skill: 'plant', checks: [number('Delivery pressure', 'bar', 2, 4), number('Motor current', 'amp', 6, 14), tick('No leak at the seal'), tick('Runs without noise')] },
    { title: 'Weekly check', days: 7, skill: 'plumber', checks: [number('Motor current', 'amp', 6, 14), tick('No leak at the joints'), tick('Runs without noise')] },
  ],
  stp: [{ title: 'Daily round', days: 1, skill: 'plant', checks: [number('pH at the outlet', '', 6.5, 8.5), tick('Blower running'), tick('No smell at the fence'), number('Sludge level', '%', 10, 60)] }],
  wtp: [{ title: 'Salt and hardness', days: 7, skill: 'plant', checks: [number('Hardness', 'ppm', 20, 120), tick('Salt filled')] }],
  transformer: [{ title: 'Monthly check', days: 30, skill: 'electrician', checks: [number('Oil temperature', '°C', 20, 75), tick('Silica gel is blue'), tick('No oil leak'), tick('Fence is locked')] }],
  panel: [{ title: 'Tighten and check for heat', days: 90, skill: 'electrician', checks: [tick('All joints tight'), number('Hottest joint', '°C', 20, 65), tick('Panel is clean and dry')] }],
  fire: [
    { title: 'Monthly test run', days: 30, skill: 'electrician', checks: [number('Pressure at the hydrant', 'bar', 3.5, 7), tick('Starts by itself when pressure drops'), tick('Hose boxes complete'), tick('Extinguishers in place and in date')] },
    { title: 'Alarm test', days: 30, skill: 'electrician', checks: [tick('Smoke detector, one on each floor'), tick('Hooter heard in every tower'), tick('Battery holds for ten minutes')] },
  ],
  pool: [{ title: 'Water test', days: 2, skill: 'plant', checks: [number('pH', '', 7.2, 7.8), number('Chlorine', 'ppm', 1, 3), tick('Filter washed'), tick('Water is clear to the bottom')] }],
  cctv: [{ title: 'Camera round', days: 14, skill: 'electrician', checks: [tick('All cameras show a picture'), tick('Thirty days of recording'), tick('Clock is right')] }],
  gate: [{ title: 'Monthly check', days: 30, skill: 'electrician', checks: [tick('Arm goes up and down smoothly'), tick('Stops when something is under it'), tick('Opens by hand when the power fails')] }],
  solar: [{ title: 'Wash the panels', days: 14, skill: 'housekeeping', checks: [tick('All panels washed'), tick('No crack or loose wire'), tick('Inverter light is green')] }],
  hvac: [{ title: 'Monthly service', days: 30, skill: 'electrician', checks: [tick('Filters washed'), tick('Cools within ten minutes'), tick('Drain pipe is clear')] }],
  other: [{ title: 'Monthly check', days: 30, skill: 'multi_skill', checks: [tick('Clean and working'), tick('Runs without noise')] }],
  round: [
    { title: 'Leak round: risers and terrace pipes', days: 14, skill: 'plumber', checks: [tick('Tower A, both risers'), tick('Tower B, both risers'), tick('Terrace tanks and overflow pipes')] },
    { title: 'Overhead tanks: clean and disinfect', days: 180, skill: 'plant', checks: [tick('Tower A tank'), tick('Tower B tank'), number('Chlorine after filling', 'ppm', 0.2, 1)] },
    { title: 'Play area safety check', days: 30, skill: 'gardener', checks: [tick('Swings and chains'), tick('Slide, no sharp edges'), tick('Sand is clean')] },
  ],
}

/** Units people reach for, so that `bar` is not written in five ways. */
export const UNITS = ['bar', 'amp', 'volt', '°C', '%', 'ppm', 'mm', 'litre'] as const

const TOWER = /^Tower A\b/
/** A round visits every tower, so its lines are written again for the towers this society has. */
export function forTowers(s: Starter, towers: readonly string[]): Starter {
  const model = s.checks.find((c) => TOWER.test(c.label))
  if (!model || !towers.length) return s
  const names = [...new Set(towers)].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  const each = names.map((name): Draft => ({ ...model, label: model.label.replace(TOWER, `Tower ${name}`) }))
  return { ...s, checks: [...each, ...s.checks.filter((c) => !/^Tower \w+\b/.test(c.label))] }
}
