/** Real VideoService + AIService lifecycle with isolated disk storage and a
 * controlled connector. Preparation cancellation must precede any provider call;
 * provider cancellation waits for its start event, not a one-second disk budget. */
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { AIService } from '../ai/ai-service'
import { PromptBuilder } from '../ai/prompt-builder'
import { ProviderRegistry } from '../ai/provider-registry'
import { WorkspaceRepository } from '../storage/workspace-repository'
import { VideoService } from './video-service'

const roots: string[] = []
afterEach(async () => { vi.useRealTimers(); await Promise.all(roots.splice(0).map(path => rm(path, { recursive: true, force: true }))) })
async function setup() {
  const root = await mkdtemp(join(tmpdir(), 'knowex-video-lifecycle-')); roots.push(root)
  const repository = new WorkspaceRepository({ getWorkspacePath: async () => root } as never)
  const connection = { id: 'fixture', name: 'Fixture', provider: 'custom', transport: 'openai-chat-completions' as const, model: 'fixture', capabilities: { text: true, vision: true, streaming: false }, timeoutMs: 10_000 }
  const registry = new ProviderRegistry(), ask = vi.fn(async () => ({ text: 'Fixture answer.' }))
  registry.register({ transport: connection.transport, ask })
  const ai = new AIService({ getActiveConnection: async () => connection } as never, { getAIKey: async () => 'fixture-only' } as never, new PromptBuilder(repository, {} as never), registry)
  const service = new VideoService(repository, ai)
  const video = await service.open({ url: 'dQw4w9WgXcQ' })
  return { root, repository, service, video, ask }
}

it('cancels during video preparation and ignores the late evidence without sending or saving', async () => {
  const { root, repository, service, video, ask } = await setup()
  let release!: () => void
  const read = vi.spyOn(repository, 'getVideo').mockImplementationOnce(() => new Promise(resolve => { release = () => resolve(video) }))
  const pending = service.ask({ requestId: 'preparing-video', videoId: video.videoId, question: 'Synthetic question.', timestampSeconds: 0, history: [] }).catch(error => error)
  await vi.waitFor(() => expect(read).toHaveBeenCalled())
  const cancelled = service.cancel('preparing-video')
  release()
  const result = await pending
  expect(cancelled).toEqual({ cancelled: true })
  expect(result).toMatchObject({ code: 'REQUEST_CANCELLED' })
  expect(ask).not.toHaveBeenCalled()
  expect(await repository.listVideoKnowledge(video.videoId)).toEqual([])
  expect((await readdir(join(root, 'assets'), { recursive: true })).filter(name => name.endsWith('.png'))).toEqual([])
})

it('applies the selected connection deadline to stalled video preparation', async () => {
  const { repository, service, video, ask } = await setup()
  let release!: () => void
  const read = vi.spyOn(repository, 'getVideo').mockImplementationOnce(() => new Promise(resolve => { release = () => resolve(video) }))
  vi.useFakeTimers()
  const pending = service.ask({ requestId: 'timed-video', videoId: video.videoId, question: 'Synthetic question.', timestampSeconds: 0, history: [] })
  const outcome = expect(pending).rejects.toMatchObject({ code: 'TIMEOUT' })
  await vi.waitFor(() => expect(read).toHaveBeenCalled())
  await vi.advanceTimersByTimeAsync(10_001)
  await outcome
  release()
  await vi.advanceTimersByTimeAsync(0)
  expect(ask).not.toHaveBeenCalled()
  expect(service.cancel('timed-video')).toEqual({ cancelled: false })
})

it('removes captured evidence and ignores a provider that answers after cancellation', async () => {
  const { root, repository, service, video, ask } = await setup()
  let release!: () => void
  let markStarted!: () => void
  const started = new Promise<void>(resolve => { markStarted = resolve })
  ask.mockImplementationOnce(() => new Promise(resolve => { release = () => resolve({ text: 'Too late.' }); markStarted() }))
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
  const pending = service.ask({ requestId: 'waiting-video', videoId: video.videoId, question: 'Synthetic question.', timestampSeconds: 0, history: [], includeImage: true, imageDataUrl: png })
  const outcome = expect(pending).rejects.toMatchObject({ code: 'REQUEST_CANCELLED' })
  try {
    // Real PNG preparation can exceed vi.waitFor's default second under suite
    // load. A failed request still rejects this race instead of hiding failure.
    await Promise.race([started, pending.then(() => { throw new Error('Request completed before the controlled provider started.') })])
    expect(service.cancel('waiting-video')).toEqual({ cancelled: true })
    await outcome
  } finally {
    service.cancel('waiting-video')
    release?.()
    await pending.catch(() => undefined)
  }
  await new Promise(resolve => setImmediate(resolve))
  expect(await repository.listVideoKnowledge(video.videoId)).toEqual([])
  expect((await readdir(join(root, 'assets'), { recursive: true })).filter(name => name.endsWith('.png'))).toEqual([])
})
