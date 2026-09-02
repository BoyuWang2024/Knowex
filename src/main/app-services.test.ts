import { tmpdir } from 'node:os'
import { describe, expect, it, vi } from 'vitest'
import type { ConfigStore } from './storage/config-store'

vi.mock('electron', () => ({
  app: {
    getPath: vi.fn(() => tmpdir()),
    getVersion: vi.fn(() => '0.7.0-test')
  }
}))

const { createAppServices } = await import('./app-services')

describe('createAppServices cross-feature composition', () => {
  it('adds Memory and Video services without replacing AI, Exa, or Zotero composition', () => {
    const services = createAppServices({} as ConfigStore)

    expect(services.memoryJobRunner).toMatchObject({
      start: expect.any(Function),
      wake: expect.any(Function),
      pause: expect.any(Function),
      resume: expect.any(Function),
      dispose: expect.any(Function)
    })
    expect(services.memoryBackfill).toBeDefined()
    expect(services.memorySynthesis).toBeDefined()
    expect(services.memoryDiagnostics).toBeDefined()
    expect(services.memory).toBeDefined()
    expect(services.video).toBeDefined()
    expect(services.ai).toBeDefined()
    expect(services.exa).toBeDefined()
    expect(services.zotero).toBeDefined()
    expect(services.zoteroWeb).toBeDefined()
  })
})
