/** Memory Foundation module ported from the donor line; keep it independent from renderer, IPC, and AI wiring while Markdown remains canonical and PGLite remains derived. */
import { createHash } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

export interface MemoryWriteCoordinatorOptions {
  root: string
  staleMs?: number
  retryMs?: number
}

interface LockMetadata {
  ownerId: string
  pid: number
  createdAt: string
  heartbeatAt: string
  pathsHash: string
}

export class MemoryWriteCoordinator {
  private readonly ownerId = `${process.pid}-${crypto.randomUUID()}`
  private readonly staleMs: number
  private readonly retryMs: number
  private queue: Promise<unknown> = Promise.resolve()

  constructor(private readonly options: MemoryWriteCoordinatorOptions) {
    this.staleMs = options.staleMs ?? 30_000
    this.retryMs = options.retryMs ?? 25
  }

  async withFileLock<T>(paths: string[], task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(() => this.withFileLockNow(paths, task), () => this.withFileLockNow(paths, task))
    this.queue = run.catch(() => undefined)
    return await run
  }

  async lockPathFor(path: string): Promise<string> {
    const directory = this.lockDirectory()
    await mkdir(directory, { recursive: true })
    return join(directory, `${hashPath(resolve(path))}.lock.json`)
  }

  private async withFileLockNow<T>(paths: string[], task: () => Promise<T>): Promise<T> {
    if (!paths.length) return await task()
    const lockPaths = [...new Set(await Promise.all(paths.map((path) => this.lockPathFor(path))))].sort()
    const pathsHash = hashPath(lockPaths.join('|'))
    const acquired: string[] = []
    let heartbeat: NodeJS.Timeout | undefined
    try {
      for (const lockPath of lockPaths) {
        await this.acquire(lockPath, pathsHash)
        acquired.push(lockPath)
      }
      heartbeat = setInterval(() => {
        for (const lockPath of acquired) {
          void this.writeLock(lockPath, pathsHash).catch(() => undefined)
        }
      }, Math.max(10, Math.floor(this.staleMs / 3)))
      return await task()
    } finally {
      if (heartbeat) clearInterval(heartbeat)
      await Promise.all(acquired.reverse().map((lockPath) => this.release(lockPath)))
    }
  }

  private async acquire(lockPath: string, pathsHash: string): Promise<void> {
    while (true) {
      try {
        await this.writeLock(lockPath, pathsHash, 'wx')
        return
      } catch (error) {
        if (!(error instanceof Error) || !('code' in error) || error.code !== 'EEXIST') throw error
        if (await this.tryRemoveStale(lockPath)) continue
        await new Promise((resolve) => setTimeout(resolve, this.retryMs))
      }
    }
  }

  private async writeLock(lockPath: string, pathsHash: string, flag: 'w' | 'wx' = 'w'): Promise<void> {
    const now = new Date().toISOString()
    const metadata: LockMetadata = {
      ownerId: this.ownerId,
      pid: process.pid,
      createdAt: now,
      heartbeatAt: now,
      pathsHash
    }
    await writeFile(lockPath, `${JSON.stringify(metadata, null, 2)}\n`, { encoding: 'utf8', flag })
  }

  private async tryRemoveStale(lockPath: string): Promise<boolean> {
    try {
      const parsed = JSON.parse(await readFile(lockPath, 'utf8')) as Partial<LockMetadata>
      const heartbeat = typeof parsed.heartbeatAt === 'string' ? Date.parse(parsed.heartbeatAt) : 0
      if (Number.isFinite(heartbeat) && Date.now() - heartbeat > this.staleMs) {
        await rm(lockPath, { force: true })
        return true
      }
    } catch {
      await rm(lockPath, { force: true })
      return true
    }
    return false
  }

  private async release(lockPath: string): Promise<void> {
    try {
      const parsed = JSON.parse(await readFile(lockPath, 'utf8')) as Partial<LockMetadata>
      if (parsed.ownerId === this.ownerId) await rm(lockPath, { force: true })
    } catch {
      // Missing or corrupt lock on release is not worth blocking normal app shutdown.
    }
  }

  private lockDirectory(): string {
    return join(this.options.root, '.knowex', 'tmp', 'memory-locks')
  }
}

function hashPath(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex')
}
