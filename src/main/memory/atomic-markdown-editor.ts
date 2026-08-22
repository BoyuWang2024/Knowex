/** Memory Foundation module ported from the donor line; keep it independent from renderer, IPC, and AI wiring while Markdown remains canonical and PGLite remains derived. */
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { MemoryWriteCoordinator } from './memory-write-coordinator'
import { resolvePathInsideRoot } from './memory-path-policy'

export interface AtomicMarkdownUpdateInput {
  root: string
  targetPath: string
  expectedSha256?: string
  transform: (current: string) => string | Promise<string>
  beforeCommit?: () => Promise<void>
  afterTempWrite?: () => Promise<void>
}

export interface AtomicMarkdownUpdateResult {
  targetPath: string
  previousSha256: string
  nextSha256: string
  committed: true
}

export interface MarkdownRecoveryIntent {
  id: string
  state: 'pending'
  targetPath: string
  targetSha256: string
  nextSha256: string
  createdAt: string
}

interface StoredIntent extends MarkdownRecoveryIntent {
  tempPath: string
}

export class AtomicMarkdownEditor {
  private readonly queues = new Map<string, Promise<unknown>>()

  constructor(private readonly coordinator?: MemoryWriteCoordinator) {}

  async update(input: AtomicMarkdownUpdateInput): Promise<AtomicMarkdownUpdateResult> {
    const resolved = await this.prepareTarget(input.root, input.targetPath)
    const task = () => this.enqueue(resolved.targetRealPath, () => this.updateNow(input, resolved.targetPath, resolved.targetRealPath))
    return this.coordinator ? await this.coordinator.withFileLock([resolved.targetRealPath], task) : await task()
  }

  async recover(root: string): Promise<MarkdownRecoveryIntent[]> {
    const intentDirectory = intentDir(root)
    let entries: string[]
    try {
      entries = await readdir(intentDirectory)
    } catch {
      return []
    }
    const intents: MarkdownRecoveryIntent[] = []
    for (const entry of entries) {
      if (!entry.endsWith('.json')) continue
      try {
        const parsed = JSON.parse(await readFile(join(intentDirectory, entry), 'utf8')) as StoredIntent
        intents.push({
          id: parsed.id,
          state: 'pending',
          targetPath: parsed.targetPath,
          targetSha256: parsed.targetSha256,
          nextSha256: parsed.nextSha256,
          createdAt: parsed.createdAt
        })
      } catch {
        // Corrupt recovery metadata is ignored here; diagnostics can surface it later.
      }
    }
    return intents
  }

  private async prepareTarget(root: string, targetPath: string): Promise<{ targetPath: string; targetRealPath: string }> {
    await mkdir(root, { recursive: true })
    const rootResolved = await resolvePathInsideRoot({ root, targetPath })
    await mkdir(dirname(rootResolved.targetPath), { recursive: true })
    const resolved = await resolvePathInsideRoot({ root, targetPath: rootResolved.targetPath })
    return { targetPath: resolved.targetPath, targetRealPath: resolved.targetRealPath }
  }

  private async updateNow(input: AtomicMarkdownUpdateInput, targetPath: string, targetRealPath: string): Promise<AtomicMarkdownUpdateResult> {
    const current = await readTextIfExists(targetPath)
    const previousSha256 = sha256Text(current)
    if (input.expectedSha256 && input.expectedSha256 !== previousSha256) {
      throw new Error('Markdown file changed before Memory update could begin.')
    }
    const next = await input.transform(current)
    const nextSha256 = sha256Text(next)
    const tempPath = `${targetPath}.tmp-${process.pid}-${crypto.randomUUID()}`
    const intent = await this.writeIntent(input.root, targetRealPath, tempPath, previousSha256, nextSha256)
    await writeFile(tempPath, next, 'utf8')
    await input.afterTempWrite?.()
    const tempHash = sha256Text(await readFile(tempPath, 'utf8'))
    if (tempHash !== nextSha256) throw new Error('Temporary Markdown write failed validation.')
    await input.beforeCommit?.()
    const latest = await readTextIfExists(targetPath)
    if (sha256Text(latest) !== previousSha256) {
      throw new Error('Markdown file changed before Memory update could commit.')
    }
    await retryRename(tempPath, targetPath)
    await rm(intent, { force: true })
    return { targetPath, previousSha256, nextSha256, committed: true }
  }

  private async writeIntent(root: string, targetPath: string, tempPath: string, targetSha256: string, nextSha256: string): Promise<string> {
    const directory = intentDir(root)
    await mkdir(directory, { recursive: true })
    const id = sha256Text(targetPath).slice(0, 32)
    const path = join(directory, `${id}.json`)
    const intent: StoredIntent = {
      id,
      state: 'pending',
      targetPath,
      tempPath,
      targetSha256,
      nextSha256,
      createdAt: new Date().toISOString()
    }
    await writeFile(path, `${JSON.stringify(intent, null, 2)}\n`, 'utf8')
    return path
  }

  private async enqueue<T>(key: string, task: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(key) ?? Promise.resolve()
    const next = previous.then(task, task)
    this.queues.set(key, next.catch(() => undefined))
    try {
      return await next
    } finally {
      if (this.queues.get(key) === next) this.queues.delete(key)
    }
  }
}

export function sha256Text(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex')
}

async function readTextIfExists(path: string): Promise<string> {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return ''
    throw error
  }
}

async function retryRename(from: string, to: string): Promise<void> {
  let lastError: unknown
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      await rename(from, to)
      return
    } catch (error) {
      lastError = error
      if (!(error instanceof Error) || !('code' in error) || !['EBUSY', 'EPERM', 'EACCES'].includes(String(error.code))) throw error
      await new Promise((resolve) => setTimeout(resolve, 25 * (attempt + 1)))
    }
  }
  throw lastError
}

function intentDir(root: string): string {
  return join(root, '.knowex', 'tmp', 'memory-intents')
}
