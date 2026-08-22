import { describe, expect, it, vi } from 'vitest'
import type { MemoryJobRecord, MemoryJobState } from '../../shared/domain/memory'
import { MemoryActivityService } from './memory-activity-service'

describe('MemoryActivityService', () => {
  it.each(['queued', 'running', 'succeeded', 'blocked', 'dead'] as MemoryJobState[])('exposes metadata-only %s activity rows', async (state) => {
    const service = new MemoryActivityService(store([job(state)]))

    const [item] = await service.list()

    expect(item.reasonCode).toBe(state)
    expect(item.metadata).toMatchObject({ documentId: 'doc-1', regionId: 'note-1', attempts: 1 })
    expect(JSON.stringify(item)).not.toMatch(/source text|prompt|provider output|api_key|secret/i)
  })

  it('retries jobs and clears only derived terminal activity', async () => {
    const retry = vi.fn(async () => ({ ...job('queued'), reasonCode: 'manual_retry' }))
    const service = new MemoryActivityService({
      ...store([job('dead')]),
      retry,
      clearDerivedActivity: vi.fn(async () => 1)
    })

    await expect(service.retry('mjob-1')).resolves.toMatchObject({ reasonCode: 'manual_retry' })
    await expect(service.clearDerivedActivity()).resolves.toEqual({ cleared: 1 })
  })
})

function store(jobs: MemoryJobRecord[]) {
  return {
    list: vi.fn(async () => jobs),
    counts: vi.fn(async () => ({ queued: 0, running: 0, succeeded: 0, failed: 0, paused: 0, cancelled: 0, blocked: 0, dead: 0 } as Record<MemoryJobState, number>)),
    retry: vi.fn(async () => undefined),
    clearDerivedActivity: vi.fn(async () => 0)
  }
}

function job(state: MemoryJobState): MemoryJobRecord {
  return {
    id: 'mjob-1',
    kind: 'annotation',
    sourceId: 'ws_123e4567-e89b-12d3-a456-426614174000',
    documentId: 'doc-1',
    regionId: 'note-1',
    contentHash: 'a'.repeat(64),
    promptVersion: 'memory-extract-v1',
    idempotencyKey: 'key',
    state,
    reasonCode: undefined,
    attempts: 1,
    updatedAt: '2026-08-11T00:00:00.000Z'
  }
}
