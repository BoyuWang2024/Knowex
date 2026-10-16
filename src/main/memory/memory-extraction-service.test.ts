/** Exercises bounded extraction and its explicit model snapshot independently
 * from ordinary chat, with synthetic source text and provider responses. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { StoredAIConnection } from '../storage/config-store'
import type { AIRequest } from '../ai/ai-types'
import { MemoryExtractionService } from './memory-extraction-service'

const connection = {
  id: 'conn-1',
  provider: 'custom',
  transport: 'openai-chat-completions',
  model: 'fake',
  capabilities: { text: true, vision: false, streaming: false },
  timeoutMs: 10_000,
  createdAt: '2026-08-11T00:00:00.000Z',
  updatedAt: '2026-08-11T00:00:00.000Z'
} as StoredAIConnection

afterEach(() => vi.useRealTimers())

describe('MemoryExtractionService', () => {
  it('uses the extraction model and effort without mutating connection defaults', async () => {
    const ask = vi.fn(async () => ({ text: '{"candidates":[]}' }))
    const service = new MemoryExtractionService({ getConnection: async () => connection }, { ask })
    await service.extract({ sourceText: 'Synthetic material.', connectionId: 'conn-1', inference: { model: 'memory-model', reasoningEffort: 'high' } })
    expect(ask).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ connection: expect.objectContaining({ model: 'memory-model', reasoningEffort: 'high' }) }))
    expect(connection.model).toBe('fake')
  })
  it('bounds an unresponsive provider even when a caller supplies a signal', async () => {
    vi.useFakeTimers()
    let signal: AbortSignal | undefined
    const service = new MemoryExtractionService({ getConnection: async () => connection }, { ask: vi.fn((_request, context) => {
      signal = context.signal
      return new Promise<never>(() => {})
    }) })
    const pending = service.extract({ sourceText: 'Persisted source only.', signal: new AbortController().signal })
    const assertion = expect(pending).rejects.toMatchObject({ code: 'TIMEOUT' })
    await vi.advanceTimersByTimeAsync(10_000)
    expect(signal?.aborted).toBe(true)
    await assertion
    expect(vi.getTimerCount()).toBe(0)
  })

  it('cancels connection preparation and never calls the provider after a late lookup', async () => {
    let finish!: (value: StoredAIConnection) => void
    const ask = vi.fn()
    const service = new MemoryExtractionService({ getConnection: () => new Promise(resolve => { finish = resolve }) }, { ask })
    const controller = new AbortController()
    const pending = service.extract({ sourceText: 'Persisted source only.', signal: controller.signal })
    const assertion = expect(pending).rejects.toThrow('cancelled')
    controller.abort(new Error('cancelled'))
    finish(connection)
    await assertion
    expect(ask).not.toHaveBeenCalled()
  })

  it('uses explicit connection lookup and a deterministic provider without ordinary AIService.ask, memory, or images', async () => {
    let request: AIRequest | undefined
    const provider = {
      ask: vi.fn(async (next: AIRequest) => {
        request = next
        return { text: JSON.stringify({ candidates: [{ claim: 'User prefers concise summaries.', kind: 'preference', evidenceQuote: 'prefers concise summaries', confidence: 0.9 }] }) }
      })
    }
    const service = new MemoryExtractionService({ getConnection: vi.fn(async () => connection) }, provider)

    const result = await service.extract({ connectionId: 'conn-1', sourceText: 'Persisted note: user prefers concise summaries.' })

    expect(result.candidates).toHaveLength(1)
    expect(request).toMatchObject({ images: [] })
    expect(request).not.toHaveProperty('memoryText')
    expect(request?.evidenceText.length).toBeLessThanOrEqual(8192)
  })

  it('rejects ungrounded provider candidates', async () => {
    const service = new MemoryExtractionService({ getConnection: vi.fn(async () => connection) }, {
      ask: vi.fn(async () => ({ text: JSON.stringify({ candidates: [{ claim: 'Forged.', kind: 'fact', evidenceQuote: 'not present', confidence: 1 }] }) }))
    })

    await expect(service.extract({ sourceText: 'Persisted source only.' })).rejects.toThrow('grounded')
  })
})
