/** Root renderer composition; feature behavior stays in dedicated hooks and feature modules.
 * Workspace-scoped sibling dialogs need distinct keys to avoid orphaned overlays.
 * Evidence selection persists in notes, but page outlines are shown only there.
 * Startup gates interaction until initialization settles; onboarding follows it. */
import { AI_SETTINGS_CHANGED } from '../features/ai/useAIInference'
import { BookOpen, Bot, Brain, CheckCircle2, FileText, FolderOpen, Scan, Settings, TriangleAlert, Video as VideoIcon, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { AIProviderPresetPublic, AISettingsPublic, AppSettingsPublic, RegionRecord, ZoteroWebSettingsPublic } from '@shared/domain/models'
import { WindowControls } from '../components/WindowControls'
import { DocumentComparison } from '../components/DocumentComparison'
import { ComparisonReader } from '../features/reader/ComparisonReader'
import { LibraryFolders } from '../features/library/LibraryFolders'
import { ApplicationMenu } from '../components/ApplicationMenu'
import { saveReadingResume } from './reading-resume'
import { ResearchWorkspace, type WorkspaceView } from '../components/ResearchWorkspace'
import { RegionPanel } from '../features/annotations/RegionPanel'
import { DeleteAnnotationDialog } from '../features/annotations/DeleteAnnotationDialog'
import { LibraryPanel } from '../features/library/LibraryPanel'
import { LocalFolderTree } from '../features/library/LocalFolderTree'
import { DocumentTabs } from '../features/library/DocumentTabs'
import { ZoteroDialog } from '../features/library/ZoteroDialog'
import { ZoteroSyncDialog } from '../features/library/ZoteroSyncDialog'
import { OnboardingDialog } from '../features/onboarding/OnboardingDialog'
import { PdfReader } from '../features/reader/PdfReader'
import { SettingsDialog, type SettingsSection } from '../features/settings/SettingsDialog'
import { appearanceTokens } from '../features/settings/appearance-tokens'
import { StoragePathsDialog } from '../features/workspace/StoragePathsDialog'
import { TrashDialog } from '../features/workspace/TrashDialog'
import { ExaResearchDialog } from '../features/exa/ExaResearchDialog'
import { MemoryCenterDialog } from '../features/memory/MemoryCenterDialog'
import { SkillsDialog } from '../features/skills/SkillsDialog'
import { MEMORY_TEXT } from '../features/memory/memory-text'
import { VideoContextPanel } from '../features/video/VideoContextPanel'
import { VideoLibraryPanel } from '../features/video/VideoLibraryPanel'
import { VideoViewer } from '../features/video/VideoViewer'
import type { TransientChatImage } from '../features/chat/AnnotationChat'
import type { AnnotationToolRequest, PersistentEvidenceTool } from '../features/research/evidence-workflow'
import { useI18n } from '../i18n/I18nProvider'
import { useDocumentSession } from './hooks/useDocumentSession'
import { useMemory } from './hooks/useMemory'
import { useNotice } from './hooks/useNotice'
import { useVideoSession } from './hooks/useVideoSession'
import { useZoteroIntegration } from './hooks/useZoteroIntegration'
import { StartupSplash } from '../features/startup/StartupSplash'
import { useStartupTransition } from '../features/startup/useStartupTransition'

const DEFAULT_AI: AISettingsPublic = { connections: [] }
const DEFAULT_PROVIDER_PRESETS: AIProviderPresetPublic[] = []
const DEFAULT_ZOTERO_WEB: ZoteroWebSettingsPublic = { configured: false, userId: '' }
const DEFAULT_APP_SETTINGS: AppSettingsPublic = { captureShortcut: 'CommandOrControl+Alt+K', cleanupTempOnExit: true, zoteroAutoSync: true, confirmAnnotationDelete: true }
type ContentMode = 'documents' | 'video'

export function App(): React.JSX.Element {
  const { t, language } = useI18n()
  const memoryText = MEMORY_TEXT[language]
  const { notice, flash, showError, dismiss } = useNotice()
  const [launchDocument] = useState(() => new URLSearchParams(window.location.search).get('document') ?? undefined)
  const [comparisonId, setComparisonId] = useState<string>()
  const resumeInitialized = useRef(false)
  const resumeSaveFailed = useRef(false)
  const restoringSelection = useRef(false)
  const [view, setView] = useState<WorkspaceView>('reader')
  const [navigationHost, setNavigationHost] = useState<HTMLDivElement | null>(null)
  const [researchView, setResearchView] = useState<WorkspaceView>('notes')
  useEffect(() => { if (['notes', 'ask', 'search'].includes(view)) setResearchView(view) }, [view])
  const setRightOpen = (value: boolean | ((open: boolean) => boolean)): void => { setView(current => (typeof value === 'function' ? value(['notes', 'ask', 'search'].includes(current)) : value) ? 'notes' : 'reader') }
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('general')
  const [exaOpen, setExaOpen] = useState(false)
  const [memoryOpen, setMemoryOpen] = useState(false)
  const [skillsOpen, setSkillsOpen] = useState(false)
  const [contentMode, setContentMode] = useState<ContentMode>('documents')
  const [annotationToolRequest, setAnnotationToolRequest] = useState<AnnotationToolRequest>()
  const [storagePathsOpen, setStoragePathsOpen] = useState(false)
  const [trashDialogOpen, setTrashDialogOpen] = useState(false)
  const [onboardingOpen, setOnboardingOpen] = useState(false)
  const [documentImages, setDocumentImages] = useState<Record<string, TransientChatImage[]>>({})
  const [deleteCandidate, setDeleteCandidate] = useState<RegionRecord>()
  const [aiSettings, setAISettings] = useState(DEFAULT_AI)
  const [providerPresets, setProviderPresets] = useState(DEFAULT_PROVIDER_PRESETS)
  const [zoteroWebSettings, setZoteroWebSettings] = useState(DEFAULT_ZOTERO_WEB)
  const [appSettings, setAppSettings] = useState(DEFAULT_APP_SETTINGS)
  const [startupReady, setStartupReady] = useState(false)
  const startupPhase = useStartupTransition(startupReady)
  const startupVisible = startupPhase !== 'complete'
  const session = useDocumentSession({ flash, showError, persistTabs: !launchDocument, onRestore: resume => { restoringSelection.current = Boolean(resume?.activeRegionId); setView(resume?.view ?? 'reader') } })
  const imageScope = `${session.workspace.path ?? ''}:${session.current?.document.id ?? ''}`
  const transientImages = documentImages[imageScope] ?? []
  const setTransientImages = (update: (images: TransientChatImage[]) => TransientChatImage[]): void => { setDocumentImages(current => ({ ...current, [imageScope]: update(current[imageScope] ?? []) })) }
  const memory = useMemory(session.workspace.path)
  const video = useVideoSession({ workspacePath: session.workspace.path, flash, showError })
  const zotero = useZoteroIntegration({ webSettings: zoteroWebSettings, loadResult: session.loadResult, flash, autoSync: appSettings.zoteroAutoSync })
  const activeAIConnection = aiSettings.connections.find((connection) => connection.active) ?? aiSettings.connections[0]
  const activeRegion = session.regions.find((region) => region.note.id === session.activeRegionId)
  // Exa treats selected paper text as evidence context, never as if it were the user's instruction.
  const exaInitialContext = contentMode === 'documents' ? activeRegion?.asset.selectedText : undefined
  const exaInitialInstruction = contentMode === 'documents' ? activeRegion?.note.title || activeRegion?.note.annotation : undefined

  const openSettings = (section: typeof settingsSection = 'general'): void => {
    setSettingsSection(section)
    setSettingsOpen(true)
  }

  const showZoteroInDocuments = (): void => {
    setContentMode('documents')
    zotero.show()
  }

  const openLocalOrChooseWorkspace = (): void => {
    setContentMode('documents')
    if (session.workspace.ready) void session.openLocal()
    else void session.chooseWorkspace()
  }

  useEffect(() => {
    let cancelled = false
    // Apply appearance independently of slow document restoration so the splash
    // uses the saved palette while the remaining initialization is still pending.
    const preferences = window.knowex.preferences.get().then(value => {
      if (!cancelled) setAppSettings(value)
      return value
    })
    void Promise.all([
      window.knowex.workspace.get(),
      window.knowex.document.list(),
      window.knowex.ai.getSettings(),
      window.knowex.ai.getProviderPresets(),
      window.knowex.zotero.getSettings(),
      preferences,
      window.knowex.onboarding.get()
    ]).then(async ([workspace, documents, ai, presets, zoteroSettings, preferences, onboarding]) => {
      if (cancelled) return
      setAISettings(ai)
      setProviderPresets(presets)
      setZoteroWebSettings(zoteroSettings)
      setAppSettings(preferences)
      setOnboardingOpen(!onboarding.completed)
      await session.initialize(workspace, documents, launchDocument)
      if (!cancelled) resumeInitialized.current = true
    }).catch(error => { if (!cancelled) { resumeInitialized.current = true; showError(error) } })
      .finally(() => { if (!cancelled) setStartupReady(true) })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (!resumeInitialized.current || !session.workspace.path || !session.current || contentMode !== 'documents') return
    try {
      saveReadingResume(localStorage, session.workspace.path, { version: 1, documentId: session.current.document.id, page: session.page, scale: session.scale, view, activeRegionId: session.activeRegionId }, !launchDocument)
    } catch (error) {
      if (!resumeSaveFailed.current) { resumeSaveFailed.current = true; showError(error) }
    }
  }, [session.workspace.path, session.current?.document.id, session.page, session.scale, session.activeRegionId, view, contentMode])

  useEffect(() => {
    if (restoringSelection.current) { restoringSelection.current = false; return }
    if (session.activeRegionId) setView(current => current === 'reader' || current === 'library' ? 'notes' : current)
  }, [session.activeRegionId, session.current?.document.id])

  useEffect(() => window.knowex.clipboard.onImage((dataUrl) => {
    setTransientImages((current) => {
      if (current.some((image) => image.dataUrl === dataUrl)) return current
      if (current.length >= 10) {
        window.setTimeout(() => flash('error', t('notice.screenshotLimit')), 0)
        return current
      }
      window.setTimeout(() => flash('success', t('notice.systemScreenshotAdded', { count: current.length + 1 })), 0)
      return [...current, { id: crypto.randomUUID(), dataUrl }]
    })
  }), [flash, t, imageScope])

  const finishOnboarding = async (): Promise<void> => {
    await window.knowex.onboarding.complete()
    setOnboardingOpen(false)
  }

  const exportCurrentToZotero = async (): Promise<void> => {
    if (!session.current || session.current.document.source !== 'zotero' || contentMode !== 'documents') {
      flash('error', language === 'en-US' ? 'Open a Zotero document before exporting its notes.' : '请先打开 Zotero 文献，再导出其笔记。')
      return
    }
    if (!zoteroWebSettings.configured) {
      openSettings('zotero')
      flash('error', t('zotero.exportNeedsKey'))
      return
    }
    if (!window.confirm(t('zotero.exportConfirm'))) return
    session.setBusy(true)
    try {
      const count = await window.knowex.zotero.export(session.current.document.id)
      flash('success', t('notice.zoteroExportDone', { count }))
    } catch (error) { showError(error) } finally { session.setBusy(false) }
  }

  const requestDelete = (region: RegionRecord): void => {
    if (appSettings.confirmAnnotationDelete) setDeleteCandidate(region)
    else void session.deleteRegion(region)
  }

  const openAnnotationTool = (region: RegionRecord | undefined, tool: PersistentEvidenceTool): void => {
    if (!region) return
    setAnnotationToolRequest({
      requestId: crypto.randomUUID(),
      regionId: region.note.id,
      tool
    })
    setView(tool === 'exa' ? 'search' : 'ask')
  }

  const confirmDelete = async (doNotAskAgain: boolean): Promise<void> => {
    const region = deleteCandidate
    if (!region) return
    if (!await session.deleteRegion(region)) return
    setDeleteCandidate(undefined)
    if (doNotAskAgain) {
      try {
        const saved = await window.knowex.preferences.save({ ...appSettings, confirmAnnotationDelete: false })
        setAppSettings(saved)
      } catch (error) { showError(error) }
    }
  }

  useEffect(() => { setDeleteCandidate(undefined) }, [session.workspace.path, session.current?.document.id])

  useEffect(() => window.knowex.menu.onCommand((command) => {
    if (startupVisible) return
    if (command === 'close-document' && contentMode === 'documents' && session.tabs.activeId) void session.closeTab(session.tabs.activeId)
    if ((command === 'next-document' || command === 'previous-document') && contentMode === 'documents' && session.tabs.ids.length) {
      const index = session.tabs.ids.indexOf(session.tabs.activeId ?? '')
      const next = (index + (command === 'next-document' ? 1 : -1) + session.tabs.ids.length) % session.tabs.ids.length
      void session.openRecent(session.tabs.ids[next])
    }
    if (command === 'open-file') openLocalOrChooseWorkspace()
    if (command === 'open-zotero') showZoteroInDocuments()
    if (command === 'open-exa') setExaOpen(true)
    if (command === 'export-zotero') void exportCurrentToZotero()
    if (command === 'choose-workspace') void session.chooseWorkspace()
    if (command === 'capture-region' && contentMode === 'documents' && session.current && !session.busy) {
      session.setActiveTool((value) => value === 'capture' ? 'none' : 'capture')
    }
    if (command === 'highlight-text' && contentMode === 'documents' && session.current && !session.busy) session.setActiveTool((value) => value === 'highlight' ? 'none' : 'highlight')
    if (command === 'add-page-note' && contentMode === 'documents' && session.current && !session.busy) session.setActiveTool((value) => value === 'note' ? 'none' : 'note')
    if (command === 'show-storage-paths') setStoragePathsOpen(true)
    if (command === 'show-trash') setTrashDialogOpen(true)
    if (command === 'show-memory-center') setMemoryOpen(true)
    if (command === 'show-skills') setSkillsOpen(true)
    if (command === 'settings') openSettings()
    if (command === 'show-onboarding') setOnboardingOpen(true)
    if (command === 'show-user-guide') openSettings('help')
    if (command === 'previous-page' && contentMode === 'documents') session.setPage((value) => Math.max(1, value - 1))
    if (command === 'next-page' && contentMode === 'documents') session.setPage((value) => Math.min(session.totalPages, value + 1))
    if (command === 'toggle-right-sidebar') setRightOpen((value) => !value)
  }), [contentMode, session.current, session.busy, session.totalPages, session.tabs, zoteroWebSettings.configured, language, startupVisible])

  // Reuse the guarded source-navigation workflow before opening the secondary note editor.
  const activateComparison = async (id: string, regionId?: string, tool?: PersistentEvidenceTool, remove?: boolean): Promise<void> => {
    try {
      const previous = session.current?.document.id
      await session.openSource({ documentId: id, regionId })
      setComparisonId(previous && previous !== id ? previous : undefined)
      const region = regionId ? (await window.knowex.region.list(id)).find(item => item.note.id === regionId) : undefined
      if (region && remove) setDeleteCandidate(region)
      else if (region && tool) openAnnotationTool(region, tool)
    } catch (error) { showError(error) }
  }
  const compareDocument = (id: string): void => {
    // Drag payloads are IDs from this workspace, not arbitrary files or URLs.
    if (session.busy || !session.documents.some(document => document.id === id)) return
    if (!session.current) { void session.selectTab(id); return }
    if (id === session.current?.document.id) {
      const other = session.tabs.ids.find(value => value !== id)
      if (!other) { flash('error', language === 'en-US' ? 'Open another document first.' : '请先打开另一篇文献。'); return }
      setComparisonId(other)
    } else setComparisonId(id)
    setView('reader')
  }
  const detachDocument = async (id: string, onlyIfOutside?: boolean): Promise<void> => {
    try {
      await session.beforeLeave.current?.()
      if (await window.knowex.window.openDocument(id, onlyIfOutside)) {
        if (comparisonId === id) setComparisonId(undefined)
        await session.closeTab(id)
      }
    } catch (error) { showError(error) }
  }
  useEffect(() => { setComparisonId(undefined) }, [session.workspace.path])

  const documentCenter = session.current ? (
    <PdfReader
      autoFitWidth={Boolean(comparisonId && comparisonId !== session.current.document.id)}
      onRetry={() => { void session.reloadCurrent() }}
      preferenceScope={`${session.workspace.path}:${session.current.document.id}`}
      key={`${session.workspace.path}:${session.current.document.id}`}
      bytes={session.current.bytes}
      page={Math.min(session.page, session.totalPages)}
      scale={session.scale}
      tool={session.activeTool}
      regions={session.regions}
      activeRegionId={view === 'notes' ? session.activeRegionId : undefined}
      onPageChange={(value) => session.setPage(Math.max(1, Math.min(session.totalPages, value)))}
      onScaleChange={session.setScale}
      onToolChange={session.setActiveTool}
      onReady={(count) => { session.setTotalPages(count); session.setPage((value) => Math.min(value, count)) }}
      onCapture={(page, rect, data, tool) => { void session.capture(page, rect, data).then((region) => { if (tool) openAnnotationTool(region, tool) }) }}
      onCreateMarkup={(input, tool) => { void session.createMarkup(input, Boolean(tool)).then((region) => { if (tool) openAnnotationTool(region, tool) }) }}
      // Opening the same evidence again must also reveal its editor; an unchanged
      // active id does not retrigger the selection effect after returning to source.
      onRegionClick={(id) => { session.setActiveRegionId(id); setView('notes') }}
      onClearRegionSelection={() => session.setActiveRegionId(undefined)}
      onDeleteRegion={(id) => {
        const region = session.regions.find((item) => item.note.id === id)
        if (region) requestDelete(region)
      }}
    />
  ) : (
    <div className="welcome">
      <h1>{session.workspace.ready ? t('welcome.title') : t('welcome.workspaceTitle')}</h1>
      <p>{session.workspace.ready ? t('welcome.body') : t('welcome.workspaceBody')}</p>
      <div className="welcome-actions">
        {session.workspace.ready
          ? <><button type="button" className="button primary large" onClick={() => void session.openLocal()}><FolderOpen size={17} />{t('welcome.open')}</button><button type="button" className="button large" onClick={zotero.show}><BookOpen size={17} />Zotero</button></>
          : <button type="button" className="button primary large" onClick={() => void session.chooseWorkspace()}><FolderOpen size={17} />{t('app.chooseWorkspace')}</button>}
      </div>
    </div>
  )

  const documentRight = <RegionPanel key={session.workspace.path ?? 'none'} beforeLeave={session.beforeLeave} draftScope={session.workspace.path ?? ''} onConfigureAI={() => openSettings('ai')} aiLabel={activeAIConnection ? `${activeAIConnection.name} / ${activeAIConnection.model ?? activeAIConnection.transport}` : undefined} section={researchView === 'ask' ? 'ai' : researchView === 'search' ? 'exa' : 'notes'} onReturnSource={() => setView('reader')} regions={session.regions} trash={session.trash} transientImages={transientImages} activeRegionId={session.activeRegionId} toolRequest={annotationToolRequest} busy={session.busy} memoryEnabled={memory.settings.enabled} aiTransport={activeAIConnection?.transport} onSelect={session.selectRegion} onCloseEditor={() => session.setActiveRegionId(undefined)} onConfigureExa={() => openSettings('exa')} onSave={session.saveRegion} onDelete={async (region) => requestDelete(region)} onRestore={session.restoreRegion} onPurge={session.purgeRegion} onRemoveTransientImage={(id) => setTransientImages((value) => value.filter((image) => image.id !== id))} onAsk={session.askAI} onCancelAsk={session.cancelAI} onMemoryChanged={() => void memory.refresh()} onMemoryError={showError} />

  const videoCenter = <VideoViewer video={video.current} seekRequest={video.seekRequest} timestampSeconds={video.timestampSeconds} roi={video.roi} capturedFrame={video.capturedFrame} busy={video.busy} onTimestampChange={video.setTimestampSeconds} onPersistTimestamp={(seconds) => video.updatePosition(seconds)} onRoiChange={(roi) => void video.updatePosition(video.timestampSeconds, roi, !roi)} onCapture={video.captureFrame} />
  const videoRight = <VideoContextPanel key={session.workspace.path ?? 'none'} recordDrafts={video.recordDrafts} onKnowledgeDraft={video.setKnowledgeDraft} ocrText={video.ocrText} onOcrText={video.setOcrText} onConfigureAI={() => openSettings('ai')} section={researchView === 'ask' ? 'chat' : researchView === 'notes' ? 'records' : 'context'} video={video.current} timestampSeconds={video.timestampSeconds} transcript={video.transcript} capturedFrame={video.capturedFrame} knowledge={video.knowledge} busy={video.busy} aiTransport={activeAIConnection?.transport} onAsk={video.ask} onStartAgentAsk={video.startAgentAsk} onUpdateKnowledge={video.updateKnowledge} onJump={video.jump} />

  return (
    <div className="app-frame" data-starting={startupPhase === 'loading'} style={appearanceTokens(appSettings.appearance)}>
      <StartupSplash phase={startupPhase} language={language} />
    <div className="app-shell" inert={startupVisible} aria-hidden={startupVisible || undefined}>
      <div className="application-header">
      <header className="titlebar">
        <div className="brand"><div className="brand-mark">K</div><strong>Knowex</strong></div>
        {contentMode === 'documents' && <DocumentTabs documents={session.tabs.ids.map(id => session.documents.find(document => document.id === id)).filter((document): document is NonNullable<typeof document> => Boolean(document))} activeId={session.tabs.activeId} busy={session.busy} onSelect={id => { if (comparisonId === id) setComparisonId(session.current?.document.id); void session.selectTab(id) }} onClose={id => { if (comparisonId === id) setComparisonId(undefined); void session.closeTab(id) }} onCompare={compareDocument} onMove={session.moveTab} onDetach={(id, outside) => void detachDocument(id, outside)} />}
        <div className="titlebar-drag-space" /><WindowControls onError={showError} />
      </header>
      <header className="topbar">
        <ApplicationMenu onError={showError} />
        <div className="toolbar">
          <div className="mode-switch" role="tablist" aria-label={t('app.workMode')}>
            <button type="button" role="tab" aria-selected={contentMode === 'documents'} className={contentMode === 'documents' ? 'active' : ''} onClick={() => setContentMode('documents')}><FileText size={14} />{t('app.documentsMode')}</button>
            <button type="button" role="tab" aria-selected={contentMode === 'video'} className={contentMode === 'video' ? 'active' : ''} onClick={() => setContentMode('video')}><VideoIcon size={14} />{t('app.videoMode')}</button>
          </div>
        </div>
        <div className="topbar-spacer" />
        <button type="button" className={`workspace-pill ${session.workspace.ready ? 'ready' : ''}`} onClick={() => void session.chooseWorkspace()} title={session.workspace.path ?? t('app.chooseWorkspace')}>
          {session.workspace.ready ? <CheckCircle2 size={15} /> : <TriangleAlert size={15} />}
          <span>{session.workspace.path ? session.workspace.path.split(/[\\/]/).at(-1) : t('app.chooseWorkspace')}</span>
        </button>
        <button type="button" className={`button memory-entry ${memory.status.status}`} title={t('app.memoryCenter')} onClick={() => setMemoryOpen(true)}><Brain size={18} />{language === 'en-US' ? 'Memory' : '记忆'}</button>
        <button type="button" className="icon-button" title={t('app.settings')} onClick={() => openSettings()}><Settings size={18} /></button>
      </header>
      <div className="topbar-navigation" ref={setNavigationHost} />
      </div>

      <ResearchWorkspace
        view={view} onView={setView} appearance={appearanceTokens(appSettings.appearance)}
        captureActive={contentMode === 'documents' && session.activeTool === 'capture'}
        navigationHost={navigationHost}
        navigationActions={<>
          <button type="button" className="button" onClick={openLocalOrChooseWorkspace} disabled={session.busy}><FolderOpen size={16} />{session.workspace.ready ? t('app.openFile') : t('app.chooseWorkspace')}</button>
          {contentMode === 'documents' && <button type="button" className={`button capture-button ${session.activeTool === 'capture' ? 'active' : ''}`} disabled={!session.current || session.busy} onClick={() => session.setActiveTool((value) => value === 'capture' ? 'none' : 'capture')}><Scan size={16} />{session.activeTool === 'capture' ? t('app.cancelCapture') : t('app.capture')}</button>}
        </>}
        title={contentMode === 'documents' ? session.current?.document.title ?? '' : video.current?.title ?? video.current?.videoId ?? ''}
        library={contentMode === 'documents' ? <LibraryPanel folders={<><LibraryFolders key={`collections:${session.workspace.path}`} documents={session.documents} onOpen={id => void session.openRecent(id)} /><LocalFolderTree key={session.workspace.path ?? 'none'} workspacePath={session.workspace.path} onOpen={input => { void session.openFolderDocument(input) }} onError={showError} /></>} documents={session.documents} zoteroAttachments={zotero.attachments} activeDocumentId={session.current?.document.id} onOpen={(id) => { setContentMode('documents'); void session.openRecent(id) }} onOpenZotero={showZoteroInDocuments} onOpenZoteroAttachment={(attachment) => { setContentMode('documents'); void zotero.prepare(attachment) }} onConfigureZoteroAttachment={(attachment) => void zotero.configure(attachment)} /> : <VideoLibraryPanel videos={video.videos} activeVideoId={video.current?.videoId} busy={video.busy} onOpen={(...args) => { setView('reader'); return video.open(...args) }} onOpenLocal={() => { setView('reader'); return video.openLocal() }} onOpenRecent={(...args) => { setView('reader'); return video.openRecent(...args) }} />}
        reader={contentMode === 'documents' ? <DocumentComparison primary={documentCenter} secondary={comparisonId && comparisonId !== session.current?.document.id ? <ComparisonReader key={`${session.workspace.path}:${comparisonId}`} documentId={comparisonId} onActivate={(...args) => void activateComparison(...args)} onError={showError} onNotice={flash} /> : undefined} title={session.documents.find(doc => doc.id === comparisonId)?.title} onCompare={compareDocument} onClose={() => setComparisonId(undefined)} onDetach={() => { if (comparisonId) void detachDocument(comparisonId) }} /> : videoCenter}
        research={contentMode === 'documents' ? documentRight : videoRight}
      />

      <footer className="statusbar">
        <span>{contentMode === 'documents' ? (session.current ? `${session.current.document.title} · ${Math.min(session.page, session.totalPages)}/${session.totalPages}` : t('app.noDocument')) : (video.current ? `${video.current.title ?? video.current.videoId} · ${video.timestampSeconds}s` : t('app.noVideo'))}</span>
        <span className="status-spacer" /><span>{session.workspace.ready ? t('app.localReady') : t('app.workspaceRequired')}</span><span className="status-dot" />
        <span><Bot size={12} /> {activeAIConnection?.configured ? `${activeAIConnection.name} · ${activeAIConnection.model ?? ''}` : t('app.aiNotConfigured')}</span>
        <span className={`memory-entry ${memory.status.status}`}><Brain size={12} /> {memoryText[memory.status.status]}</span>
      </footer>

      {notice && <div className={`toast ${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'} aria-atomic="true">
        {notice.kind === 'error' ? <TriangleAlert size={17} aria-hidden="true" /> : <CheckCircle2 size={17} aria-hidden="true" />}
        <span>{notice.text}</span>
        <button type="button" className="icon-button" aria-label={language === 'en-US' ? 'Dismiss notification' : '关闭通知'} onClick={dismiss}><X size={16} /></button>
      </div>}
      <ZoteroSyncDialog suspended={settingsOpen} attachment={zotero.pendingAttachment} webConfigured={zotero.webConfigured} loading={zotero.loading} initialOptions={zotero.pendingOptions} preferenceScope={zotero.preferenceScope} onCancel={() => zotero.setPendingAttachment(undefined)} onConfigure={() => openSettings('zotero')} onConfirm={(options) => { setContentMode('documents'); void zotero.open(options) }} />
      <SettingsDialog open={settingsOpen} initialSection={settingsSection} settings={aiSettings} providerPresets={providerPresets} memorySettings={memory.settings} zoteroSettings={zoteroWebSettings} appSettings={appSettings} onClose={() => setSettingsOpen(false)} onAISettingsChanged={(next) => { setAISettings(next); window.dispatchEvent(new Event(AI_SETTINGS_CHANGED)); flash('success', t('notice.settingsSaved')) }} onMemorySettingsChanged={() => { void memory.refresh(); flash('success', t('notice.settingsSaved')) }} onShowGettingStarted={() => { setSettingsOpen(false); setOnboardingOpen(true) }} onError={showError} onSaveApp={async (input) => { try { setAppSettings(await window.knowex.preferences.save(input)) } catch (error) { showError(error); throw error } }} onSaveZotero={async (input) => { try { setZoteroWebSettings(await window.knowex.zotero.saveSettings(input)) } catch (error) { showError(error); throw error } }} />
      <MemoryCenterDialog onRefresh={memory.refresh} key={`memory:${session.workspace.path ?? 'none'}`} open={memoryOpen} memory={memory} documentId={session.current?.document.id} onClose={() => setMemoryOpen(false)} onOpenSource={async source => { await session.openSource(source); setContentMode('documents'); setMemoryOpen(false) }} />
      <SkillsDialog key={`skills:${session.workspace.path ?? 'none'}`} open={skillsOpen} onClose={() => setSkillsOpen(false)} material={activeRegion ? [activeRegion.asset.selectedText, activeRegion.note.annotation].filter(Boolean).join('\n\n') : undefined} />
      <ExaResearchDialog open={exaOpen} initialContext={exaInitialContext} initialInstruction={exaInitialInstruction} documentTitle={session.current?.document.title} onClose={() => setExaOpen(false)} onConfigure={() => { setExaOpen(false); openSettings('exa') }} onConfigureAI={() => { setExaOpen(false); openSettings('ai') }} />
      <StoragePathsDialog open={storagePathsOpen} documentId={session.current?.document.id} onClose={() => setStoragePathsOpen(false)} onError={showError} />
      <TrashDialog key={`trash:${session.workspace.path ?? 'none'}`} open={trashDialogOpen} documents={session.documents} onClose={() => setTrashDialogOpen(false)} onChanged={async (documentId) => { if (session.current?.document.id === documentId) await session.refreshRegions() }} />
      <DeleteAnnotationDialog open={Boolean(deleteCandidate)} busy={session.busy} onCancel={() => setDeleteCandidate(undefined)} onConfirm={confirmDelete} />
      <ZoteroDialog open={zotero.dialogOpen} loading={zotero.loading} status={zotero.status} attachments={zotero.attachments} error={zotero.error} onClose={() => zotero.setDialogOpen(false)} onRefresh={() => void zotero.load()} onOpen={(attachment) => { setContentMode('documents'); void zotero.prepare(attachment) }} onConfigure={(attachment) => void zotero.configure(attachment)} />
      <OnboardingDialog open={onboardingOpen && !startupVisible} workspaceReady={session.workspace.ready} onChooseWorkspace={() => void session.chooseWorkspace()} onOpenDocument={openLocalOrChooseWorkspace} onOpenZotero={showZoteroInDocuments} onOpenVideo={() => setContentMode('video')} onOpenUserGuide={() => openSettings('help')} onFinish={finishOnboarding} />
    </div>
    </div>
  )
}
