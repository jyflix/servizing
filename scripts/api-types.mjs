// Writes docs/API.md: every procedure with its real input and output types, read from the compiler.
// It assigns a wrong value to each type and collects what tsc says the right one would be.
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const probe = `${root}server/.api-probe.ts`
const list = `${root}server/.api-list.ts`
// Written in one go: ending the process would cut off anything still waiting to be printed.
writeFileSync(list, `import { writeSync } from 'node:fs'\nimport { appRouter } from './router'\nwriteSync(1, Object.entries(appRouter._def.procedures as unknown as Record<string, { _def: { type: string } }>).map(([k, v]) => k + ' ' + v._def.type).join('\\n'))\nprocess.exit(0)\n`)
try {
  const procs = execFileSync('npx', ['tsx', list], { cwd: root, encoding: 'utf8' }).trim().split('\n').map((l) => l.split(' '))
  const lines = [`import type { inferRouterInputs, inferRouterOutputs } from '@trpc/server'`, `import type { AppRouter } from './router'`, `type I = inferRouterInputs<AppRouter>`, `type O = inferRouterOutputs<AppRouter>`, `declare const wrong: unique symbol`]
  for (const [p] of procs) {
    const [a, b] = p.split('.')
    lines.push(`export const i_${a}_${b}: I['${a}']['${b}'] = wrong`, `export const o_${a}_${b}: O['${a}']['${b}'] = wrong`)
  }
  writeFileSync(probe, lines.join('\n'))
  writeFileSync(`${root}tsconfig.probe.json`, JSON.stringify({ extends: './tsconfig.json', compilerOptions: { noErrorTruncation: true }, include: ['server/.api-probe.ts', 'web/env.d.ts'] }))
  const out = spawnSync('npx', ['tsc', '-p', 'tsconfig.probe.json', '--pretty', 'false'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 }).stdout
  const types = {}
  const source = readFileSync(probe, 'utf8').split('\n')
  for (const m of out.matchAll(/^server\/\.api-probe\.ts\((\d+),\d+\): error TS\d+: Type '(?:typeof wrong|unique symbol)' (?:is not assignable to type|has no properties in common with type) '([\s\S]*?)'\.$/gm)) {
    const name = source[Number(m[1]) - 1].match(/const (\w+):/)[1]
    types[name] ??= m[2]
  }
  const tidy = (t) =>
    (t ?? 'void')
      .replace(/import\("[^"]+"\)\./g, '')
      .replace(/\b(\w+)\?: ([^;{}|]+) \| undefined;/g, '$1?: $2;')
      .replace(/readonly /g, '')
      .replace(/; }/g, ' }')
      .replace(/;/g, ',')
  let area = ''
  let md = '# API reference\n\nGenerated from the types by `node scripts/api-types.mjs`. Do not edit.\n\nMoney is in paise. `day` and `on` strings are `YYYY-MM-DD` in Indian time. `!` marks a mutation.\n'
  for (const [p, type] of procs) {
    const [a, b] = p.split('.')
    if (a !== area) md += `\n## ${(area = a)}\n`
    md += `\n**${p}**${type === 'mutation' ? ' !' : ''}\n- in: \`${tidy(types[`i_${a}_${b}`])}\`\n- out: \`${tidy(types[`o_${a}_${b}`])}\`\n`
  }
  writeFileSync(`${root}docs/API.md`, md)
  console.log(`${procs.length} procedures, ${Object.keys(types).length} types, ${Math.round(md.length / 1024)} KB`)
} finally {
  for (const f of [probe, list, `${root}tsconfig.probe.json`]) rmSync(f, { force: true })
}
