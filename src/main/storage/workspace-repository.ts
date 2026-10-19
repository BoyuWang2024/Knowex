/** Workspace repository owns index migration and atomic writes while preserving document, annotation, Memory, and Video records. */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isWorkspaceId } from '../../shared/domain/memory'
import type { DocumentRecord, LocalFolder, RegionRecord, TranscriptSegment, TrashedRegionRecord, VideoKnowledgeItem, VideoRecord, WorkspaceIdentity, WorkspaceIndex, WorkspaceIndexV1 } from '../../shared/domain/models'
import { mutateLibrary, type LibraryFolder, type LibraryMutation } from '../../shared/domain/library'
import { ConfigStore } from './config-store'
import { serializeFileOperation } from './file-operation-queue'

const EMPTY_INDEX = (): WorkspaceIndex => ({
  version: 2,
  workspaceId: `ws_${crypto.randomUUID()}`,
  documents: [],
  regions: [],
  trash: [],
  videos: [],
  videoKnowledgeItems: [],
  transcriptSegments: [],
  updatedAt: new Date().toISOString()
})

export class WorkspaceRepository {
  constructor(private readonly config: ConfigStore) {}

  async ensureWorkspace(pinnedPath?: string): Promise<string> {
    const workspacePath = pinnedPath ?? await this.requirePath()
    return this.enqueue(workspacePath, () => this.ensureWorkspaceUnlocked(workspacePath))
  }

  private async ensureWorkspaceUnlocked(workspacePath: string): Promise<string> {
    // Windows can report EPERM when concurrent recursive mkdir calls race to
    // create the same parent. This is already inside the workspace write queue.
    for (const directory of ['.knowex/imports', '.knowex/tmp', 'assets/regions', 'assets/video-captures', 'notes/videos', 'notes']) {
      await mkdir(join(workspacePath, directory), { recursive: true })
    }
    const indexPath = this.indexPath(workspacePath)
    try {
      await readFile(indexPath)
    } catch (error) {
      if (!isMissingFile(error)) throw error
      await this.writeIndex(workspacePath, EMPTY_INDEX())
    }
    return workspacePath
  }

  async readIndex(pinnedPath?: string): Promise<WorkspaceIndex> {
    const workspacePath = pinnedPath ?? await this.requirePath()
    return this.enqueue(workspacePath, () => this.readIndexUnlocked(workspacePath))
  }

  private async readIndexUnlocked(workspacePath: string): Promise<WorkspaceIndex> {
    await this.ensureWorkspaceUnlocked(workspacePath)
    try {
      const parsed = JSON.parse(await readFile(this.indexPath(workspacePath), 'utf8')) as WorkspaceIndex | WorkspaceIndexV1 | Record<string, unknown>
      if (parsed.version === 1) {
        const migrated = this.migrateV1(parsed as WorkspaceIndexV1)
        await this.writeIndex(workspacePath, migrated)
        return migrated
      }
      if (parsed.version !== 2 || typeof parsed.workspaceId !== 'string' || !isWorkspaceId(parsed.workspaceId) || !Array.isArray(parsed.documents) || !Array.isArray(parsed.regions)) {
        throw new Error('Unsupported workspace index format.')
      }
      const current = parsed as WorkspaceIndex
      return this.withAdditiveDefaults(current)
    } catch (error) {
      throw new Error('The Knowex workspace index is damaged or unreadable.', { cause: error })
    }
  }

  async getWorkspaceIdentity(): Promise<WorkspaceIdentity> {
    const workspacePath = await this.ensureWorkspace()
    const index = await this.readIndex(workspacePath)
    return { workspacePath, workspaceId: index.workspaceId }
  }

  async listDocuments(): Promise<DocumentRecord[]> {
    const workspacePath = await this.config.getWorkspacePath()
    if (!workspacePath) return []
    return (await this.readIndex(workspacePath)).documents.sort((a, b) => b.openedAt.localeCompare(a.openedAt))
  }

  async upsertDocument(document: DocumentRecord, expectedWorkspacePath?: string): Promise<void> {
    await this.editDocument(document.id, () => document, expectedWorkspacePath)
  }

  /** Merge import/open metadata with the latest index record so a delayed file
   * read cannot discard an export receipt committed while it was pending. */
  async editDocument(documentId: string, update: (current: Readonly<DocumentRecord> | undefined) => DocumentRecord, expectedWorkspacePath?: string): Promise<DocumentRecord> {
    let updated!: DocumentRecord
    await this.mutate((index) => {
      updated = update(index.documents.find(item => item.id === documentId))
      if (updated.id !== documentId) throw new Error('Document identity cannot change during an edit.')
      index.documents = [updated, ...index.documents.filter(item => item.id !== documentId)]
    }, expectedWorkspacePath)
    return updated
  }

  async getDocument(documentId: string, pinnedPath?: string): Promise<DocumentRecord> {
    const document = (await this.readIndex(pinnedPath)).documents.find((item) => item.id === documentId)
    if (!document) throw new Error('This document is not present in the current workspace.')
    return document
  }

  /** A completed external write belongs to its original workspace. Merge only
   * its receipt so later document titles/collections survive the network wait. */
  async recordZoteroExport(documentId: string, parentItemKey: string, noteKey: string, pinnedPath: string): Promise<void> {
    await this.mutateAt(pinnedPath, index => {
      const document = index.documents.find(item => item.id === documentId)
      if (!document || document.zoteroParentItemKey !== parentItemKey) throw new Error('The original Zotero document association has changed.')
      document.zoteroExportNoteKey = noteKey
    })
  }

  async listRegions(documentId: string, pinnedPath?: string): Promise<RegionRecord[]> {
    return (await this.readIndex(pinnedPath)).regions
      .filter((region) => region.asset.anchor.documentId === documentId)
      .sort((a, b) => a.asset.createdAt.localeCompare(b.asset.createdAt))
  }

  /** Logical collections are additive index metadata, independent of authorized disk roots.
   * Mutate under the shared write queue so concurrent windows retain unrelated edits. */
  async listLibraryFolders(): Promise<LibraryFolder[]> {
    const path = await this.config.getWorkspacePath()
    return path ? (await this.readIndex(path)).libraryFolders ?? [] : []
  }

  async updateLibrary(change: LibraryMutation): Promise<LibraryFolder[]> {
    let result: LibraryFolder[] = []
    await this.mutate(index => {
      result = mutateLibrary(index.libraryFolders ?? [], change, index.documents.map(document => document.id), crypto.randomUUID())
      index.libraryFolders = result
    })
    return result
  }

  async listLocalFolders(pinnedPath?: string): Promise<LocalFolder[]> {
    const path = pinnedPath ?? await this.config.getWorkspacePath()
    return path ? (await this.readIndex(path)).localFolders ?? [] : []
  }

  async addLocalFolders(folders: LocalFolder[], expectedWorkspacePath: string): Promise<void> {
    await this.mutate(index => {
      const entries = new Map((index.localFolders ?? []).map(folder => [folder.id, folder]))
      for (const folder of folders) if (!entries.has(folder.id)) entries.set(folder.id, folder)
      index.localFolders = [...entries.values()]
    }, expectedWorkspacePath)
  }

  async removeLocalFolder(id: string): Promise<void> {
    await this.mutate(index => { index.localFolders = (index.localFolders ?? []).filter(folder => folder.id !== id) })
  }

  async getRegion(regionId: string, pinnedPath?: string): Promise<RegionRecord> {
    const region = (await this.readIndex(pinnedPath)).regions.find((item) => item.note.id === regionId)
    if (!region) throw new Error('The selected region no longer exists.')
    return region
  }

  async addRegion(region: RegionRecord, expectedWorkspacePath?: string): Promise<void> {
    await this.mutate((index) => {
      index.regions.push(region)
    }, expectedWorkspacePath)
  }

  async addRegions(regions: RegionRecord[], expectedWorkspacePath?: string): Promise<void> {
    if (!regions.length) return
    await this.mutate((index) => { index.regions.push(...regions) }, expectedWorkspacePath)
  }

  /** Deduplicate imported annotations under index ownership, including Trash:
   * repeated attachment opens must not resurrect a deliberately removed note. */
  async addZoteroRegions(documentId: string, records: RegionRecord[], expectedWorkspacePath: string): Promise<RegionRecord[]> {
    const added: RegionRecord[] = []
    await this.mutate(index => {
      if (!index.documents.some(document => document.id === documentId)) throw new Error('This document is not present in the current workspace.')
      const keys = new Set([...index.regions, ...index.trash.map(item => item.region)]
        .filter(region => region.asset.anchor.documentId === documentId && region.asset.externalSource === 'zotero')
        .map(region => region.asset.externalKey))
      for (const record of records) {
        if (record.asset.anchor.documentId !== documentId || record.asset.externalSource !== 'zotero' || !record.asset.externalKey) throw new Error('Invalid Zotero annotation association.')
        if (keys.has(record.asset.externalKey)) continue
        keys.add(record.asset.externalKey)
        index.regions.push(record)
        added.push(record)
      }
    }, expectedWorkspacePath)
    return added
  }

  /** Merge by message ID inside the repository mutation queue; position writes
   * cannot replace an independently saved video conversation. */
  async saveVideoConversation(videoId: string, messages: import('../../shared/domain/annotation').ChatMessage[]): Promise<void> {
    await this.mutate((index) => {
      const video = index.videos?.find(item => item.videoId === videoId)
      if (!video) throw new Error('Video no longer exists.')
      const merged = new Map((video.conversation ?? []).map(message => [message.id, message]))
      messages.forEach(message => merged.set(message.id, message))
      video.conversation = [...merged.values()]
    })
  }

  async updateRegion(region: RegionRecord, expectedWorkspacePath?: string): Promise<void> {
    await this.editRegion(region.note.id, () => region, expectedWorkspacePath)
  }

  /** Compute revisions from the latest committed note while owning its index
   * write queue. Reading first and replacing later would lose concurrent edits. */
  async editRegion(regionId: string, update: (current: Readonly<RegionRecord>) => RegionRecord, expectedWorkspacePath?: string): Promise<RegionRecord> {
    let updated!: RegionRecord
    await this.mutate((index) => {
      const position = index.regions.findIndex((item) => item.note.id === regionId)
      if (position < 0) throw new Error('The selected region no longer exists.')
      updated = update(index.regions[position])
      index.regions[position] = updated
    }, expectedWorkspacePath)
    return updated
  }

  async deleteRegion(regionId: string, expectedWorkspacePath?: string): Promise<RegionRecord> {
    let deleted: RegionRecord | undefined
    await this.mutate((index) => {
      deleted = index.regions.find((item) => item.note.id === regionId)
      if (!deleted) throw new Error('The selected region no longer exists.')
      index.regions = index.regions.filter((item) => item.note.id !== regionId)
    }, expectedWorkspacePath)
    return deleted as RegionRecord
  }

  async trashRegion(regionId: string, expectedWorkspacePath?: string): Promise<TrashedRegionRecord> {
    let deleted: TrashedRegionRecord | undefined
    await this.mutate((index) => {
      const region = index.regions.find((item) => item.note.id === regionId)
      if (!region) {
        // A failed Markdown projection may be retried after the index commit.
        deleted = (index.trash ?? []).find(item => item.region.note.id === regionId)
        if (deleted) return
        throw new Error('The selected region no longer exists.')
      }
      const deletedAt = new Date()
      deleted = { region, deletedAt: deletedAt.toISOString(), purgeAfter: new Date(deletedAt.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString() }
      index.regions = index.regions.filter((item) => item.note.id !== regionId)
      index.trash = [...(index.trash ?? []), deleted]
    }, expectedWorkspacePath)
    return deleted as TrashedRegionRecord
  }

  async listTrash(documentId?: string, pinnedPath?: string): Promise<TrashedRegionRecord[]> {
    return ((await this.readIndex(pinnedPath)).trash ?? [])
      .filter((entry) => !documentId || entry.region.asset.anchor.documentId === documentId)
      .sort((a, b) => b.deletedAt.localeCompare(a.deletedAt))
  }

  async restoreRegion(regionId: string, expectedWorkspacePath?: string): Promise<RegionRecord> {
    let restored: RegionRecord | undefined
    await this.mutate((index) => {
      const entry = (index.trash ?? []).find((item) => item.region.note.id === regionId)
      if (!entry) {
        restored = index.regions.find(item => item.note.id === regionId)
        if (restored) return
        throw new Error('The selected annotation is no longer in the trash.')
      }
      restored = entry.region
      if (entry.purgePending) throw new Error('Permanent cleanup has started; retry cleanup instead of restoring. / 已开始永久清理，请重试清理，不能恢复可能已删除的图片。')
      index.trash = (index.trash ?? []).filter((item) => item.region.note.id !== regionId)
      if (!index.regions.some((item) => item.note.id === regionId)) index.regions.push(entry.region)
    }, expectedWorkspacePath)
    return restored as RegionRecord
  }

  /** Persist deletion intent before touching the asset, so a failed filesystem
   * cleanup remains recoverable after restart and cannot race with restore. */
  async beginRegionPurge(regionId: string, expectedWorkspacePath?: string): Promise<RegionRecord> {
    let purged: RegionRecord | undefined
    await this.mutate((index) => {
      const entry = (index.trash ?? []).find((item) => item.region.note.id === regionId)
      if (!entry) throw new Error('The selected annotation is no longer in the trash.')
      purged = entry.region
      entry.purgePending = true
    }, expectedWorkspacePath)
    return purged as RegionRecord
  }

  async beginExpiredRegionPurges(now = new Date(), expectedWorkspacePath?: string): Promise<RegionRecord[]> {
    const purged: RegionRecord[] = []
    await this.mutate((index) => {
      for (const entry of index.trash ?? []) {
        if (entry.purgePending || new Date(entry.purgeAfter).getTime() <= now.getTime()) {
          entry.purgePending = true
          purged.push(entry.region)
        }
      }
    }, expectedWorkspacePath)
    return purged
  }

  /** Complete an already-authorized intent in its original workspace even if
   * selection changed while the filesystem operation was in progress. */
  async finishRegionPurge(regionId: string, pinnedPath: string): Promise<void> {
    await this.mutateAt(pinnedPath, index => {
      index.trash = index.trash.filter(entry => entry.region.note.id !== regionId || !entry.purgePending)
    })
  }

  async listVideos(): Promise<VideoRecord[]> {
    // Video and document libraries are both valid empty views before onboarding.
    if (!await this.config.getWorkspacePath()) return []
    return (await this.readIndex()).videos.sort((a, b) => b.openedAt.localeCompare(a.openedAt))
  }

  async getVideo(videoId: string, pinnedPath?: string): Promise<VideoRecord> {
    const video = (await this.readIndex(pinnedPath)).videos.find((item) => item.videoId === videoId)
    if (!video) throw new Error('This video is not present in the current workspace.')
    return video
  }

  async upsertVideo(video: VideoRecord, expectedWorkspacePath?: string): Promise<void> {
    await this.editVideo(video.videoId, current => ({ ...video, conversation: current?.conversation ?? video.conversation }), expectedWorkspacePath)
  }

  /** Apply opens and progress edits to the latest record under index ownership;
   * stale snapshots must not overwrite a concurrent title, ROI or conversation. */
  async editVideo(videoId: string, update: (current: Readonly<VideoRecord> | undefined) => VideoRecord, expectedWorkspacePath?: string): Promise<VideoRecord> {
    let updated!: VideoRecord
    await this.mutate((index) => {
      updated = update(index.videos.find(item => item.videoId === videoId))
      if (updated.videoId !== videoId) throw new Error('Video identity cannot change during an edit.')
      index.videos = [updated, ...index.videos.filter(item => item.videoId !== videoId)]
    }, expectedWorkspacePath)
    return updated
  }

  async addVideoKnowledge(item: VideoKnowledgeItem, expectedWorkspacePath?: string): Promise<void> {
    await this.mutate((index) => {
      if (!index.videos.some(video => video.videoId === item.videoId)) throw new Error('Video is not present in this workspace.')
      index.videoKnowledgeItems.push(item)
    }, expectedWorkspacePath)
  }

  async listVideoKnowledge(videoId: string): Promise<VideoKnowledgeItem[]> {
    return (await this.readIndex()).videoKnowledgeItems
      .filter((item) => item.videoId === videoId)
      .sort((a, b) => a.timestampSeconds - b.timestampSeconds || a.createdAt.localeCompare(b.createdAt))
  }

  async getVideoKnowledge(id: string): Promise<VideoKnowledgeItem> {
    const item = (await this.readIndex()).videoKnowledgeItems.find((entry) => entry.id === id)
    if (!item) throw new Error('The selected video knowledge item no longer exists.')
    return item
  }

  /** Apply field edits against the latest record inside the workspace write
   * queue. Callers pin their original workspace before doing asynchronous work. */
  async updateVideoKnowledge(id: string, update: (current: Readonly<VideoKnowledgeItem>) => VideoKnowledgeItem, expectedWorkspacePath?: string): Promise<VideoKnowledgeItem> {
    let updated!: VideoKnowledgeItem
    await this.mutate((index) => {
      const position = index.videoKnowledgeItems.findIndex((entry) => entry.id === id)
      if (position < 0) throw new Error('The selected video knowledge item no longer exists.')
      updated = update(index.videoKnowledgeItems[position])
      index.videoKnowledgeItems[position] = updated
    }, expectedWorkspacePath)
    return updated
  }

  async upsertTranscriptSegments(videoId: string, segments: TranscriptSegment[], expectedWorkspacePath?: string): Promise<void> {
    await this.mutate((index) => {
      if (!index.videos.some(video => video.videoId === videoId)) throw new Error('Video is not present in this workspace.')
      index.transcriptSegments = [
        ...index.transcriptSegments.filter((segment) => segment.videoId !== videoId),
        ...segments
      ]
    }, expectedWorkspacePath)
  }

  async listTranscriptSegments(videoId: string, pinnedPath?: string): Promise<TranscriptSegment[]> {
    return (await this.readIndex(pinnedPath)).transcriptSegments
      .filter((segment) => segment.videoId === videoId)
      .sort((a, b) => a.startTimeSeconds - b.startTimeSeconds)
  }

  private async mutate(operation: (index: WorkspaceIndex) => void, expectedWorkspacePath?: string): Promise<void> {
    // Capture the destination before waiting for other writes. A later workspace
    // switch must never mix one workspace's index with another one's file path.
    const workspacePath = await this.requirePath()
    if (expectedWorkspacePath && workspacePath !== expectedWorkspacePath) throw new Error('The workspace changed while the request was running. Reopen the original workspace and retry.')
    await this.mutateAt(workspacePath, operation)
  }

  private async mutateAt(workspacePath: string, operation: (index: WorkspaceIndex) => void): Promise<void> {
    await this.enqueue(workspacePath, async () => {
      const index = await this.readIndexUnlocked(workspacePath)
      operation(index)
      index.updatedAt = new Date().toISOString()
      await this.writeIndex(workspacePath, index)
    })
  }

  private enqueue<T>(workspacePath: string, operation: () => Promise<T>): Promise<T> {
    return serializeFileOperation(workspacePath, operation)
  }

  private async requirePath(): Promise<string> {
    const workspacePath = await this.config.getWorkspacePath()
    if (!workspacePath) throw new Error('Choose a workspace folder before opening or saving documents.')
    return workspacePath
  }

  private indexPath(workspacePath: string): string {
    return join(workspacePath, '.knowex', 'index.json')
  }

  private async writeIndex(workspacePath: string, index: WorkspaceIndex): Promise<void> {
    const indexPath = this.indexPath(workspacePath)
    const temporaryPath = `${indexPath}.tmp`
    await writeFile(temporaryPath, `${JSON.stringify(index, null, 2)}\n`, 'utf8')
    await rename(temporaryPath, indexPath)
  }

  private migrateV1(index: WorkspaceIndexV1): WorkspaceIndex {
    if (!Array.isArray(index.documents) || !Array.isArray(index.regions)) {
      throw new Error('Unsupported workspace index format.')
    }
    return {
      ...index,
      version: 2,
      workspaceId: `ws_${crypto.randomUUID()}`,
      trash: Array.isArray(index.trash) ? index.trash : [],
      videos: Array.isArray(index.videos) ? index.videos : [],
      videoKnowledgeItems: Array.isArray(index.videoKnowledgeItems) ? index.videoKnowledgeItems : [],
      transcriptSegments: Array.isArray(index.transcriptSegments) ? index.transcriptSegments : []
    }
  }

  private withAdditiveDefaults(index: WorkspaceIndex): WorkspaceIndex {
    return {
      ...index,
      trash: Array.isArray(index.trash) ? index.trash : [],
      videos: Array.isArray(index.videos) ? index.videos : [],
      videoKnowledgeItems: Array.isArray(index.videoKnowledgeItems) ? index.videoKnowledgeItems : [],
      transcriptSegments: Array.isArray(index.transcriptSegments) ? index.transcriptSegments : []
    }
  }
}

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT'
}
