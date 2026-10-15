/** Ensures Memory source discovery registers known canonical files without broad filesystem scans. */
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, describe, expect, it } from 'vitest'
import type { DocumentRecord } from '../../shared/domain/models'
import { MemorySourceDiscoveryService } from './memory-source-discovery'
import { MemorySourceRegistry } from './memory-source-registry'

const roots: string[] = []

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

function document(id: string): DocumentRecord {
  return {
    id,
    title: `Document ${id}`,
    kind: 'pdf',
    source: 'local',
    sourceName: `${id}.pdf`,
    openedAt: '2026-08-15T00:00:00.000Z'
  }
}

describe('MemorySourceDiscoveryService', () => {
  it('holds superseded readers until the newest workspace scope is ready', async () => {
    const root = await mkdtemp(join(tmpdir(), 'knowex-memory-discovery-race-')); roots.push(root)
    const registry = new MemorySourceRegistry()
    await registry.register({ sourceId: 'old', root, filePath: join(root, 'old.md'), kind: 'workspace' })
    const releases: Array<(identity: { workspaceId: string; workspacePath: string }) => void> = []
    const service = new MemorySourceDiscoveryService({ registry, profileRoot: root, brainId: 'brain', repository: { getWorkspaceIdentity: () => new Promise(resolve => { releases.push(resolve) }) } })
    let observed: string[] | undefined
    const first = service.discover().then(() => { observed = registry.list().map(source => source.sourceId) })
    const latest = service.discover()
    releases[0]({ workspaceId: 'new', workspacePath: root })
    await new Promise(resolve => setImmediate(resolve))
    expect(observed).toBeUndefined()
    releases[1]({ workspaceId: 'new', workspacePath: root })
    await Promise.all([first, latest])
    expect(observed).not.toContain('old')
  })

  it('registers only profile, workspace, and known document note files that already exist', async () => {
    const root = await mkdtemp(join(tmpdir(), 'knowex-memory-discovery-'))
    roots.push(root)
    const profileRoot = join(root, 'profile')
    const workspaceRoot = join(root, 'workspace')
    await mkdir(join(profileRoot, 'memory'), { recursive: true })
    await mkdir(join(workspaceRoot, 'memory'), { recursive: true })
    await mkdir(join(workspaceRoot, 'notes'), { recursive: true })
    await writeFile(join(profileRoot, 'memory', 'profile.md'), '# Profile\n', 'utf8')
    await writeFile(join(workspaceRoot, 'memory', 'workspace.md'), '# Workspace\n', 'utf8')
    await writeFile(join(workspaceRoot, 'notes', 'doc-1.md'), '# Paper\n', 'utf8')

    const registry = new MemorySourceRegistry()
    const service = new MemorySourceDiscoveryService({
      registry,
      profileRoot,
      brainId: 'brain_123e4567-e89b-12d3-a456-426614174000',
      repository: {
        getWorkspaceIdentity: async () => ({ workspacePath: workspaceRoot, workspaceId: 'ws_123e4567-e89b-12d3-a456-426614174000' }),
        listDocuments: async () => [document('doc-1'), document('missing-doc')]
      }
    })

    await expect(service.discover()).resolves.toBe(3)
    expect(registry.list().map((source) => source.kind).sort()).toEqual(['profile', 'research', 'workspace'])
    expect(registry.list().every((source) => source.filePath.startsWith(root))).toBe(true)
  })

  it('keeps discovery fail-open when no workspace is selected', async () => {
    const root = await mkdtemp(join(tmpdir(), 'knowex-memory-discovery-'))
    roots.push(root)
    const registry = new MemorySourceRegistry()
    const service = new MemorySourceDiscoveryService({
      registry,
      profileRoot: join(root, 'profile'),
      brainId: 'brain_123e4567-e89b-12d3-a456-426614174000',
      repository: {
        getWorkspaceIdentity: async () => { throw new Error('No workspace') }
      }
    })

    await expect(service.discover()).resolves.toBe(0)
    expect(registry.list()).toEqual([])
  })
})
