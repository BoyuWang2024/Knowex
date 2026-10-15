/** Ensures Memory IPC validates commands before renderer input reaches privileged services. */
import { describe, expect, it, vi } from 'vitest'
import { IPC_CHANNELS } from '../../shared/contracts/channels'
import { DEFAULT_MEMORY_SETTINGS } from '../../shared/domain/memory'
import { shell } from 'electron'

vi.mock('electron', () => ({ shell: { showItemInFolder: vi.fn() } }))

const captured = vi.hoisted(() => new Map<string, (...args: unknown[]) => unknown>())

vi.mock('./trusted-ipc-sender', () => ({
  registerTrustedHandler: vi.fn((channel: string, handler: (...args: unknown[]) => unknown) => {
    captured.set(channel, handler)
  })
}))

const { registerMemoryHandlers } = await import('./register-memory-handlers')

describe('registerMemoryHandlers', () => {
  it('reveals canonical profile files in main without returning paths, and returns research anchors for navigation', async () => {
    const factId = 'mem_123e4567-e89b-12d3-a456-426614174000'
    const profile = { factId, sourceId: 'profile', layer: 'profile', filePath: 'C:\\fixture\\memory\\profile.md' }
    const research = { factId, sourceId: 'workspace', layer: 'research', documentId: 'doc-1', regionId: 'region-1', pageOrSlide: 3, filePath: 'D:\\fixture\\notes\\doc-1.md' }
    const memory = { revealSource: vi.fn().mockResolvedValueOnce(profile).mockResolvedValueOnce(research) }
    registerMemoryHandlers({ memory } as never)
    const reveal = captured.get(IPC_CHANNELS.memoryRevealSource)!
    await expect(reveal({}, { factId })).resolves.toEqual({ factId, sourceId: 'profile', layer: 'profile' })
    expect(shell.showItemInFolder).toHaveBeenCalledWith(profile.filePath)
    await expect(reveal({}, { factId })).resolves.toEqual({ factId, sourceId: 'workspace', layer: 'research', documentId: 'doc-1', regionId: 'region-1', pageOrSlide: 3 })
    expect(shell.showItemInFolder).toHaveBeenCalledTimes(1)
  })
  it('resumes or pauses only after a durable save without depending on its renderer staying open', async () => {
    const memorySettings = { getSettings: vi.fn(), saveSettings: vi.fn(async value => value) }
    const memoryJobRunner = { pause: vi.fn(), resume: vi.fn(async () => {}) }
    registerMemoryHandlers({ memorySettings, memoryJobRunner } as never)
    const event = { sender: { send: vi.fn(() => { throw new Error('renderer closed') }) } }
    const save = captured.get(IPC_CHANNELS.memorySaveSettings)!
    await save(event, DEFAULT_MEMORY_SETTINGS)
    expect(event.sender.send).not.toHaveBeenCalled()
    expect(memoryJobRunner.pause).toHaveBeenCalledOnce()
    await save(event, { ...DEFAULT_MEMORY_SETTINGS, enabled: true, extractionConnectionId: 'selected', backgroundExtraction: { ...DEFAULT_MEMORY_SETTINGS.backgroundExtraction, enabled: true, paused: false } })
    expect(memoryJobRunner.resume).toHaveBeenCalledOnce()
    memorySettings.saveSettings.mockRejectedValueOnce(new Error('save failed'))
    await expect(save(event, DEFAULT_MEMORY_SETTINGS)).rejects.toThrow('save failed')
    expect(memoryJobRunner.pause).toHaveBeenCalledOnce()
    expect(memoryJobRunner.resume).toHaveBeenCalledOnce()
  })

  it('registers trusted Memory handlers and validates malformed input before service calls', async () => {
    const services = {
      memorySettings: {
        getSettings: vi.fn(),
        saveSettings: vi.fn()
      },
      memory: {
        getStatus: vi.fn(),
        remember: vi.fn(),
        getFact: vi.fn(),
        listFacts: vi.fn(),
        recall: vi.fn(),
        entity: vi.fn(),
        correct: vi.fn(),
        updateNotability: vi.fn(),
        forget: vi.fn(),
        purge: vi.fn(),
        checkConsistency: vi.fn(),
        rebuildIndex: vi.fn(),
        deleteDerivedIndex: vi.fn(),
        revealSource: vi.fn()
      },
      memoryActivity: {
        list: vi.fn(),
        summary: vi.fn(),
        retry: vi.fn(),
        clearDerivedActivity: vi.fn()
      },
      memorySynthesis: {
        synthesize: vi.fn()
      },
      memoryBackfill: {
        preview: vi.fn(),
        start: vi.fn(),
        pause: vi.fn(),
        cancel: vi.fn()
      },
      memoryDiagnostics: {
        report: vi.fn()
      }
    }
    registerMemoryHandlers(services as never)
    expect(captured.has(IPC_CHANNELS.memoryRemember)).toBe(true)
    expect(captured.has(IPC_CHANNELS.memoryRecall)).toBe(true)
    expect(captured.has(IPC_CHANNELS.memoryRebuildIndex)).toBe(true)
    expect(captured.has(IPC_CHANNELS.memoryActivityRetry)).toBe(true)
    expect(captured.has(IPC_CHANNELS.memorySynthesize)).toBe(true)
    expect(captured.has(IPC_CHANNELS.memoryBackfillPreview)).toBe(true)
    expect(captured.has(IPC_CHANNELS.memoryDiagnostics)).toBe(true)
    expect(() => captured.get(IPC_CHANNELS.memoryRemember)?.({} as never, { claim: 'missing fields' })).toThrow()
    expect(() => captured.get(IPC_CHANNELS.memoryRecall)?.({} as never, { query: '' })).toThrow()
    expect(() => captured.get(IPC_CHANNELS.memoryActivityRetry)?.({} as never, { jobId: '' })).toThrow()
    expect(() => captured.get(IPC_CHANNELS.memorySynthesize)?.({} as never, { question: 'ok', destinationDocumentId: 'doc-1', path: 'C:/secret' })).toThrow()
    expect(() => captured.get(IPC_CHANNELS.memoryBackfillStart)?.({} as never, { sourceKinds: ['annotation'] })).toThrow()
    expect(services.memory.remember).not.toHaveBeenCalled()
    expect(services.memory.recall).not.toHaveBeenCalled()
    expect(services.memoryActivity.retry).not.toHaveBeenCalled()
    expect(services.memorySynthesis.synthesize).not.toHaveBeenCalled()
    expect(services.memoryBackfill.start).not.toHaveBeenCalled()
  })
})
