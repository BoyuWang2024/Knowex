/** Real workspace indexes exercise video writes and scope changes. Only the
 * Markdown lock adapter is controlled, so these tests do not assert realpath
 * or OS locking behavior; full VideoService tests cover that integration. */
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { VideoRecord, WorkspaceIndex } from '../../shared/domain/models'
import { WorkspaceRepository } from '../storage/workspace-repository'
import type { AtomicMarkdownUpdateInput } from '../memory/atomic-markdown-editor'
import { VideoService } from './video-service'

const projections = vi.hoisted(() => [] as Array<{ root: string; text: string }>)
vi.mock('../memory/atomic-markdown-editor', () => ({ AtomicMarkdownEditor: class {
  async update(input: AtomicMarkdownUpdateInput) {
    projections.push({ root: input.root, text: await input.transform('') })
    return { committed: true }
  }
} }))
const roots: string[] = []
const videoId = 'dQw4w9WgXcQ'
afterEach(async () => { vi.restoreAllMocks(); projections.length = 0; await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))) })

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'knowex-video-workspace-')); roots.push(root)
  const a = join(root, 'a'), b = join(root, 'b')
  let selected = a, switchOnRead = false
  const repository = new WorkspaceRepository({ getWorkspacePath: async () => {
    const path = selected
    if (switchOnRead) { switchOnRead = false; selected = b }
    return path
  } } as never)
  const stamp = new Date().toISOString()
  const record: VideoRecord = { id: `video-${videoId}`, platform: 'youtube', videoId, title: 'Workspace A', sourceUrl: `https://youtu.be/${videoId}`, canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`, lastPositionSeconds: 5, createdAt: stamp, openedAt: stamp }
  await repository.upsertVideo(record)
  selected = b
  await repository.upsertVideo({ ...record, title: 'Workspace B', lastPositionSeconds: 90 })
  await repository.upsertTranscriptSegments(videoId, [{ videoId, startTimeSeconds: 0, endTimeSeconds: 5, text: 'Workspace B subtitle' }])
  selected = a
  return { a, b, repository, service: new VideoService(repository, {} as never), select: (path: string) => { selected = path }, switchAfterNextRead: () => { switchOnRead = true } }
}

describe('Video workspace ownership', () => {
  it.each(['open', 'openRecent', 'updatePosition', 'importTranscript'] as const)('rejects %s when selection changes before its write', async action => {
    const { service, repository, a, b, switchAfterNextRead } = await fixture()
    switchAfterNextRead()
    const run = () => action === 'open' ? service.open({ url: `https://youtu.be/${videoId}`, title: 'Wrong workspace' })
      : action === 'openRecent' ? service.openRecent(videoId)
      : action === 'updatePosition' ? service.updatePosition({ videoId, lastPositionSeconds: 37 })
      : service.importTranscript({ videoId, segments: [{ startTimeSeconds: 0, endTimeSeconds: 5, text: 'Wrong workspace subtitle' }] })
    await expect(run()).rejects.toThrow(/workspace changed/i)
    expect((await repository.readIndex(a)).videos[0]).toMatchObject({ title: 'Workspace A', lastPositionSeconds: 5 })
    const other = await repository.readIndex(b)
    expect(other.videos[0]).toMatchObject({ title: 'Workspace B', lastPositionSeconds: 90 })
    expect(other.transcriptSegments[0].text).toBe('Workspace B subtitle')
    expect(projections).toEqual([])
  })

  it('preserves a concurrent title, ROI and conversation when recording playback progress', async () => {
    const { service, repository } = await fixture()
    await service.updatePosition({ videoId, lastPositionSeconds: 5, roi: { x: .1, y: .2, width: .4, height: .3 } })
    await Promise.all([
      service.open({ url: `https://youtu.be/${videoId}`, title: 'New title' }),
      service.updatePosition({ videoId, lastPositionSeconds: 42 }),
      service.saveConversation({ videoId, conversation: [{ id: 'q1', role: 'user', content: 'Keep this question', createdAt: new Date().toISOString() }] })
    ])
    expect(await repository.getVideo(videoId)).toMatchObject({ title: 'New title', lastPositionSeconds: 42, roi: { x: .1, y: .2, width: .4, height: .3 }, conversation: [{ content: 'Keep this question' }] })
  })

  it('projects a committed open into its original workspace after selection changes', async () => {
    const { service, repository, a, b, select } = await fixture()
    const persistence = repository as unknown as { writeIndex(path: string, index: WorkspaceIndex): Promise<void> }
    const write = persistence.writeIndex.bind(repository)
    vi.spyOn(persistence, 'writeIndex').mockImplementationOnce(async (path, index) => { await write(path, index); select(b) })
    await service.open({ url: `https://youtu.be/${videoId}`, title: 'Committed original title' })
    expect(projections).toHaveLength(1)
    expect(projections[0]).toMatchObject({ root: a })
    expect(projections[0].text).toContain('Committed original title')
    expect((await repository.readIndex(b)).videos[0].title).toBe('Workspace B')
  })

  it('rejects a local picker result from a previous workspace before reading its path', async () => {
    const { service, a, b, select } = await fixture()
    select(b)
    await expect(service.openLocal(join(a, 'unused.mp4'), a)).rejects.toThrow(/workspace changed/i)
  })

  it('reads AI subtitle evidence from the request workspace even if selection changes between reads', async () => {
    const { repository, a, b, select } = await fixture()
    await repository.upsertTranscriptSegments(videoId, [{ videoId, startTimeSeconds: 0, endTimeSeconds: 5, text: 'Workspace A evidence' }])
    const read = repository.listTranscriptSegments.bind(repository)
    vi.spyOn(repository, 'listTranscriptSegments').mockImplementation(async (...args) => { select(b); return read(...args) })
    const prepareVideoAsk = vi.fn(async () => ({ connection: {}, request: {} }))
    const service = new VideoService(repository, { prepareVideoAsk } as never)
    await expect(service.prepareAgentAsk({ videoId, question: 'Synthetic question', timestampSeconds: 1, history: [] })).rejects.toThrow(/workspace changed/i)
    expect(repository.listTranscriptSegments).toHaveBeenCalledWith(videoId, a)
    expect(prepareVideoAsk).toHaveBeenCalledWith(expect.objectContaining({ transcriptText: expect.stringContaining('Workspace A evidence') }), expect.objectContaining({ title: 'Workspace A' }))
    expect(prepareVideoAsk).not.toHaveBeenCalledWith(expect.objectContaining({ transcriptText: expect.stringContaining('Workspace B subtitle') }), expect.anything())
  })

  it('does not import orphan transcript segments for a missing video', async () => {
    const { service, repository, a } = await fixture()
    await expect(service.importTranscript({ videoId: 'BaW_jenozKc', segments: [{ startTimeSeconds: 0, endTimeSeconds: 1, text: 'Orphan' }] })).rejects.toThrow(/video/i)
    expect((await repository.readIndex(a)).transcriptSegments).toEqual([])
  })
})
