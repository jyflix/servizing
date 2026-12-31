import { mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { hostname, tmpdir } from 'node:os'
import { join } from 'node:path'
import { sql } from 'drizzle-orm'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { PERSONAS } from '@shared/personas'
import { schema, type Db } from '../db/client'
import { World } from '../test/harness'
import { openDatabase } from './database'
import { firstStart } from './first'

const seed = vi.fn<(db: Db, opts: { now: Date }) => Promise<void>>()
const begin = (config: { demo: boolean; setupKey?: string }) => firstStart(db, config, async () => seed)

let db: Db
beforeAll(async () => {
  db = (await World.create({ fresh: true })).db
})
beforeEach(async () => {
  await db.execute(sql`truncate orgs, users, app_state cascade`)
  vi.spyOn(console, 'log').mockImplementation(() => {})
  seed.mockReset().mockImplementation(async (into) => {
    await into.insert(schema.orgs).values({ id: 'org_demo', name: 'Sample' })
    await into.insert(schema.users).values({ id: 'usr_demo', phone: PERSONAS[0]!.phone, name: PERSONAS[0]!.name })
  })
})

describe('the first start of a real installation', () => {
  it('gives one key that survives restarts, until the first account exists', async () => {
    const key = await begin({ demo: false })
    expect(key).toMatch(/^\w{4}-\w{4}-\w{4}-\w{4}$/)
    expect(await begin({ demo: false })).toBe(key)
    expect(await begin({ demo: false, setupKey: 'chosen-by-us' })).toBe('chosen-by-us')
    await db.insert(schema.orgs).values({ id: 'org_real', name: 'Vriksha Homes' })
    expect(await begin({ demo: false, setupKey: 'chosen-by-us' })).toBeUndefined()
    expect(seed).not.toHaveBeenCalled()
  })
})

describe('the demo', () => {
  it('fills an empty database once', async () => {
    expect(await begin({ demo: true })).toBeUndefined()
    await begin({ demo: true })
    expect(seed).toHaveBeenCalledTimes(1)
    expect(await db.select().from(schema.orgs)).toHaveLength(1)
  })
  it('leaves nothing half filled when it fails, so the next start tries again', async () => {
    seed.mockImplementationOnce(async (into) => {
      await into.insert(schema.orgs).values({ id: 'org_half', name: 'Half' })
      throw new Error('expected in this test')
    })
    await expect(begin({ demo: true })).rejects.toThrow('expected in this test')
    expect(await db.select().from(schema.orgs)).toHaveLength(0)
    await begin({ demo: true })
    expect((await db.select().from(schema.orgs)).map((o) => o.id)).toEqual(['org_demo'])
  })
  it('refuses to open a real society to everyone', async () => {
    await db.insert(schema.orgs).values({ id: 'org_real', name: 'Vriksha Homes' })
    await expect(begin({ demo: true })).rejects.toThrow('This database belongs to a real society')
    expect(seed).not.toHaveBeenCalled()
  })
})

describe('the local data folder', () => {
  it('belongs to one server at a time, and is free again after a crash', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'chowk-'))
    const mark = join(dataDir, 'in-use')
    for (const holder of [`${hostname()} ${process.ppid}`, `another-container ${process.pid}`]) {
      writeFileSync(mark, holder)
      await expect(openDatabase({ dataDir })).rejects.toThrow('Another copy of the server is already using')
    }
    // Nobody has touched the file for a while, so whoever wrote it is gone, even if something else now has its number.
    utimesSync(mark, new Date(Date.now() - 60_000), new Date(Date.now() - 60_000))
    const open = await openDatabase({ dataDir })
    expect(readFileSync(mark, 'utf8')).toBe(`${hostname()} ${process.pid}`)
    await open.close()
    expect(() => readFileSync(mark)).toThrow('ENOENT')
    rmSync(dataDir, { recursive: true })
  })
})
