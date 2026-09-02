import { describe, expect, it, vi } from 'vitest'
import { MemoryBackfillService } from './memory-backfill-service'
import type { MemorySettingsService } from './memory-settings-service'
import type { MemoryJobStore } from './memory-job-store'
import type { MemoryJobRunner } from './memory-job-runner'
import type { WorkspaceRepository } from '../storage/workspace-repository'
import type { RegionRecord } from '../../shared/domain/models'
import { DEFAULT_MEMORY_SETTINGS, type MemorySettings } from '../../shared/domain/memory'

const region: RegionRecord = {
  asset: { id: 'asset-1', anchor: { documentId: 'doc-1', pageOrSlide: 1, rect: { x: 0, y: 0, width: 1, height: 1 }, zoomAtCapture: 1 }, createdAt: '2026-08-16T00:00:00.000Z', selectedText: 'A durable extracted fact with evidence.' },
  note: { id: 'region-1', assetId: 'asset-1', title: 'Evidence', annotation: 'User prefers local memory.', tags: [], conversation: [], createdAt: '2026-08-16T00:00:00.000Z', updatedAt: '2026-08-16T00:00:00.000Z' }
}

describe('MemoryBackfillService', () => {
  it('previews without creating jobs and requires consent', async () => {
    const enqueue = vi.fn()
    const service = makeService({ settings: DEFAULT_MEMORY_SETTINGS, enqueue })
    const preview = await service.preview()
    expect(preview.counts).toEqual({ consent_required: 1 })
    expect(enqueue).not.toHaveBeenCalled()
  })

  it('queues only eligible locator jobs after preview', async () => {
    const enqueue = vi.fn()
    const wake = vi.fn()
    const service = makeService({
      settings: { ...DEFAULT_MEMORY_SETTINGS, enabled: true, extractionConnectionId: 'conn-1', backgroundExtraction: { enabled: true, paused: false, annotations: true, savedConversations: false, zoteroImports: false } },
      enqueue,
      wake
    })
    const preview = await service.preview({ sourceKinds: ['annotation'] })
    const run = await service.start({ previewId: preview.id, sourceKinds: ['annotation'] })
    expect(run.queued).toBe(1)
    expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({ signal: expect.objectContaining({ documentId: 'doc-1', regionId: 'region-1' }) }))
    expect(wake).toHaveBeenCalled()
  })
})

function makeService({ settings, enqueue = vi.fn(), wake = vi.fn() }: { settings: MemorySettings; enqueue?: ReturnType<typeof vi.fn>; wake?: ReturnType<typeof vi.fn> }): MemoryBackfillService {
  const repository = {
    readIndex: async () => ({ version: 2, workspaceId: 'ws_123e4567-e89b-12d3-a456-426614174000', documents: [], regions: [region], trash: [], updatedAt: '2026-08-16T00:00:00.000Z' }),
    getRegion: async () => region
  } as unknown as WorkspaceRepository
  const settingsService = { getSettings: async () => settings } as MemorySettingsService
  const jobs = { enqueue } as unknown as MemoryJobStore
  const runner = { wake } as unknown as MemoryJobRunner
  return new MemoryBackfillService(repository, settingsService, jobs, runner, async () => 'ws_123e4567-e89b-12d3-a456-426614174000', () => 'preview-1')
}
