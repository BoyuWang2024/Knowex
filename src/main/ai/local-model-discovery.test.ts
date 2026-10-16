/** Catalog regression: metadata-only RPC, pagination and cleanup must not start AI turns. */
import { PassThrough } from 'node:stream'
import { describe, expect, it, vi } from 'vitest'
import { LocalModelDiscovery } from './local-model-discovery'
import type { LocalProcessRuntime, OwnedProcess } from '../agent/core/agent-types'

function fixture(pages: unknown[]) {
  const stdin = new PassThrough(), stdout = new PassThrough(), stderr = new PassThrough()
  const calls: { method: string; params?: unknown }[] = []
  const terminate = vi.fn(async () => { stdout.end(); stderr.end() })
  stdin.on('data', chunk => {
    const message = JSON.parse(chunk.toString())
    calls.push(message)
    if (message.id) stdout.write(JSON.stringify({ id: message.id, result: message.method === 'initialize' ? {} : pages.shift() }) + '\n')
  })
  const proc = { stdin, stdout, stderr, terminate, wait: () => new Promise(() => {}) } as unknown as OwnedProcess
  const spawn = vi.fn(async () => proc)
  return { service: new LocalModelDiscovery({ spawn } as LocalProcessRuntime), calls, terminate, spawn }
}

describe('local model discovery', () => {
  it('returns CLI-reported models and supported effort levels, follows cursors and hides hidden entries', async () => {
    const f = fixture([{ data: [{ id: 'alias', model: 'gpt-test', displayName: 'Test', isDefault: true, inputModalities: ['text', 'image'], supportedReasoningEfforts: [{ reasoningEffort: 'low' }, { reasoningEffort: 'ultra' }] }], nextCursor: 'next' }, { data: [{ model: 'hidden', hidden: true }, { model: 'text-only', inputModalities: ['text'] }], nextCursor: null }])
    const result = await f.service.discover('C:\\Tools\\codex.exe')
    expect(result.models.map(model => model.id)).toEqual(['gpt-test', 'text-only'])
    expect(result.models[0]).toMatchObject({ reasoningEfforts: ['default', 'low', 'ultra'], declaredCapabilities: { image: true } })
    expect(result.models[1].declaredCapabilities?.image).toBe(false)
    expect(f.calls.map(call => call.method)).toEqual(['initialize', 'initialized', 'model/list', 'model/list'])
    expect(f.calls[3].params).toMatchObject({ cursor: 'next' })
    expect(f.terminate).toHaveBeenCalledOnce()
  })

  it('rejects invalid catalogs and always closes the owned process', async () => {
    const f = fixture([{ data: 'invalid' }])
    await expect(f.service.discover('C:\\Tools\\codex.exe')).rejects.toThrow(/model catalog/i)
    expect(f.terminate).toHaveBeenCalledOnce()
  })

  it('rejects repeated pagination cursors instead of looping indefinitely', async () => {
    const f = fixture([{ data: [], nextCursor: 'same' }, { data: [], nextCursor: 'same' }])
    await expect(f.service.discover('C:\\Tools\\codex.exe')).rejects.toThrow(/cursor/i)
    expect(f.terminate).toHaveBeenCalledOnce()
  })
})
