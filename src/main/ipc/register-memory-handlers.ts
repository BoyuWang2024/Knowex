/** Memory IPC registrar; exposes validated management commands without raw Markdown, DB, config, or filesystem access. */
import { shell } from 'electron'
import { memorySettingsSchema, rememberMemoryInputSchema, getMemoryFactInputSchema, correctMemoryInputSchema, updateMemoryNotabilityInputSchema, forgetMemoryInputSchema, purgeMemoryInputSchema, recallMemoryInputSchema, entityMemoryInputSchema, rebuildMemoryIndexInputSchema, retryMemoryActivityInputSchema, synthesizeMemoryInputSchema, previewMemoryBackfillInputSchema, startMemoryBackfillInputSchema } from '../../shared/contracts/schemas/memory'
import { IPC_CHANNELS } from '../../shared/contracts/channels'
import type { MemoryProtocolService } from '../memory/memory-protocol-service'
import type { MemorySettingsService } from '../memory/memory-settings-service'
import type { MemoryActivityService } from '../memory/memory-activity-service'
import type { MemorySynthesisService } from '../memory/memory-synthesis-service'
import type { MemoryBackfillService } from '../memory/memory-backfill-service'
import type { MemoryDiagnosticsService } from '../memory/memory-diagnostics-service'
import type { MemoryJobRunner } from '../memory/memory-job-runner'
import { requiresMemoryExtractionConnection } from '../../shared/domain/memory'
import { registerTrustedHandler } from './trusted-ipc-sender'
import { controlMemoryBackfillInputSchema } from '../../shared/contracts/schemas/memory'

export interface MemoryHandlerServices {
  memory: MemoryProtocolService
  memorySettings: MemorySettingsService
  memoryActivity?: MemoryActivityService
  memorySynthesis?: MemorySynthesisService
  memoryBackfill?: MemoryBackfillService
  memoryDiagnostics?: MemoryDiagnosticsService
  memoryJobRunner?: Pick<MemoryJobRunner, 'pause' | 'resume'>
}

export function registerMemoryHandlers(services: MemoryHandlerServices): void {
  registerTrustedHandler(IPC_CHANNELS.memoryGetSettings, () => services.memorySettings.getSettings())
  registerTrustedHandler(IPC_CHANNELS.memorySaveSettings, async (event, input: unknown) => {
    const saved = await services.memorySettings.saveSettings(memorySettingsSchema.parse(input))
    // Configuration is already durable. Refresh the owning renderer immediately;
    // optional background work must not delay or invalidate this save receipt.
    event.sender.send(IPC_CHANNELS.memoryChanged)
    if (requiresMemoryExtractionConnection(saved)) {
      void services.memoryJobRunner?.resume().catch(error => console.warn('Memory extraction could not resume:', error))
    } else services.memoryJobRunner?.pause()
    return saved
  })
  registerTrustedHandler(IPC_CHANNELS.memoryGetStatus, () => services.memory.getStatus())
  registerTrustedHandler(IPC_CHANNELS.memoryRemember, (_event, input: unknown) => services.memory.remember(rememberMemoryInputSchema.parse(input)))
  registerTrustedHandler(IPC_CHANNELS.memoryGetFact, (_event, input: unknown) => services.memory.getFact(getMemoryFactInputSchema.parse(input)))
  registerTrustedHandler(IPC_CHANNELS.memoryListFacts, () => services.memory.listFacts())
  registerTrustedHandler(IPC_CHANNELS.memoryRecall, (_event, input: unknown) => services.memory.recall(recallMemoryInputSchema.parse(input)))
  registerTrustedHandler(IPC_CHANNELS.memoryEntity, (_event, input: unknown) => services.memory.entity(entityMemoryInputSchema.parse(input)))
  registerTrustedHandler(IPC_CHANNELS.memoryCorrect, (_event, input: unknown) => services.memory.correct(correctMemoryInputSchema.parse(input)))
  registerTrustedHandler(IPC_CHANNELS.memoryUpdateNotability, (_event, input: unknown) => services.memory.updateNotability(updateMemoryNotabilityInputSchema.parse(input)))
  registerTrustedHandler(IPC_CHANNELS.memoryForget, (_event, input: unknown) => services.memory.forget(forgetMemoryInputSchema.parse(input)))
  registerTrustedHandler(IPC_CHANNELS.memoryPurge, (_event, input: unknown) => services.memory.purge(purgeMemoryInputSchema.parse(input)))
  registerTrustedHandler(IPC_CHANNELS.memoryCheckConsistency, () => services.memory.checkConsistency())
  registerTrustedHandler(IPC_CHANNELS.memoryRebuildIndex, (_event, input: unknown) => services.memory.rebuildIndex(rebuildMemoryIndexInputSchema.parse(input)?.reason))
  registerTrustedHandler(IPC_CHANNELS.memoryDeleteDerivedIndex, () => services.memory.deleteDerivedIndex())
  registerTrustedHandler(IPC_CHANNELS.memoryRevealSource, async (_event, input: unknown) => {
    const { filePath, ...locator } = await services.memory.revealSource(getMemoryFactInputSchema.parse(input))
    if (!locator.documentId) shell.showItemInFolder(filePath)
    return locator
  })
  registerTrustedHandler(IPC_CHANNELS.memoryActivityList, () => services.memoryActivity?.list() ?? [])
  registerTrustedHandler(IPC_CHANNELS.memoryActivitySummary, () => services.memoryActivity?.summary() ?? {})
  registerTrustedHandler(IPC_CHANNELS.memoryActivityRetry, (_event, input: unknown) => {
    const { jobId } = retryMemoryActivityInputSchema.parse(input)
    return services.memoryActivity?.retry(jobId)
  })
  registerTrustedHandler(IPC_CHANNELS.memoryActivityClear, () => services.memoryActivity?.clearDerivedActivity() ?? { cleared: 0 })
  registerTrustedHandler(IPC_CHANNELS.memorySynthesize, (_event, input: unknown) => {
    if (!services.memorySynthesis) throw new Error('Memory synthesis is not initialized.')
    return services.memorySynthesis.synthesize(synthesizeMemoryInputSchema.parse(input))
  })
  registerTrustedHandler(IPC_CHANNELS.memoryBackfillPreview, (_event, input: unknown) => {
    if (!services.memoryBackfill) throw new Error('Memory backfill is not initialized.')
    return services.memoryBackfill.preview(previewMemoryBackfillInputSchema.parse(input))
  })
  registerTrustedHandler(IPC_CHANNELS.memoryBackfillStart, (_event, input: unknown) => {
    if (!services.memoryBackfill) throw new Error('Memory backfill is not initialized.')
    return services.memoryBackfill.start(startMemoryBackfillInputSchema.parse(input))
  })
  registerTrustedHandler(IPC_CHANNELS.memoryBackfillStatus, () => {
    if (!services.memoryBackfill) throw new Error('Memory backfill is not initialized.')
    return services.memoryBackfill.status()
  })
  registerTrustedHandler(IPC_CHANNELS.memoryBackfillResume, (_event, input: unknown) => {
    if (!services.memoryBackfill) throw new Error('Memory backfill is not initialized.')
    return services.memoryBackfill.resume(controlMemoryBackfillInputSchema.parse(input).runId)
  })
  registerTrustedHandler(IPC_CHANNELS.memoryBackfillPause, (_event, input: unknown) => {
    if (!services.memoryBackfill) throw new Error('Memory backfill is not initialized.')
    return services.memoryBackfill.pause(controlMemoryBackfillInputSchema.parse(input).runId)
  })
  registerTrustedHandler(IPC_CHANNELS.memoryBackfillCancel, (_event, input: unknown) => {
    if (!services.memoryBackfill) throw new Error('Memory backfill is not initialized.')
    return services.memoryBackfill.cancel(controlMemoryBackfillInputSchema.parse(input).runId)
  })
  registerTrustedHandler(IPC_CHANNELS.memoryDiagnostics, () => {
    if (!services.memoryDiagnostics) throw new Error('Memory diagnostics are not initialized.')
    return services.memoryDiagnostics.report()
  })
}
