import './host/env'
import { fileURLToPath } from 'node:url'
import { Problem, readConfig } from './host/config'
import { printLink } from './host/link'
import { start } from './host/start'

process.on('unhandledRejection', (error) => console.error('something failed in the background', error))

/** `npm run build` puts the web app beside the server. When running from source it is in `dist`. */
const bundled = import.meta.url.endsWith('/dist/server/index.mjs')
const webDir = fileURLToPath(new URL(bundled ? '../web' : '../dist/web', import.meta.url))

try {
  const config = readConfig(process.env)
  const [order, ...rest] = process.argv.slice(2)
  if (order === 'link') {
    await printLink(config, rest.join(' '))
    process.exit(0)
  }
  const app = await start(config, webDir)
  let stopping = false
  const stop = async () => {
    if (stopping) return
    stopping = true
    console.log('Stopping…')
    // A database that has gone away must not keep a dead server on its feet.
    setTimeout(() => process.exit(1), 8_000).unref()
    await app.stop()
    process.exit(0)
  }
  process.on('SIGTERM', () => void stop())
  process.on('SIGINT', () => void stop())
} catch (error) {
  console.error(error instanceof Problem ? `\n${error.message}\n` : error)
  process.exit(1)
}
