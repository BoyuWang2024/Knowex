/** Exercises VideoService persistence, canonical Markdown notes, and cleanup around Video Ask evidence. */
import { access, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AskVideoInput } from '../../shared/contracts/ipc'
import type { VideoRecord } from '../../shared/domain/models'
import type { AIService } from '../ai/ai-service'
import type { ConfigStore } from '../storage/config-store'
import { WorkspaceRepository } from '../storage/workspace-repository'
import { VideoService } from './video-service'

const workspaces: string[] = []
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='

function makeService(options: { failAsk?: boolean } = {}): { path: string; repository: WorkspaceRepository; service: VideoService; askVideo: ReturnType<typeof vi.fn> } {
  const path = join(tmpdir(), `knowex-video-service-${crypto.randomUUID()}`)
  workspaces.push(path)
  const config = { getWorkspacePath: async () => path } as unknown as ConfigStore
  const repository = new WorkspaceRepository(config)
  const askVideo = options.failAsk
    ? vi.fn(async () => { throw new Error('provider failed') })
    : vi.fn(async () => ({ answer: 'Tutor answer.', memoryTrace: { status: 'used', items: [] } }))
  const service = new VideoService(repository, {
    askVideo,
    cancel: () => ({ cancelled: false })
  } as unknown as AIService)
  return { path, repository, service, askVideo }
}

afterEach(async () => {
  await Promise.all(workspaces.splice(0).map((path) => rm(path, { recursive: true, force: true })))
})

describe('VideoService', () => {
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
})
