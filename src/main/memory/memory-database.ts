/** Shared ownership of the derived Memory database. Index and queue must use
 * one initialized PGlite instance per directory, and the last owner closes it. */
import { resolve } from 'node:path'
import type { PGlite } from '@electric-sql/pglite'
import { openPglite } from './pglite-runtime'
import { installMemoryIndexSchema } from './memory-index-schema'

export interface MemoryDatabaseLease {
  db: PGlite
  release(): Promise<void>
}

interface DatabaseEntry {
  ready: Promise<PGlite>
  references: number
  closing?: Promise<void>
}

const databases = new Map<string, DatabaseEntry>()

export async function acquireMemoryDatabase(dataDir: string): Promise<MemoryDatabaseLease> {
  const absolute = resolve(dataDir)
  const key = process.platform === 'win32' ? absolute.toLowerCase() : absolute
  let entry = databases.get(key)
  if (entry?.closing) {
    await entry.closing
    return acquireMemoryDatabase(dataDir)
  }
  if (!entry) {
    entry = { references: 0, ready: initializeDatabase(absolute) }
    databases.set(key, entry)
  }
  const owned = entry
  owned.references += 1
  let db: PGlite
  try {
    db = await owned.ready
  } catch (error) {
    if (databases.get(key) === owned) databases.delete(key)
    throw error
  }
  let released = false
  return {
    db,
    release: async () => {
      if (released) return
      released = true
      if (--owned.references > 0) return
      owned.closing = db.close().finally(() => {
        if (databases.get(key) === owned) databases.delete(key)
      })
      await owned.closing
    }
  }
}

async function initializeDatabase(dataDir: string): Promise<PGlite> {
  const db = await openPglite(dataDir)
  try {
    await installMemoryIndexSchema(db)
    return db
  } catch (error) {
    await db.close()
    throw error
  }
}
