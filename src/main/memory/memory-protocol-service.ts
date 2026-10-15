/** Backend Memory command facade; callers reach it only through typed IPC, AI context assembly, or background extraction services. */
import type { CorrectMemoryInput, ForgetMemoryInput, GetMemoryFactInput, MemoryEntityInput, MemoryEntityResult, MemoryFact, MemoryMutationResult, MemoryRecallInput, MemoryRecallResult, MemoryStatusResult, PurgeMemoryInput, RememberMemoryInput, UpdateMemoryNotabilityInput } from '../../shared/domain/memory'
import type { MemoryEntityService } from './memory-entity-service'
import type { MemoryIndexPort } from './memory-index'
import type { MemoryMarkdownStore } from './memory-markdown-store'
import type { MemoryRebuildResult, MemoryRebuildService } from './memory-rebuild-service'
import type { MemoryRecallService } from './memory-recall-service'
import type { MemoryReconcileResult, MemoryReconciler } from './memory-reconciler'
import type { MemorySettingsService } from './memory-settings-service'
import type { MemorySourceLocator } from '../../shared/domain/memory'
import type { MemoryChangePublisher } from './memory-change-events'

export class MemoryProtocolService {
  constructor(
    private readonly store: MemoryMarkdownStore,
    private readonly settings: MemorySettingsService,
    private readonly recallService?: MemoryRecallService,
    private readonly entityService?: MemoryEntityService,
    private readonly rebuildService?: MemoryRebuildService,
    private readonly reconciler?: MemoryReconciler,
    private readonly index?: MemoryIndexPort,
    private readonly beforeRead?: () => Promise<void>,
    private readonly changes?: MemoryChangePublisher
  ) {}

  async getStatus(): Promise<MemoryStatusResult> {
    const settings = await this.settings.getSettings()
    return { status: settings.enabled ? 'ready' : 'disabled', enabled: settings.enabled }
  }

  async remember(input: RememberMemoryInput): Promise<MemoryMutationResult> {
    if (!(await this.settings.getSettings()).enabled) throw new Error('Memory is disabled. Enable Memory before saving new facts.')
    await this.beforeRead?.()
    return this.changed(await this.store.remember(input))
  }

  async getFact(input: GetMemoryFactInput): Promise<MemoryFact | undefined> {
    await this.beforeRead?.()
    return await this.store.getFact(input)
  }

  async correct(input: CorrectMemoryInput): Promise<MemoryMutationResult> {
    await this.beforeRead?.()
    return this.changed(await this.store.correct(input))
  }

  async updateNotability(input: UpdateMemoryNotabilityInput): Promise<MemoryMutationResult> {
    await this.beforeRead?.()
    return this.changed(await this.store.updateNotability(input))
  }

  async forget(input: ForgetMemoryInput): Promise<MemoryMutationResult> {
    await this.beforeRead?.()
    return this.changed(await this.store.forget(input))
  }

  async purge(input: PurgeMemoryInput): Promise<MemoryMutationResult> {
    await this.beforeRead?.()
    return this.changed(await this.store.purge(input))
  }

  async listFacts(): Promise<MemoryFact[]> {
    await this.beforeRead?.()
    return await this.store.scan()
  }

  async recall(input: MemoryRecallInput): Promise<MemoryRecallResult> {
    await this.beforeRead?.()
    if (!this.recallService) throw new Error('Memory Recall is not initialized.')
    return await this.recallService.recall(input)
  }

  async entity(input: MemoryEntityInput): Promise<MemoryEntityResult> {
    await this.beforeRead?.()
    if (!this.entityService) throw new Error('Memory Entity is not initialized.')
    return await this.entityService.entity(input)
  }

  async checkConsistency(): Promise<MemoryReconcileResult[]> {
    await this.beforeRead?.()
    if (!this.reconciler) throw new Error('Memory Reconciler is not initialized.')
    return await this.reconciler.reconcileAll()
  }

  async rebuildIndex(reason = 'manual_rebuild'): Promise<MemoryRebuildResult> {
    await this.beforeRead?.()
    if (!this.rebuildService) throw new Error('Memory Rebuild is not initialized.')
    return this.changed(await this.rebuildService.rebuild(reason))
  }

  async deleteDerivedIndex(): Promise<{ deleted: boolean }> {
    await this.index?.deleteDerivedIndex?.()
    return this.changed({ deleted: true })
  }

  async revealSource(input: GetMemoryFactInput): Promise<MemorySourceLocator & { filePath: string }> {
    await this.beforeRead?.()
    const { fact, filePath } = await this.store.locateSource(input)
    return { factId: fact.id, sourceId: fact.sourceId, layer: fact.layer, documentId: fact.documentId, regionId: fact.provenance.regionId, pageOrSlide: fact.provenance.pageOrSlide, filePath }
  }

  private changed<T>(result: T): T {
    this.changes?.publish('memory')
    return result
  }
}
