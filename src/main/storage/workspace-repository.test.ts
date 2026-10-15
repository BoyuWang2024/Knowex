/** Covers workspace index lifecycle, v1-to-v2 identity migration, and preservation of annotation state. */
import { access, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { RegionRecord, VideoKnowledgeItem, VideoRecord } from '../../shared/domain/models'
import { LocalAssetStore } from '../assets/local-asset-store'
import type { ConfigStore } from './config-store'
import { WorkspaceRepository } from './workspace-repository'

const workspaces: string[] = []

async function makeRepository(): Promise<{ path: string; repository: WorkspaceRepository }> {
  const path = join(tmpdir(), `knowex-workspace-${crypto.randomUUID()}`)
  workspaces.push(path)
  const config = { getWorkspacePath: async () => path } as unknown as ConfigStore
  const repository = new WorkspaceRepository(config)
  await repository.ensureWorkspace()
  return { path, repository }
}

async function makeRepositoryWithIndex(index: Record<string, unknown>): Promise<{ path: string; repository: WorkspaceRepository }> {
  const path = join(tmpdir(), `knowex-workspace-${crypto.randomUUID()}`)
  workspaces.push(path)
  await mkdir(join(path, '.knowex'), { recursive: true })
  await writeFile(join(path, '.knowex', 'index.json'), `${JSON.stringify(index, null, 2)}\n`, 'utf8')
  const config = { getWorkspacePath: async () => path } as unknown as ConfigStore
  const repository = new WorkspaceRepository(config)
  await repository.ensureWorkspace()
  return { path, repository }
}

function region(id: string): RegionRecord {
  const createdAt = '2026-07-23T00:00:00.000Z'
  return {
    asset: {
      id: `asset-${id}`,
      kind: 'highlight',
      anchor: { documentId: 'doc-1', pageOrSlide: 1, rect: { x: 0.1, y: 0.1, width: 0.2, height: 0.03 }, zoomAtCapture: 1 },
      createdAt
    },
    note: { id, assetId: `asset-${id}`, title: '', annotation: '', tags: [], conversation: [], createdAt, updatedAt: createdAt }
  }
}

async function readRawIndex(path: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(join(path, '.knowex', 'index.json'), 'utf8'))
}

afterEach(async () => {
  await Promise.all(workspaces.splice(0).map((path) => rm(path, { recursive: true, force: true })))
})

describe('workspace lifecycle', () => {
  it('initializes one workspace identity under concurrent service reads', async () => {
    const path = join(tmpdir(), `knowex-workspace-${crypto.randomUUID()}`); workspaces.push(path)
    const config = { getWorkspacePath: async () => path } as unknown as ConfigStore
    const outcomes = await Promise.allSettled(Array.from({ length: 12 }, () => new WorkspaceRepository(config).getWorkspaceIdentity()))
    expect(outcomes.every(result => result.status === 'fulfilled')).toBe(true)
    const identities = outcomes.flatMap(result => result.status === 'fulfilled' ? [result.value.workspaceId] : [])
    expect(new Set(identities).size).toBe(1)
  })

  it('serializes migration and independent document writes across repositories', async () => {
    const { path } = await makeRepositoryWithIndex({ version: 1, documents: [], regions: [], updatedAt: '2026-01-01' })
    const config = { getWorkspacePath: async () => path } as unknown as ConfigStore
    const outcomes = await Promise.allSettled(Array.from({ length: 8 }, (_, i) => new WorkspaceRepository(config).upsertDocument({ id: `doc-${i}`, title: `Document ${i}`, kind: 'pdf', source: 'local', sourceName: `${i}.pdf`, openedAt: '2026-01-01T00:00:00Z' })))
    expect(outcomes.every(result => result.status === 'fulfilled')).toBe(true)
    expect((await new WorkspaceRepository(config).listDocuments()).map(document => document.id).sort()).toEqual(Array.from({ length: 8 }, (_, i) => `doc-${i}`))
  })

  it('keeps queued mutations bound to the workspace selected when each action started', async () => {
    const root = join(tmpdir(), `knowex-workspace-${crypto.randomUUID()}`); workspaces.push(root)
    const a = join(root, 'a'); const b = join(root, 'b'); let selected = a
    const repository = new WorkspaceRepository({ getWorkspacePath: async () => selected } as unknown as ConfigStore)
    await repository.ensureWorkspace(a); await repository.ensureWorkspace(b)
    const read = repository.readIndex.bind(repository)
    const persistence = repository as unknown as { writeIndex(path: string, index: unknown): Promise<void> }
    const write = persistence.writeIndex.bind(repository)
    let release!: () => void
    const gate = new Promise<void>(resolve => { release = resolve })
    const spy = vi.spyOn(persistence, 'writeIndex').mockImplementationOnce(async (pin, index) => { await gate; return write(pin, index) })
    const first = repository.upsertDocument({ id: 'first', title: 'First', kind: 'pdf', source: 'local', sourceName: 'first.pdf', openedAt: '2026-01-01T00:00:00Z' })
    await vi.waitFor(() => expect(spy).toHaveBeenCalled())
    const stamp = new Date().toISOString()
    const record: VideoRecord = { id: 'v1', videoId: 'dQw4w9WgXcQ', platform: 'youtube', sourceUrl: 'https://youtu.be/dQw4w9WgXcQ', canonicalUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', lastPositionSeconds: 0, createdAt: stamp, openedAt: stamp }
    const second = repository.upsertVideo(record)
    await new Promise(resolve => setImmediate(resolve)); selected = b; release()
    await first; await second
    expect((await read(a)).videos).toHaveLength(1); expect((await read(b)).videos).toEqual([])
  })
  it('returns empty document and video libraries before the first workspace is selected', async () => {
    const repository = new WorkspaceRepository({ getWorkspacePath: async () => null } as unknown as ConfigStore)
    await expect(repository.listDocuments()).resolves.toEqual([])
    await expect(repository.listVideos()).resolves.toEqual([])
  })

  it('initializes additive Video defaults in new workspaces', async () => {
    const { path } = await makeRepository()
    const created = await readRawIndex(path)

    expect(created.videos).toEqual([])
    expect(created.videoKnowledgeItems).toEqual([])
    expect(created.transcriptSegments).toEqual([])
    await expect(access(join(path, 'assets', 'video-captures'))).resolves.toBeUndefined()
    await expect(access(join(path, 'notes', 'videos'))).resolves.toBeUndefined()
  })

  it('keeps deleted annotations restorable until the retention period expires', async () => {
    const { repository, path } = await makeRepository()
    await repository.addRegion(region('note-1'))

    const trashed = await repository.trashRegion('note-1')
    expect(await repository.listRegions('doc-1')).toEqual([])
    expect((await repository.listTrash('doc-1'))[0].region.note.id).toBe('note-1')
    expect(new Date(trashed.purgeAfter).getTime() - new Date(trashed.deletedAt).getTime()).toBe(30 * 24 * 60 * 60 * 1000)

    await repository.restoreRegion('note-1')
    expect((await repository.listRegions('doc-1')).map((item) => item.note.id)).toEqual(['note-1'])

    await repository.trashRegion('note-1')
    const purged = await repository.beginExpiredRegionPurges(new Date('2100-01-01T00:00:00.000Z'))
    expect(purged.map((item) => item.note.id)).toEqual(['note-1'])
    expect((await repository.listTrash('doc-1'))[0].purgePending).toBe(true)
    await repository.finishRegionPurge('note-1', path)
    expect(await repository.listTrash('doc-1')).toEqual([])
  })

  it('stages captures in the dedicated temporary directory and can clear abandoned files', async () => {
    const { path, repository } = await makeRepository()
    const assets = new LocalAssetStore(repository)
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
    const saved = await assets.save(png, {
      documentId: 'doc-1', pageOrSlide: 1, rect: { x: 0, y: 0, width: 1, height: 1 }, zoomAtCapture: 1
    })

    await expect(access(join(path, ...saved.relativePath!.split('/')))).resolves.toBeUndefined()
    const temporaryDirectory = join(path, '.knowex', 'tmp')
    expect(await readdir(temporaryDirectory)).toEqual([])
    await mkdir(temporaryDirectory, { recursive: true })
    await writeFile(join(temporaryDirectory, 'abandoned.png'), 'temporary')
    await assets.cleanupTemp()
    expect(await readdir(temporaryDirectory)).toEqual([])
  })

  it('migrates a v1 workspace to v2 with a stable workspaceId while preserving documents and regions', async () => {
    const legacyRegion = region('note-v1')
    const legacyDocument = {
      id: 'doc-v1',
      title: 'Migrated PDF',
      kind: 'pdf',
      source: 'local',
      sourceName: 'migrated.pdf',
      openedAt: '2026-07-23T00:00:00.000Z'
    }
    const legacyTrash = { region: region('note-trash'), deletedAt: '2026-07-24T00:00:00.000Z', purgeAfter: '2026-08-23T00:00:00.000Z' }
    const { path, repository } = await makeRepositoryWithIndex({
      version: 1,
      documents: [legacyDocument],
      regions: [legacyRegion],
      trash: [legacyTrash],
      updatedAt: '2026-07-23T00:00:00.000Z'
    })

    const firstIdentity = await repository.getWorkspaceIdentity()
    const migrated = await readRawIndex(path)
    expect(firstIdentity.workspaceId).toMatch(/^ws_[0-9a-f-]{36}$/i)
    expect(migrated.version).toBe(2)
    expect(migrated.workspaceId).toBe(firstIdentity.workspaceId)
    expect(migrated.documents).toEqual([legacyDocument])
    expect(migrated.regions).toEqual([legacyRegion])
    expect(migrated.trash).toEqual([legacyTrash])
    expect(migrated.videos).toEqual([])
    expect(migrated.videoKnowledgeItems).toEqual([])
    expect(migrated.transcriptSegments).toEqual([])

    const reopened = new WorkspaceRepository({ getWorkspacePath: async () => path } as unknown as ConfigStore)
    expect((await reopened.getWorkspaceIdentity()).workspaceId).toBe(firstIdentity.workspaceId)
  })

  it('preserves donor-era Video arrays while migrating v1 workspace identity', async () => {
    const video: VideoRecord = {
      id: 'video-dQw4w9WgXcQ',
      platform: 'youtube',
      videoId: 'dQw4w9WgXcQ',
      title: 'Legacy video',
      sourceUrl: 'https://youtu.be/dQw4w9WgXcQ',
      canonicalUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      lastPositionSeconds: 12,
      createdAt: '2026-07-23T00:00:00.000Z',
      openedAt: '2026-07-24T00:00:00.000Z'
    }
    const item: VideoKnowledgeItem = {
      id: 'vk-legacy',
      videoId: video.videoId,
      timestampSeconds: 12,
      question: 'What happens here?',
      answer: 'A persisted answer.',
      status: 'unresolved',
      important: false,
      createdAt: '2026-07-24T00:00:00.000Z',
      updatedAt: '2026-07-24T00:00:00.000Z'
    }
    const { repository } = await makeRepositoryWithIndex({
      version: 1,
      documents: [],
      regions: [],
      videos: [video],
      videoKnowledgeItems: [item],
      transcriptSegments: [{ videoId: video.videoId, startTimeSeconds: 10, endTimeSeconds: 14, text: 'Legacy transcript.' }],
      updatedAt: '2026-07-23T00:00:00.000Z'
    })

    const index = await repository.readIndex()
    expect(index.version).toBe(2)
    expect(index.videos).toEqual([video])
    expect(index.videoKnowledgeItems).toEqual([item])
    expect(index.transcriptSegments).toEqual([{ videoId: video.videoId, startTimeSeconds: 10, endTimeSeconds: 14, text: 'Legacy transcript.' }])
  })

  it('creates new workspaces as v2 and rejects unsupported future workspace versions', async () => {
    const { path, repository } = await makeRepository()
    const identity = await repository.getWorkspaceIdentity()
    const created = await readRawIndex(path)
    expect(created.version).toBe(2)
    expect(created.workspaceId).toBe(identity.workspaceId)

    await writeFile(join(path, '.knowex', 'index.json'), `${JSON.stringify({ ...created, version: 99 }, null, 2)}\n`, 'utf8')
    await expect(repository.readIndex()).rejects.toThrow('damaged or unreadable')
  })
})

// Concurrent viewport saves must preserve the separately persisted conversation.
describe('video conversation compatibility', () => {
  it('retains turns when an older position snapshot is saved and the workspace reopens', async () => {
    const { repository, path } = await makeRepository()
    const now = new Date().toISOString()
    const video: VideoRecord = { id: 'v', videoId: 'abcdefghijk', platform: 'youtube', sourceUrl: 'https://youtube.com/watch?v=abcdefghijk', canonicalUrl: 'https://youtube.com/watch?v=abcdefghijk', lastPositionSeconds: 0, createdAt: now, openedAt: now }
    await repository.upsertVideo(video)
    await repository.saveVideoConversation(video.videoId, [{ id: 'q', role: 'user', content: 'A question', createdAt: now }])
    await repository.upsertVideo({ ...video, lastPositionSeconds: 42 })
    const reopened = new WorkspaceRepository({ getWorkspacePath: async () => path } as unknown as ConfigStore)
    expect((await reopened.getVideo(video.videoId)).conversation?.[0].content).toBe('A question')
    expect((await reopened.getVideo(video.videoId)).lastPositionSeconds).toBe(42)
  })
})
