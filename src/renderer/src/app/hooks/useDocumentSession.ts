/** Document-session state and persistence workflows; UI intents may consume returned regions. */
import type { AIInferenceOptions } from '@shared/domain/ai-inference'
import { useRef, useState } from 'react'
import type { DocumentRecord, NormalizedRect, OpenDocumentResult, RegionRecord, TrashedRegionRecord, WorkspaceStatus } from '@shared/domain/models'
import { parseTags } from '../../features/annotations/note-discovery'
import type { RegionDraft, SaveRegionOptions } from '../../features/annotations/RegionPanel'
import type { ReaderTool } from '../../features/capture/CaptureOverlay'
import type { MarkupRequest } from '../../features/reader/PdfReader'
import { useI18n } from '../../i18n/I18nProvider'
import { readReadingResume } from '../reading-resume'
import type { ReadingResume } from '../reading-resume'
import { moveDocumentTab, closeDocumentTab, readDocumentTabs, saveDocumentTabs, type DocumentTabsState } from '../document-tabs'
import type { LocalFolderLocationInput } from '@shared/contracts/schemas/library-folders'
import type { AppNotice } from './useNotice'
import type { MemorySourceLocator } from '@shared/domain/memory'
// Both memory citations and comparison panes navigate by logical document evidence.
type DocumentSource = Pick<MemorySourceLocator, 'documentId' | 'regionId' | 'pageOrSlide'>

interface Options {
  /** Secondary readers/windows must not replace the primary tab restore record. */
  persistTabs?: boolean
  flash(kind: AppNotice['kind'], text: string): void
  showError(error: unknown): void
  onRestore(resume?: ReadingResume): void
}

export function useDocumentSession({ flash, showError, onRestore, persistTabs = true }: Options) {
  const { t } = useI18n()
  const [workspace, setWorkspace] = useState<WorkspaceStatus>({ path: null, ready: false })
  const [documents, setDocuments] = useState<DocumentRecord[]>([])
  const [current, setCurrent] = useState<OpenDocumentResult | null>(null)
  const currentRef = useRef(current)
  currentRef.current = current
  const [regions, setRegions] = useState<RegionRecord[]>([])
  const [trash, setTrash] = useState<TrashedRegionRecord[]>([])
  const [activeRegionId, setActiveRegionId] = useState<string>()
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [scale, setScale] = useState(1.15)
  const [activeTool, setActiveTool] = useState<ReaderTool>('none')
  const [busy, setBusy] = useState(false)
  const [tabs, setTabs] = useState<DocumentTabsState>({ ids: [] })
  const tabsRef = useRef(tabs)
  const navigation = useRef(0)
  const workspaceRef = useRef(workspace)
  workspaceRef.current = workspace
  const beforeLeave = useRef<(() => Promise<void>) | undefined>(undefined)
  const updateTabs = (next: DocumentTabsState, path = workspaceRef.current.path): void => {
    tabsRef.current = next
    setTabs(next)
    if (path && persistTabs) { try { saveDocumentTabs(localStorage, path, next) } catch (error) { showError(error) } }
  }

  const refreshRegions = async (): Promise<void> => {
    const document = currentRef.current
    if (!document) return
    const generation = navigation.current, ownerPath = workspaceRef.current.path
    const [active, deleted] = await Promise.all([window.knowex.region.list(document.document.id), window.knowex.region.listTrash(document.document.id)])
    if (generation !== navigation.current || ownerPath !== workspaceRef.current.path || currentRef.current?.document.id !== document.document.id) return
    setRegions(active)
    setTrash(deleted)
  }

  const applyResult = async (result: OpenDocumentResult, generation: number, source?: DocumentSource): Promise<boolean> => {
    const [hydratedRegions, trashedRegions] = await Promise.all([
      window.knowex.region.list(result.document.id),
      window.knowex.region.listTrash(result.document.id)
    ])
    const status = await window.knowex.workspace.get()
    if (generation !== navigation.current) return false
    if (!status.path || (result.workspacePath && result.workspacePath !== status.path) || status.path !== workspaceRef.current.path) throw new Error('Workspace changed while opening the document. / 打开文献期间工作区已切换。')
    const documents = await window.knowex.document.list()
    if (generation !== navigation.current) return false
    const saved = readReadingResume(localStorage, status.path, result.document.id)
    const sourceRegion = source?.regionId ? hydratedRegions.find(region => region.note.id === source.regionId) : undefined
    if (source?.regionId && !sourceRegion) throw new Error('来源批注已删除或移入回收站。 / The source annotation was deleted or moved to trash.')
    // An explicit source jump takes precedence over this document's last resume
    // state while preserving its zoom and the shared draft-flush workflow.
    const resume: ReadingResume | undefined = source ? {
      version: 1, documentId: result.document.id, page: sourceRegion?.asset.anchor.pageOrSlide ?? source.pageOrSlide ?? 1,
      scale: saved?.scale ?? 1.15, view: sourceRegion ? 'notes' : 'reader', activeRegionId: sourceRegion?.note.id
    } : saved
    setCurrent({ ...result, bytes: new Uint8Array(result.bytes) })
    setRegions(hydratedRegions)
    setTrash(trashedRegions)
    setActiveRegionId(hydratedRegions.some(region => region.note.id === resume?.activeRegionId) ? resume?.activeRegionId : undefined)
    setPage(resume?.page ?? 1)
    setScale(resume?.scale ?? 1.15)
    // Keep the restored page until PDF metadata can clamp it to the real page count.
    setTotalPages(resume?.page ?? 1)
    setActiveTool('none')
    setDocuments(documents)
    const ids = tabsRef.current.ids.includes(result.document.id) ? tabsRef.current.ids : [...tabsRef.current.ids, result.document.id]
    updateTabs({ ids, activeId: result.document.id }, status.path)
    onRestore(resume)
    return true
  }

  const navigate = async (open: () => Promise<OpenDocumentResult | null>, options?: { source: DocumentSource; throwOnError: true }): Promise<void> => {
    const generation = ++navigation.current
    setBusy(true)
    try {
      await beforeLeave.current?.()
      if (generation !== navigation.current) {
        if (options?.throwOnError) throw new Error('文献导航已改变，请重新打开来源。 / Navigation changed; retry opening this source.')
        return
      }
      const result = await open()
      const applied = result && generation === navigation.current ? await applyResult(result, generation, options?.source) : false
      if (!applied && options?.throwOnError) throw new Error('未能打开来源，请重试。 / The source could not be opened; retry.')
    } catch (error) {
      if (options?.throwOnError) throw error
      if (generation === navigation.current) showError(error)
    }
    finally { if (generation === navigation.current) setBusy(false) }
  }
  const loadResult = (result: OpenDocumentResult): Promise<void> => navigate(async () => result)

  const initialize = async (status: WorkspaceStatus, documents: DocumentRecord[], initialDocumentId?: string): Promise<void> => {
    workspaceRef.current = status
    setWorkspace(status)
    setDocuments(documents)
    const saved = status.path ? readDocumentTabs(localStorage, status.path, documents.map(document => document.id)) : undefined
    const legacy = status.path ? readReadingResume(localStorage, status.path) : undefined
    const next = initialDocumentId ? { ids: [initialDocumentId], activeId: initialDocumentId } : saved ?? (legacy && documents.some(document => document.id === legacy.documentId) ? { ids: [legacy.documentId], activeId: legacy.documentId } : { ids: [] })
    updateTabs(next, status.path)
    if (next.activeId) await navigate(() => window.knowex.document.openRecent(next.activeId!))
    else onRestore()
  }

  const chooseWorkspace = async (): Promise<void> => {
    try {
      await beforeLeave.current?.()
      ++navigation.current
      const status = await window.knowex.workspace.choose()
      if (status.path !== workspaceRef.current.path) {
        // A different workspace must never inherit this document's resume record.
        setCurrent(null)
        setRegions([])
        setTrash([])
        setActiveRegionId(undefined)
        await initialize(status, await window.knowex.document.list())
      }
      if (status.ready) flash('success', t('notice.workspaceReady'))
    } catch (error) { showError(error) }
  }

  const openLocal = (): Promise<void> => navigate(() => window.knowex.document.open())

  const openRecent = async (documentId: string): Promise<void> => {
    await navigate(() => window.knowex.document.openRecent(documentId))
  }
  const openSource = async (source: DocumentSource): Promise<void> => {
    const documentId = source.documentId
    if (!documentId) throw new Error('Document source is missing.')
    await navigate(() => window.knowex.document.openRecent(documentId), { source, throwOnError: true })
  }
  const moveTab = (id: string, targetId: string): void => {
    if (!busy) updateTabs(moveDocumentTab(tabsRef.current, id, targetId))
  }
  const selectTab = async (documentId: string): Promise<void> => {
    if (documentId === current?.document.id) { ++navigation.current; setBusy(false); return }
    await openRecent(documentId)
  }
  const openFolderDocument = (input: LocalFolderLocationInput): Promise<void> => navigate(() => window.knowex.folders.open(input))
  const reloadCurrent = (): Promise<void> => current ? navigate(() => window.knowex.document.openRecent(current.document.id)) : Promise.resolve()
  const closeTab = async (documentId: string): Promise<void> => {
    try {
      ++navigation.current
      setBusy(false)
      await beforeLeave.current?.()
      const next = closeDocumentTab(tabsRef.current, documentId)
      const activeClosed = tabsRef.current.activeId === documentId
      if (activeClosed) {
        setCurrent(null); setRegions([]); setTrash([]); setActiveRegionId(undefined); setBusy(false)
      }
      updateTabs(next)
      if (activeClosed && next.activeId) await navigate(() => window.knowex.document.openRecent(next.activeId!))
      else if (activeClosed) onRestore()
    } catch (error) { showError(error) }
  }

  const capture = async (pageNumber: number, rect: NormalizedRect, pngDataUrl: string): Promise<RegionRecord | undefined> => {
    if (!current) return
    setBusy(true)
    try {
      const region = await window.knowex.region.create({ documentId: current.document.id, pageOrSlide: pageNumber, rect, zoomAtCapture: scale, pngDataUrl })
      setRegions((value) => [...value, region])
      setActiveRegionId(region.note.id)
      setActiveTool('none')
      flash('success', t('notice.captureSaved', { page: pageNumber }))
      return region
    } catch (error) { showError(error) } finally { setBusy(false) }
  }

  const createMarkup = async (input: MarkupRequest, openEditor = false): Promise<RegionRecord | undefined> => {
    if (!current) return
    const lockedMarkup = activeTool === input.kind
    setBusy(true)
    try {
      const region = await window.knowex.region.createMarkup({ ...input, documentId: current.document.id, pageOrSlide: input.page, zoomAtCapture: scale })
      setRegions((value) => [...value, region])
      setPage(input.page)
      if ((input.kind === 'note' && !lockedMarkup) || openEditor) setActiveRegionId(region.note.id)
      if (input.kind === 'note') setActiveTool('none')
      flash('success', input.kind === 'highlight' ? t('notice.highlightCreated') : input.kind === 'underline' ? t('notice.underlineCreated') : t('notice.noteCreated'))
      return region
    } catch (error) { showError(error) } finally { setBusy(false) }
  }

  // Serialize mutations so a delayed autosave cannot overwrite a newer AI turn.
  const pendingSave = useRef<Promise<void>>(Promise.resolve())
  const saveRegion = async (region: RegionRecord, draft: RegionDraft, options: SaveRegionOptions = {}): Promise<void> => {
    const ownerPath = current?.workspacePath ?? workspace.path
    if (!options.silent) setBusy(true)
    const operation = pendingSave.current.catch(() => undefined).then(async () => {
      if (!ownerPath || (await window.knowex.workspace.get()).path !== ownerPath) throw new Error('Workspace changed before the note could be saved. / 工作区已切换，笔记未写入其他工作区。')
      const updated = await window.knowex.region.update({
        regionId: region.note.id,
        title: draft.title,
        annotation: draft.annotation,
        tags: parseTags(draft.tags),
        color: draft.color,
        conversation: draft.conversation
      })
      setRegions((value) => value.map((item) => item.note.id === updated.note.id ? updated : item))
      if (options.closeEditor !== false) setActiveRegionId(undefined)
      if (!options.silent) flash('success', t('notice.noteSaved'))
    })
    pendingSave.current = operation
    try { await operation } catch (error) { showError(error); throw error } finally { if (!options.silent) setBusy(false) }
  }

  const deleteRegion = async (region: RegionRecord): Promise<boolean> => {
    const ownerPath = workspaceRef.current.path
    const generation = navigation.current
    setBusy(true)
    try {
      // The trash snapshot must contain the latest editor draft and queued AI
      // history. The same flush is used by document/workspace navigation.
      await beforeLeave.current?.()
      await pendingSave.current
      if (!ownerPath || (await window.knowex.workspace.get()).path !== ownerPath) throw new Error('Workspace changed before deletion. / 工作区已切换，请返回原项目重试。')
      await window.knowex.region.delete(region.note.id)
      if (generation !== navigation.current || ownerPath !== workspaceRef.current.path) return true
      const deleted = current ? await window.knowex.region.listTrash(current.document.id) : []
      if (generation !== navigation.current || ownerPath !== workspaceRef.current.path) return true
      setRegions((value) => value.filter((item) => item.note.id !== region.note.id))
      setTrash(deleted)
      setActiveRegionId(undefined)
      flash('success', t('notice.regionDeleted'))
      return true
    } catch (error) { showError(error); return false } finally { if (generation === navigation.current) setBusy(false) }
  }

  const restoreRegion = async (entry: TrashedRegionRecord): Promise<boolean> => {
    const ownerPath = workspaceRef.current.path
    const generation = navigation.current
    setBusy(true)
    try {
      const restored = await window.knowex.region.restore(entry.region.note.id)
      if (generation !== navigation.current || ownerPath !== workspaceRef.current.path) return true
      setTrash((value) => value.filter((item) => item.region.note.id !== restored.note.id))
      setRegions((value) => [...value.filter(item => item.note.id !== restored.note.id), restored].sort((a, b) => a.asset.createdAt.localeCompare(b.asset.createdAt)))
      setActiveRegionId(restored.note.id)
      return true
    } catch (error) { showError(error); return false } finally { if (generation === navigation.current) setBusy(false) }
  }

  const purgeRegion = async (entry: TrashedRegionRecord): Promise<void> => {
    const ownerPath = workspaceRef.current.path
    const generation = navigation.current
    setBusy(true)
    try {
      await window.knowex.region.purge(entry.region.note.id)
      if (generation !== navigation.current || ownerPath !== workspaceRef.current.path) return
      setTrash((value) => value.filter((item) => item.region.note.id !== entry.region.note.id))
    } catch (error) {
      showError(error)
      if (generation === navigation.current && ownerPath === workspaceRef.current.path) await refreshRegions().catch(showError)
    } finally { if (generation === navigation.current) setBusy(false) }
  }

  const selectRegion = (region: RegionRecord): void => {
    setActiveRegionId(region.note.id)
    setPage(region.asset.anchor.pageOrSlide)
  }

  const askAI = async (region: RegionRecord, question: string, history: RegionRecord['note']['conversation'], annotationContext: string, includeRegionImage: boolean, imageDataUrls: string[], requestId: string, inference?: AIInferenceOptions): Promise<string> => {
    try {
      const result = await window.knowex.ai.ask({ requestId, inference, regionId: region.note.id, question, annotationContext, includeRegionImage, imageDataUrls, history: history.map(({ role, content }) => ({ role, content })) })
      return result.answer
    } catch (error) {
      showError(error)
      throw error
    }
  }

  const cancelAI = async (requestId: string): Promise<void> => {
    try { await window.knowex.ai.cancel(requestId) }
    catch (error) { showError(error) }
  }

  return {
    tabs, initialize, closeTab, selectTab, moveTab, openFolderDocument, reloadCurrent, beforeLeave,
    workspace, setWorkspace, documents, setDocuments, current, regions, trash, activeRegionId, setActiveRegionId,
    page, setPage, totalPages, setTotalPages, scale, setScale, activeTool, setActiveTool, busy, setBusy,
    loadResult, refreshRegions, chooseWorkspace, openLocal, openRecent, openSource, capture, createMarkup, saveRegion, deleteRegion, restoreRegion, purgeRegion, selectRegion, askAI, cancelAI
  }
}
