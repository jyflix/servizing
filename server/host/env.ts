import { existsSync } from 'node:fs'

/** Settings may sit in a `.env` file. Real environment variables win. Import this first: some modules read the environment as they load. */
if (existsSync('.env')) process.loadEnvFile('.env')
