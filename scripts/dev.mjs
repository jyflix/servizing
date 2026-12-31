// `npm run dev`: the API and the web app side by side, restarting as you edit. Ctrl+C stops both.
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
if (existsSync('.env')) process.loadEnvFile('.env')

const env = {
  ...process.env,
  NODE_ENV: 'development',
  // Sample data and one-tap sign-in, unless you ask for a real, empty installation with DEMO=0.
  DEMO: process.env.DEMO?.trim() || '1',
  PORT: process.env.PORT?.trim() || '8787',
  APP_URL: process.env.APP_URL?.trim() || 'http://localhost:5173',
  ...(process.stdout.isTTY ? { FORCE_COLOR: '1' } : {}),
}

/** The command a package installs, started with this same Node so it works on every system. */
const bin = (name) => {
  const { bin } = JSON.parse(readFileSync(join('node_modules', name, 'package.json'), 'utf8'))
  return join('node_modules', name, typeof bin === 'string' ? bin : bin[name])
}

const parts = [
  run('api', 33, [bin('tsx'), 'watch', '--clear-screen=false', 'server/node.ts']),
  run('web', 35, [bin('vite'), '--clearScreen', 'false']),
]

function run(name, colour, args) {
  // On its own terminal group, so Ctrl+C reaches only this script. It then stops each part once and lets the database close.
  const child = spawn(process.execPath, args, { env, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' })
  const tag = process.stdout.isTTY ? `\x1b[${colour}m${name}\x1b[0m │ ` : `${name} │ `
  for (const [from, to] of [[child.stdout, process.stdout], [child.stderr, process.stderr]]) createInterface({ input: from }).on('line', (line) => to.write(`${tag}${line}\n`))
  child.on('error', (error) => {
    console.error(`${name} could not start: ${error.message}`)
    stop(1)
  })
  child.on('exit', (code) => stop(code ?? 0))
  return child
}

let stopping = false
function stop(code) {
  if (stopping) return
  stopping = true
  process.exitCode = code
  for (const child of parts) child.kill('SIGTERM')
  setTimeout(() => {
    for (const child of parts) if (child.exitCode === null) child.kill('SIGKILL')
    process.exit(1)
  }, 8_000).unref()
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => stop(0))
