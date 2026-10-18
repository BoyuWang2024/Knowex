/** Exercises VideoService persistence, canonical Markdown notes, and cleanup
 * around Video Ask evidence. Reopening retains saved notes; openedAt also tracks
 * position edits for recency and must not be treated as a playback identity. */
import { access, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AskVideoInput } from '../../shared/contracts/ipc'
import type { VideoRecord } from '../../shared/domain/models'
import type { AIService, PreparedAIAsk, PreparedVideoEvidence } from '../ai/ai-service'
import type { ConfigStore } from '../storage/config-store'
import { WorkspaceRepository } from '../storage/workspace-repository'
import { VideoService } from './video-service'

const workspaces: string[] = []
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='

function prepared(images = false): PreparedAIAsk {
  return {
    connection: {
      id: 'local-1',
      name: 'Claude',
      provider: 'claude-code',
      transport: 'claude-code-cli',
      executablePath: 'C:\\Tools\\claude.exe',
      model: 'sonnet',
      capabilities: { text: true, vision: false, streaming: false },
      timeoutMs: 90_000,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z'
    },
    request: {
      systemPrompt: 'system',
      evidenceText: 'video evidence',
      messages: [{ role: 'user', content: 'Q' }],
      images: images ? [{ mimeType: 'image/png', dataUrl: png }] : []
    }
  }
}

function makeService(options: { failAsk?: boolean } = {}): { path: string; setWorkspace(path: string): void; repository: WorkspaceRepository; service: VideoService; askVideo: ReturnType<typeof vi.fn>; prepareVideoAsk: ReturnType<typeof vi.fn> } {
  const path = join(tmpdir(), `knowex-video-service-${crypto.randomUUID()}`)
  workspaces.push(path)
  let currentPath = path
  const config = { getWorkspacePath: async () => currentPath } as unknown as ConfigStore
  const repository = new WorkspaceRepository(config)
  const askVideo = options.failAsk
    ? vi.fn(async (_input: AskVideoInput, _video: VideoRecord, _assetPath?: string) => { throw new Error('provider failed') })
    : vi.fn(async (_input: AskVideoInput, _video: VideoRecord, _assetPath?: string) => ({ answer: 'Tutor answer.', memoryTrace: { status: 'used', items: [] } }))
  const prepareVideoAsk = vi.fn(async (input: AskVideoInput) => prepared(Boolean(input.imageDataUrl)))
  const service = new VideoService(repository, {
    askVideo,
    askVideoWithPreparation: async (_input: AskVideoInput, prepare: (signal: AbortSignal) => Promise<PreparedVideoEvidence>) => {
      const evidence = await prepare(new AbortController().signal)
      return askVideo(evidence.input, evidence.video, evidence.imageAssetPath)
    },
    prepareVideoAsk,
    cancel: () => ({ cancelled: false })
  } as unknown as AIService)
  return { path, setWorkspace: next => { currentPath = next }, repository, service, askVideo, prepareVideoAsk }
}

afterEach(async () => {
  await Promise.all(workspaces.splice(0).map((path) => rm(path, { recursive: true, force: true })))
})

/** Follow the actual preparation/host terminal sequence for completed fixtures. */
async function registerCompleted(service: VideoService, requestId: string, input: AskVideoInput, answer: string): Promise<void> {
  service.registerPendingAgentAsk(requestId, 7, await service.prepareAgentAsk(input))
  service.recordAgentCompletion(requestId, answer)
}

describe('VideoService', () => {
  it('retains YouTube position, ROI and conversation across both reopen paths and updates recency on edits', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const { service } = makeService()
      const url = 'https://www.youtube.com/watch?v=GTXTQ_sOxak&list=PLXyB2ILBXW5GjIdxV5D-_XYFGua9IvOk4'
      vi.setSystemTime(new Date('2026-10-18T00:00:00.000Z'))
      const initial = await service.open({ url })
      const roi = { x: .1, y: .2, width: .3, height: .4 }
      const conversation = [{ id: 'saved-question', role: 'user' as const, content: 'Keep my question', createdAt: initial.openedAt }]
      vi.setSystemTime(new Date('2026-10-18T00:01:00.000Z'))
      await service.saveConversation({ videoId: initial.videoId, conversation })
      const saved = await service.updatePosition({ videoId: initial.videoId, lastPositionSeconds: 37, roi })
      expect(saved.openedAt).not.toBe(initial.openedAt)
      vi.setSystemTime(new Date('2026-10-18T00:02:00.000Z'))
      const recent = await service.openRecent(initial.videoId)
      expect(recent.openedAt).not.toBe(saved.openedAt)
      expect(recent).toMatchObject({ id: initial.id, lastPositionSeconds: 37, roi, conversation })
      vi.setSystemTime(new Date('2026-10-18T00:03:00.000Z'))
      const sameUrl = await service.open({ url })
      expect(sameUrl.openedAt).not.toBe(recent.openedAt)
      expect(sameUrl).toMatchObject({ id: initial.id, lastPositionSeconds: 37, roi, conversation })
      expect(await service.list()).toHaveLength(1)
    } finally { vi.useRealTimers() }
  })

  it('merges concurrent knowledge edits instead of replacing unrelated fields with stale values', async () => {
    const { service, repository, path } = makeService()
    const video = await service.open({ url: 'dQw4w9WgXcQ' })
    const { item } = await service.ask({ videoId: video.videoId, question: 'Synthetic question', timestampSeconds: 1, history: [] })
    await Promise.all([
      service.updateKnowledge({ id: item.id, important: true }),
      service.updateKnowledge({ id: item.id, status: 'resolved' }),
      service.updateKnowledge({ id: item.id, userUnderstanding: '  Preserve my independent explanation.  ' })
    ])
    expect(await repository.getVideoKnowledge(item.id)).toMatchObject({ important: true, status: 'resolved', userUnderstanding: 'Preserve my independent explanation.' })
    expect(await readFile(join(path, 'notes', 'videos', `${video.videoId}.md`), 'utf8')).toContain('Preserve my independent explanation.')
  })

  it('rejects a knowledge edit if the workspace changes before its atomic commit', async () => {
    const { service, repository, path, setWorkspace } = makeService()
    const video = await service.open({ url: 'dQw4w9WgXcQ' })
    const { item } = await service.ask({ videoId: video.videoId, question: 'Workspace A', timestampSeconds: 1, history: [] })
    const other = join(path, 'other-workspace'); setWorkspace(other)
    await service.open({ url: 'dQw4w9WgXcQ' })
    await repository.addVideoKnowledge({ ...item, userUnderstanding: 'Workspace B content' })
    setWorkspace(path)
    const update = repository.updateVideoKnowledge.bind(repository)
    vi.spyOn(repository, 'updateVideoKnowledge').mockImplementation(async (...args) => { setWorkspace(other); return update(...args) })
    await expect(service.updateKnowledge({ id: item.id, userUnderstanding: 'Should stay in A' })).rejects.toThrow('workspace')
    expect((await repository.getVideoKnowledge(item.id)).userUnderstanding).toBe('Workspace B content')
    setWorkspace(path)
    expect((await repository.getVideoKnowledge(item.id)).userUnderstanding).toBeUndefined()
  })

  it('finishes the Markdown projection in the original workspace if selection changes after commit', async () => {
    const { service, repository, path, setWorkspace } = makeService()
    const video = await service.open({ url: 'dQw4w9WgXcQ' })
    const { item } = await service.ask({ videoId: video.videoId, question: 'Workspace A', timestampSeconds: 1, history: [] })
    const other = join(path, 'other-workspace'); setWorkspace(other)
    await service.open({ url: 'dQw4w9WgXcQ' })
    setWorkspace(path)
    const update = repository.updateVideoKnowledge.bind(repository)
    vi.spyOn(repository, 'updateVideoKnowledge').mockImplementation(async (...args) => { const result = await update(...args); setWorkspace(other); return result })
    await service.updateKnowledge({ id: item.id, userUnderstanding: 'Original workspace explanation' })
    expect(await readFile(join(path, 'notes', 'videos', `${video.videoId}.md`), 'utf8')).toContain('Original workspace explanation')
    expect(await readFile(join(other, 'notes', 'videos', `${video.videoId}.md`), 'utf8')).not.toContain('Original workspace explanation')
  })

  it('rejects finalization before the host has received a successful terminal answer', async () => {
    const { service, repository } = makeService()
    await service.open({ url: 'dQw4w9WgXcQ' })
    const requestId = crypto.randomUUID(), input = { videoId: 'dQw4w9WgXcQ', question: 'Q', timestampSeconds: 1, history: [] }
    service.registerPendingAgentAsk(requestId, 7, await service.prepareAgentAsk(input))
    await expect(service.completeAgentAsk({ requestId, answer: 'Premature renderer answer.' }, 7)).rejects.toThrow('completed')
    expect(await repository.listVideoKnowledge(input.videoId)).toEqual([])
    service.recordAgentCompletion(requestId, 'Actual completed answer.')
    await expect(service.completeAgentAsk({ requestId, answer: 'Renderer override.' }, 7)).resolves.toMatchObject({ answer: 'Actual completed answer.' })
    expect(await repository.listVideoKnowledge(input.videoId)).toHaveLength(1)
  })

  it('saves the transcript and Memory trace used during preparation even if subtitles change before completion', async () => {
    const { service, prepareVideoAsk } = makeService()
    await service.open({ url: 'dQw4w9WgXcQ' })
    const input = { videoId: 'dQw4w9WgXcQ', question: 'Q', timestampSeconds: 10, history: [] }
    await service.importTranscript({ videoId: input.videoId, segments: [{ startTimeSeconds: 0, endTimeSeconds: 20, text: 'Original frozen subtitle.' }] })
    prepareVideoAsk.mockResolvedValueOnce({ ...prepared(), memoryTrace: { status: 'used', items: [] } })
    const requestId = crypto.randomUUID()
    const snapshot = await service.prepareAgentAsk(input)
    service.registerPendingAgentAsk(requestId, 7, snapshot)
    // Later callers cannot mutate the host-owned pending evidence either.
    snapshot.transcriptText = 'Mutated preparation result.'
    service.recordAgentCompletion(requestId, 'Host terminal answer.')
    await service.importTranscript({ videoId: input.videoId, segments: [{ startTimeSeconds: 0, endTimeSeconds: 20, text: 'Later replacement subtitle.' }] })
    const result = await service.completeAgentAsk({ requestId, answer: 'Different renderer answer.' }, 7)
    expect(result.answer).toBe('Host terminal answer.')
    expect(result.item.transcript).toContain('Original frozen subtitle.')
    expect(result.item.transcript).not.toContain('Later replacement')
    expect(result.memoryTrace).toEqual({ status: 'used', items: [] })
  })

  it('binds streaming completion to its original workspace even when both contain the video', async () => {
    const { path, setWorkspace, service, repository } = makeService()
    await service.open({ url: 'dQw4w9WgXcQ' })
    const requestId = crypto.randomUUID()
    await registerCompleted(service, requestId, { videoId: 'dQw4w9WgXcQ', question: 'Q', timestampSeconds: 1, history: [] }, 'late stream')
    setWorkspace(join(path, 'another-workspace')); await service.open({ url: 'dQw4w9WgXcQ' })
    await expect(service.completeAgentAsk({ requestId, answer: 'late stream' }, 7)).rejects.toThrow('workspace')
    expect(await repository.listVideoKnowledge('dQw4w9WgXcQ')).toEqual([])
  })
  it('never commits a pending answer into a newly selected workspace', async () => {
    const { path, setWorkspace, service, repository, askVideo } = makeService()
    await service.open({ url: 'dQw4w9WgXcQ' })
    askVideo.mockImplementationOnce(async () => { setWorkspace(join(path, 'another-workspace')); return { answer: 'late answer' } })
    await expect(service.ask({ videoId: 'dQw4w9WgXcQ', question: 'Q', timestampSeconds: 1, includeImage: true, imageDataUrl: png, history: [] })).rejects.toThrow('workspace')
    expect(await repository.listVideoKnowledge('dQw4w9WgXcQ')).toEqual([])
    expect((await readdir(join(path, 'assets', 'video-captures'), { recursive: true })).filter(name => String(name).endsWith('.png'))).toEqual([])
  })
  it('projects all answers when multiple requests finish together', async () => {
    const { path, service } = makeService()
    await service.open({ url: 'dQw4w9WgXcQ' })
    await Promise.all([1,2,3].map(n => service.ask({ videoId: 'dQw4w9WgXcQ', question: `Question ${n}`, timestampSeconds: n, history: [] })))
    const note = await readFile(join(path, 'notes', 'videos', 'dQw4w9WgXcQ.md'), 'utf8')
    for (const n of [1,2,3]) expect(note).toContain(`Question ${n}`)
  })
  it('preserves user-authored text outside the managed video note section', async () => {
    const { path, service } = makeService()
    await service.open({ url: 'dQw4w9WgXcQ' })
    const notePath = join(path, 'notes', 'videos', 'dQw4w9WgXcQ.md')
    await writeFile(notePath, (await readFile(notePath, 'utf8')) + '\n## 我的长期笔记\n\n不允许覆盖的内容。\n', 'utf8')
    await service.ask({ videoId: 'dQw4w9WgXcQ', question: 'Q', timestampSeconds: 1, history: [] })
    const note = await readFile(notePath, 'utf8')
    expect(note).toContain('不允许覆盖的内容。'); expect(note).toContain('Tutor answer.')
  })
  it('retains committed evidence when Markdown sync fails and repairs on reopen', async () => {
    const { path, service, repository } = makeService()
    await service.open({ url: 'dQw4w9WgXcQ' })
    const notePath = join(path, 'notes', 'videos', 'dQw4w9WgXcQ.md')
    await rm(notePath); await mkdir(notePath)
    const result = await service.ask({ videoId: 'dQw4w9WgXcQ', question: 'Q', timestampSeconds: 1, includeImage: true, imageDataUrl: png, history: [] })
    expect(result.noteSyncWarning).toBeTruthy()
    const [saved] = await repository.listVideoKnowledge('dQw4w9WgXcQ')
    await expect(access(join(path, saved.imageAssetPath!))).resolves.toBeUndefined()
    await rm(notePath, { recursive: true }); await service.openRecent('dQw4w9WgXcQ')
    expect(await readFile(notePath, 'utf8')).toContain('Tutor answer.')
  })
  it('keeps Bilibili parts separate and restores an explicit zero timestamp', async () => {
    const { service } = makeService()
    const first = await service.open({ url: 'https://bilibili.com/video/BV1wP4m1x7DQ?p=2&t=5' })
    await service.updatePosition({ videoId: first.videoId, lastPositionSeconds: 30 })
    expect((await service.open({ url: 'https://bilibili.com/video/BV1wP4m1x7DQ?p=2' })).lastPositionSeconds).toBe(30)
    expect((await service.open({ url: 'https://bilibili.com/video/BV1wP4m1x7DQ?p=2&t=0' })).lastPositionSeconds).toBe(0)
    await service.open({ url: 'https://bilibili.com/video/BV1wP4m1x7DQ?p=1' })
    expect(await service.list()).toHaveLength(2)
  })
  it('persists selected local files without losing conversations on reopen', async () => {
    const { path, service, repository } = makeService()
    await repository.ensureWorkspace()
    const local = join(path, '演示 video.webm'); await writeFile(local, 'fixture')
    const first = await service.openLocal(local)
    await service.saveConversation({ videoId: first.videoId, conversation: [{ id: 'turn-1', role: 'user', content: '保留笔记', createdAt: new Date().toISOString() }] })
    await service.updatePosition({ videoId: first.videoId, lastPositionSeconds: 12 })
    expect(await service.openRecent(first.videoId)).toMatchObject({ lastPositionSeconds: 12, conversation: [{ content: '保留笔记' }] })
    expect((await service.openLocal(local)).videoId).toBe(first.videoId)
    expect(await service.list()).toHaveLength(1)
    expect(await service.localVideoPath(first.videoId)).toBe(local)
    await rm(local)
    await expect(service.openRecent(first.videoId)).rejects.toThrow('Local video is missing')
    expect((await service.list())[0].conversation).toHaveLength(1)
  })
  it('opens the same YouTube video by stable identity without duplicating records', async () => {
    const { repository, service } = makeService()

    const first = await service.open({ url: 'https://youtu.be/dQw4w9WgXcQ?t=5' })
    const second = await service.open({ url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=9' })

    expect(second.id).toBe(first.id)
    expect(second.lastPositionSeconds).toBe(9)
    expect((await repository.listVideos()).map((item) => item.videoId)).toEqual(['dQw4w9WgXcQ'])
  })

  it('can explicitly clear a persisted ROI while keeping the timestamp', async () => {
    const { service } = makeService()

    await service.open({ url: 'dQw4w9WgXcQ' })
    await service.updatePosition({
      videoId: 'dQw4w9WgXcQ',
      lastPositionSeconds: 10,
      roi: { x: 0.1, y: 0.2, width: 0.3, height: 0.4 }
    })
    const cleared = await service.updatePosition({
      videoId: 'dQw4w9WgXcQ',
      lastPositionSeconds: 11,
      clearRoi: true
    })

    expect(cleared.lastPositionSeconds).toBe(11)
    expect(cleared.roi).toBeUndefined()
  })

  it('uses the injected AI service and persists video knowledge with local evidence assets', async () => {
    const { path, repository, service, askVideo } = makeService()
    await service.open({ url: 'dQw4w9WgXcQ', title: 'Fixture video' })
    await service.importTranscript({
      videoId: 'dQw4w9WgXcQ',
      segments: [{ startTimeSeconds: 90, endTimeSeconds: 100, text: 'Transcript near the question.', source: 'fixture' }]
    })

    const response = await service.ask({
      requestId: 'req-1',
      videoId: 'dQw4w9WgXcQ',
      question: 'Explain this frame.',
      timestampSeconds: 95,
      includeImage: true,
      imageDataUrl: png,
      roi: { x: 0.2, y: 0.2, width: 0.4, height: 0.4 },
      history: []
    })

    expect(response.answer).toBe('Tutor answer.')
    expect(response.memoryTrace?.status).toBe('used')
    expect(askVideo).toHaveBeenCalledTimes(1)
    const [input, video, assetPath] = askVideo.mock.calls[0] as [AskVideoInput, VideoRecord, string]
    expect(video.videoId).toBe('dQw4w9WgXcQ')
    expect(input.transcriptText).toContain('Transcript near the question.')
    expect(assetPath).toMatch(/^assets\/video-captures\/dQw4w9WgXcQ\/\d{4}-\d{2}-\d{2}\/VC-\d{8}-[a-f0-9]{8}\.png$/)
    await expect(access(join(path, ...assetPath.split('/')))).resolves.toBeUndefined()

    const items = await repository.listVideoKnowledge('dQw4w9WgXcQ')
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      question: 'Explain this frame.',
      answer: 'Tutor answer.',
      imageAssetPath: assetPath,
      timestampSeconds: 95
    })
    const note = await readFile(join(path, 'notes', 'videos', 'dQw4w9WgXcQ.md'), 'utf8')
    expect(note).toContain('Tutor answer.')
    expect(note).toContain('![Video evidence](../../assets/video-captures/dQw4w9WgXcQ/')
  })

  it('does not leave a capture asset when the provider request fails', async () => {
    const { path, service } = makeService({ failAsk: true })
    await service.open({ url: 'dQw4w9WgXcQ' })

    await expect(service.ask({
      videoId: 'dQw4w9WgXcQ',
      question: 'Q',
      timestampSeconds: 1,
      includeImage: true,
      imageDataUrl: png,
      history: []
    })).rejects.toThrow('provider failed')

    const leftovers = await readdir(join(path, 'assets', 'video-captures', 'dQw4w9WgXcQ'), { recursive: true })
    expect(leftovers.filter((entry) => String(entry).endsWith('.png'))).toEqual([])
  })

  it('prepares local streaming asks with Video context without creating knowledge records', async () => {
    const { repository, service, prepareVideoAsk } = makeService()
    await service.open({ url: 'dQw4w9WgXcQ', title: 'Fixture video' })
    await service.importTranscript({
      videoId: 'dQw4w9WgXcQ',
      segments: [{ startTimeSeconds: 12, endTimeSeconds: 18, text: 'Transcript near the streaming question.' }]
    })

    await expect(service.prepareAgentAsk({
      videoId: 'dQw4w9WgXcQ',
      question: 'Explain the transcript.',
      timestampSeconds: 15,
      includeImage: false,
      history: [{ role: 'user', content: 'Earlier video question.' }]
    })).resolves.toMatchObject({ connection: { transport: 'claude-code-cli' } })

    expect(prepareVideoAsk).toHaveBeenCalledTimes(1)
    const [input, video, assetPath] = prepareVideoAsk.mock.calls[0] as [AskVideoInput, VideoRecord, string | undefined]
    expect(video.videoId).toBe('dQw4w9WgXcQ')
    expect(input.transcriptText).toContain('Transcript near the streaming question.')
    expect(input.history).toEqual([{ role: 'user', content: 'Earlier video question.' }])
    expect(assetPath).toBeUndefined()
    expect(await repository.listVideoKnowledge('dQw4w9WgXcQ')).toEqual([])
  })

  it('persists exactly one Video knowledge record when streaming completion is finalized', async () => {
    const { path, repository, service, askVideo, prepareVideoAsk } = makeService()
    await service.open({ url: 'dQw4w9WgXcQ', title: 'Fixture video' })
    const requestId = crypto.randomUUID()

    await registerCompleted(service, requestId, {
      videoId: 'dQw4w9WgXcQ',
      question: 'What happened?',
      timestampSeconds: 22,
      transcriptText: '00:22 A visible concept appears.',
      includeImage: false,
      history: []
    }, 'Streaming final answer.')
    const response = await service.completeAgentAsk({
      requestId,
      answer: 'Streaming final answer.'
    }, 7)

    expect(response.answer).toBe('Streaming final answer.')
    expect(askVideo).not.toHaveBeenCalled()
    expect(prepareVideoAsk).toHaveBeenCalledOnce()
    expect(await repository.listVideoKnowledge('dQw4w9WgXcQ')).toHaveLength(1)
    const note = await readFile(join(path, 'notes', 'videos', 'dQw4w9WgXcQ.md'), 'utf8')
    expect(note.match(/Streaming final answer\./g)).toHaveLength(1)
  })

  it('rejects duplicate, unknown, and discarded streaming completions before persistence', async () => {
    const { repository, service } = makeService()
    await service.open({ url: 'dQw4w9WgXcQ', title: 'Fixture video' })
    const requestId = crypto.randomUUID()

    await registerCompleted(service, requestId, {
      videoId: 'dQw4w9WgXcQ',
      question: 'What happened?',
      timestampSeconds: 22,
      transcriptText: '00:22 A visible concept appears.',
      includeImage: false,
      history: []
    }, 'Streaming final answer.')
    await expect(service.completeAgentAsk({ requestId, answer: 'Streaming final answer.' }, 7)).resolves.toMatchObject({ answer: 'Streaming final answer.' })
    await expect(service.completeAgentAsk({ requestId, answer: 'Duplicate final answer.' }, 7)).rejects.toThrow('unknown, expired, cancelled, failed, or already finalized')

    const cancelledId = crypto.randomUUID()
    service.registerPendingAgentAsk(cancelledId, 7, await service.prepareAgentAsk({
      videoId: 'dQw4w9WgXcQ',
      question: 'Cancelled?',
      timestampSeconds: 23,
      includeImage: false,
      history: []
    }))
    service.discardAgentAsk(cancelledId)
    await expect(service.completeAgentAsk({ requestId: cancelledId, answer: 'Should not persist.' }, 7)).rejects.toThrow('unknown, expired, cancelled, failed, or already finalized')
    await expect(service.completeAgentAsk({ requestId: crypto.randomUUID(), answer: 'Foreign completion.' }, 7)).rejects.toThrow('unknown, expired, cancelled, failed, or already finalized')

    const items = await repository.listVideoKnowledge('dQw4w9WgXcQ')
    expect(items).toHaveLength(1)
    expect(items[0].answer).toBe('Streaming final answer.')
  })

  it('uses the Main-owned pending Video snapshot instead of renderer-supplied completion context', async () => {
    const { repository, service } = makeService()
    await service.open({ url: 'dQw4w9WgXcQ', title: 'Fixture video' })
    await service.open({ url: 'BaW_jenozKc', title: 'Other video' })
    const requestId = crypto.randomUUID()

    await registerCompleted(service, requestId, {
      videoId: 'dQw4w9WgXcQ',
      question: 'Original question?',
      timestampSeconds: 44,
      transcriptText: '00:44 Original transcript.',
      includeImage: false,
      history: []
    }, 'Bound to original video.')
    await service.completeAgentAsk({ requestId, answer: 'Bound to original video.' }, 7)

    expect(await repository.listVideoKnowledge('BaW_jenozKc')).toEqual([])
    const items = await repository.listVideoKnowledge('dQw4w9WgXcQ')
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      question: 'Original question?',
      answer: 'Bound to original video.',
      timestampSeconds: 44,
      transcript: '00:44 Original transcript.'
    })
  })

  it('rejects completion from a different renderer without consuming the pending request', async () => {
    const { repository, service } = makeService()
    await service.open({ url: 'dQw4w9WgXcQ', title: 'Fixture video' })
    const requestId = crypto.randomUUID()

    await registerCompleted(service, requestId, {
      videoId: 'dQw4w9WgXcQ',
      question: 'Original owner?',
      timestampSeconds: 45,
      includeImage: false,
      history: []
    }, 'Right owner.')

    await expect(service.completeAgentAsk({ requestId, answer: 'Wrong owner.' }, 8)).rejects.toThrow('does not belong to this renderer')
    await expect(service.completeAgentAsk({ requestId, answer: 'Right owner.' }, 7)).resolves.toMatchObject({ answer: 'Right owner.' })

    const items = await repository.listVideoKnowledge('dQw4w9WgXcQ')
    expect(items).toHaveLength(1)
    expect(items[0].answer).toBe('Right owner.')
  })

  it('does not save capture assets during local streaming preparation that will be rejected by the agent manager', async () => {
    const { path, service, prepareVideoAsk } = makeService()
    await service.open({ url: 'dQw4w9WgXcQ' })

    await service.prepareAgentAsk({
      videoId: 'dQw4w9WgXcQ',
      question: 'Explain the frame.',
      timestampSeconds: 1,
      includeImage: true,
      imageDataUrl: png,
      history: []
    })

    expect(prepareVideoAsk).toHaveBeenCalledTimes(1)
    const entries = await readdir(join(path, 'assets', 'video-captures'), { recursive: true }).catch(() => [])
    expect(entries.filter((entry) => String(entry).endsWith('.png'))).toEqual([])
  })
})
