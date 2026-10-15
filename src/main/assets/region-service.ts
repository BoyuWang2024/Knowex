/** Region application service; persists annotation records, syncs Markdown, and emits optional locator-only Memory extraction signals after successful saves. */
import { randomUUID } from 'node:crypto'
import type { CreateMarkupInput, CreateRegionInput, UpdateRegionInput } from '../../shared/contracts/ipc'
import type { RegionRecord, TrashedRegionRecord } from '../../shared/domain/models'
import { MarkdownNoteService } from '../notes/markdown-note-service'
import { WorkspaceRepository } from '../storage/workspace-repository'
import { LocalAssetStore } from './local-asset-store'
import type { ZoteroImportedRecord } from '../zotero/zotero-local-api'
import type { MemorySignalService } from '../memory/memory-signal-service'

export class RegionService {
  constructor(
    private readonly repository: WorkspaceRepository,
    private readonly assets: LocalAssetStore,
    private readonly notes: MarkdownNoteService,
    private readonly memorySignals?: MemorySignalService
  ) {}

  async create(input: CreateRegionInput): Promise<RegionRecord> {
    const workspacePath = await this.repository.ensureWorkspace()
    const now = new Date().toISOString()
    const assetWithPreview = await this.assets.save(input.pngDataUrl, {
      documentId: input.documentId,
      pageOrSlide: input.pageOrSlide,
      rect: input.rect,
      zoomAtCapture: input.zoomAtCapture
    }, workspacePath)
    const persisted: RegionRecord = {
      asset: { ...assetWithPreview, previewDataUrl: undefined },
      note: {
        id: `note-${randomUUID()}`,
        assetId: assetWithPreview.id,
        title: '',
        annotation: '',
        tags: [],
        conversation: [],
        createdAt: now,
        updatedAt: now
      }
    }

    let indexed = false
    try {
      await this.repository.addRegion(persisted, workspacePath)
      indexed = true
      await this.syncDocument(input.documentId, workspacePath)
      return { ...persisted, asset: assetWithPreview }
    } catch (error) {
      // Keep the image if rollback cannot remove its committed index record.
      // In particular, cleanup must never follow a newly selected workspace.
      let removed = !indexed
      if (indexed) removed = await this.repository.deleteRegion(persisted.note.id, workspacePath).then(() => true).catch(() => false)
      if (removed) await this.assets.delete(assetWithPreview, workspacePath).catch(() => undefined)
      throw error
    }
  }

  async createMarkup(input: CreateMarkupInput): Promise<RegionRecord> {
    const workspacePath = await this.repository.ensureWorkspace()
    const now = new Date().toISOString()
    const prefix = input.kind === 'highlight' ? 'H' : input.kind === 'underline' ? 'U' : 'N'
    const assetId = `${prefix}-${now.slice(0, 10).replaceAll('-', '')}-${randomUUID().slice(0, 8)}`
    const record: RegionRecord = {
      asset: {
        id: assetId,
        kind: input.kind,
        anchor: {
          documentId: input.documentId,
          pageOrSlide: input.pageOrSlide,
          rect: input.rect,
          zoomAtCapture: input.zoomAtCapture
        },
        rects: input.rects,
        selectedText: input.selectedText?.trim(),
        color: input.color,
        createdAt: now
      },
      note: {
        id: `note-${randomUUID()}`,
        assetId,
        title: '',
        annotation: '',
        tags: [],
        conversation: [],
        createdAt: now,
        updatedAt: now
      }
    }

    let indexed = false
    try {
      await this.repository.addRegion(record, workspacePath)
      indexed = true
      await this.syncDocument(input.documentId, workspacePath)
      return record
    } catch (error) {
      if (indexed) await this.repository.deleteRegion(record.note.id, workspacePath).catch(() => undefined)
      throw error
    }
  }

  async update(input: UpdateRegionInput): Promise<RegionRecord> {
    const { workspacePath, workspaceId } = await this.repository.getWorkspaceIdentity()
    const title = input.title.trim(), annotation = input.annotation.trim()
    const tags = [...new Set(input.tags.map(tag => tag.trim().replace(/^#/, '')).filter(Boolean))]
    let previous!: RegionRecord
    const updated = await this.repository.editRegion(input.regionId, region => {
      previous = region
      const changed = region.note.annotation !== annotation || region.note.title !== title || region.note.tags.length !== tags.length || region.note.tags.some((tag, index) => tag !== tags[index])
      return {
        ...region,
        asset: { ...region.asset, color: input.color ?? region.asset.color },
        note: {
          ...region.note,
          revisions: changed ? [...(region.note.revisions ?? []), { title: region.note.title, annotation: region.note.annotation, tags: region.note.tags, updatedAt: region.note.updatedAt }] : region.note.revisions,
          title, annotation, tags,
          conversation: input.conversation,
          updatedAt: new Date().toISOString()
        }
      }
    }, workspacePath)
    await this.syncDocument(updated.asset.anchor.documentId, workspacePath)
    await this.memorySignals?.publishRegionUpdate(previous, updated, workspaceId).catch(() => undefined)
    return this.withPreview(updated, workspacePath)
  }

  async delete(regionId: string): Promise<void> {
    const workspacePath = await this.repository.ensureWorkspace()
    const entry = await this.repository.trashRegion(regionId, workspacePath)
    await this.syncDocument(entry.region.asset.anchor.documentId, workspacePath)
  }

  async listTrash(documentId?: string): Promise<TrashedRegionRecord[]> {
    const workspacePath = await this.repository.ensureWorkspace()
    await this.purgeExpired(workspacePath)
    return Promise.all((await this.repository.listTrash(documentId, workspacePath)).map(async (entry) => ({ ...entry, region: await this.withPreview(entry.region, workspacePath) })))
  }

  async restore(regionId: string): Promise<RegionRecord> {
    const workspacePath = await this.repository.ensureWorkspace()
    const region = await this.repository.restoreRegion(regionId, workspacePath)
    await this.syncDocument(region.asset.anchor.documentId, workspacePath)
    return this.withPreview(region, workspacePath)
  }

  async purge(regionId: string): Promise<void> {
    const workspacePath = await this.repository.ensureWorkspace()
    const region = await this.repository.beginRegionPurge(regionId, workspacePath)
    await this.assets.delete(region.asset, workspacePath)
    await this.repository.finishRegionPurge(regionId, workspacePath)
  }

  async purgeExpired(pinnedPath?: string): Promise<number> {
    const workspacePath = pinnedPath ?? await this.repository.ensureWorkspace()
    const regions = await this.repository.beginExpiredRegionPurges(new Date(), workspacePath)
    let completed = 0
    for (const region of regions) {
      try {
        await this.assets.delete(region.asset, workspacePath)
        await this.repository.finishRegionPurge(region.note.id, workspacePath)
        completed++
      } catch {
        // The durable pending row remains visible for retry. One locked image
        // must not hide the entire trash or prevent other cleanups from finishing.
      }
    }
    return completed
  }

  async list(documentId: string): Promise<RegionRecord[]> {
    const workspacePath = await this.repository.ensureWorkspace()
    return Promise.all((await this.repository.listRegions(documentId, workspacePath)).map((region) => this.withPreview(region, workspacePath)))
  }

  async importZotero(documentId: string, items: ZoteroImportedRecord[], expectedWorkspacePath?: string): Promise<number> {
    const { workspacePath, workspaceId } = await this.repository.getWorkspaceIdentity()
    if (expectedWorkspacePath && workspacePath !== expectedWorkspacePath) throw new Error('Workspace changed while importing Zotero notes. Retry in the current workspace.')
    const now = new Date().toISOString()
    const records: RegionRecord[] = items.map((item, index) => {
      const assetId = `Z-${item.key}`
      return {
        asset: {
          id: assetId,
          kind: 'zotero',
          anchor: {
            documentId,
            pageOrSlide: Math.max(1, item.page),
            rect: { x: 0, y: Math.min(0.95, index * 0.015), width: 0.001, height: 0.001 },
            zoomAtCapture: 1
          },
          selectedText: item.selectedText,
          color: item.color,
          externalSource: 'zotero',
          externalKey: item.key,
          externalKind: item.externalKind,
          createdAt: now
        },
        note: {
          id: `note-${randomUUID()}`,
          assetId,
          title: item.title,
          annotation: item.annotation,
          tags: item.tags,
          conversation: [],
          createdAt: now,
          updatedAt: now
        }
      }
    })
    const added = await this.repository.addZoteroRegions(documentId, records, workspacePath)
    // Memory observes committed records even if the secondary Markdown write
    // fails. A retry always rebuilds Markdown, including a deduplicated batch.
    if (added.length) await this.memorySignals?.publishZoteroImports(added, workspaceId).catch(() => undefined)
    await this.syncDocument(documentId, workspacePath)
    return added.length
  }

  private async withPreview(region: RegionRecord, workspacePath: string): Promise<RegionRecord> {
    return { ...region, asset: await this.assets.withPreview(region.asset, workspacePath) }
  }

  private async syncDocument(documentId: string, workspacePath: string): Promise<void> {
    const document = await this.repository.getDocument(documentId, workspacePath)
    await this.notes.sync(document, () => this.repository.listRegions(documentId, workspacePath), workspacePath)
  }
}
