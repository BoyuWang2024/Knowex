/** Preview authorization and source snapshots must still match when a batch is
 * started; queue controls are scoped to the current workspace and run id. */
import { describe, expect, it, vi } from 'vitest'
import { MemoryBackfillService } from './memory-backfill-service'
import { DEFAULT_MEMORY_SETTINGS, type MemorySettings } from '../../shared/domain/memory'
import type { RegionRecord } from '../../shared/domain/models'

const region: RegionRecord = {
  asset: { id: 'asset-1', anchor: { documentId: 'doc-1', pageOrSlide: 1, rect: { x: 0, y: 0, width: 1, height: 1 }, zoomAtCapture: 1 }, createdAt: '2026-08-16T00:00:00.000Z', selectedText: 'A durable extracted fact with evidence.' },
  note: { id: 'region-1', assetId: 'asset-1', title: 'Evidence', annotation: 'User prefers local memory.', tags: [], conversation: [], createdAt: '2026-08-16T00:00:00.000Z', updatedAt: '2026-08-16T00:00:00.000Z' }
}
const enabled: MemorySettings = { ...DEFAULT_MEMORY_SETTINGS, enabled: true, extractionConnectionId: 'conn-1', backgroundExtraction: { enabled: true, paused: false, annotations: true, savedConversations: false, zoteroImports: false } }

function fixture() {
  const state = { settings: structuredClone(enabled), workspaceId: 'ws_first', workspacePath: 'D:/test/first', regions: [structuredClone(region)] }
  const create = vi.fn(async input => ({ id: input.id, state: 'running', queued: input.jobs.length, skipped: input.skipped }))
  const control = vi.fn(async (id, _source, status) => ({ id, state: status, queued: 1, skipped: 0 }))
  const status = vi.fn(async () => ({ id: 'batch-1', state: 'running', queued: 1, skipped: 0 }))
  const runner = { wake: vi.fn(async () => {}), suspendBatch: vi.fn(), resumeBatch: vi.fn(async () => {}) }
  const repository = { getWorkspaceIdentity: async () => ({ workspaceId: state.workspaceId, workspacePath: state.workspacePath }), readIndex: async () => ({ workspaceId: state.workspaceId, regions: state.regions, trash: [] }) }
  const service = new MemoryBackfillService(repository as never, { getSettings: async () => state.settings } as never, { backfill: { create, control, status } } as never, runner as never, async () => state.workspaceId, () => 'batch-1')
  return { service, state, create, control, status, runner }
}

describe('MemoryBackfillService', () => {
  it('previews without creating jobs and requires consent for each source kind', async () => {
    const { service, state, create } = fixture()
    state.settings = structuredClone(DEFAULT_MEMORY_SETTINGS)
    expect((await service.preview()).counts).toEqual({ consent_required: 1 })
    state.settings = structuredClone(enabled)
    expect((await service.preview({ sourceKinds: ['saved_conversation'] })).items).toMatchObject([{ eligible: false, reasonCode: 'source_disabled' }])
    expect(create).not.toHaveBeenCalled()
  })

  it('queues only reviewed, unchanged locator jobs and wakes the runner', async () => {
    const { service, create, runner } = fixture()
    const preview = await service.preview({ sourceKinds: ['annotation'] })
    expect((await service.start({ previewId: preview.id })).queued).toBe(1)
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ sourceId: 'ws_first', jobs: [expect.objectContaining({ signal: expect.objectContaining({ documentId: 'doc-1', regionId: 'region-1' }) })] }))
    expect(runner.wake).toHaveBeenCalledOnce()
    await expect(service.start({ previewId: preview.id })).rejects.toThrow(/预览|preview/i)
  })

  it.each(['workspace', 'consent', 'provider', 'unknown'] as const)('rejects a %s change without silently re-previewing or queueing', async change => {
    const { service, state, create } = fixture()
    const preview = await service.preview({ sourceKinds: ['annotation'] })
    if (change === 'workspace') state.workspacePath = 'D:/test/second'
    if (change === 'consent') state.settings.backgroundExtraction.annotations = false
    if (change === 'provider') state.settings.extractionConnectionId = 'conn-new'
    await expect(service.start({ previewId: change === 'unknown' ? 'unknown' : preview.id })).rejects.toThrow(/预览|preview/i)
    expect(create).not.toHaveBeenCalled()
  })

  it('skips edited and removed sources instead of sending unreviewed text', async () => {
    const { service, state, create } = fixture()
    state.regions.push({ ...structuredClone(region), note: { ...region.note, id: 'removed' } })
    const preview = await service.preview({ sourceKinds: ['annotation'] })
    state.regions.pop(); state.regions[0].note.annotation = 'Changed persisted content after the preview.'
    expect(await service.start({ previewId: preview.id })).toMatchObject({ queued: 0, skipped: 2 })
    expect(create.mock.calls[0][0].jobs).toEqual([])
  })

  it('aborts only the requested batch and requires current consent before resuming', async () => {
    const { service, runner, control, state } = fixture()
    await service.pause('batch-1')
    expect(runner.suspendBatch).toHaveBeenCalledWith('batch-1')
    expect(control).toHaveBeenCalledWith('batch-1', 'ws_first', 'paused')
    state.settings.enabled = false
    await expect(service.resume('batch-1')).rejects.toThrow()
    expect(runner.resumeBatch).not.toHaveBeenCalled()
  })
})
