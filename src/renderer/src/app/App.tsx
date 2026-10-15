/** Root renderer composition; feature behavior stays in dedicated hooks and feature modules. */
import { BookOpen, Bot, Brain, CheckCircle2, CloudUpload, FileText, FolderOpen, Scan, Search, Settings, TriangleAlert, Video as VideoIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { AIProviderPresetPublic, AISettingsPublic, AppSettingsPublic, RegionRecord, ZoteroWebSettingsPublic } from '@shared/domain/models'
import { ActionMenu } from '../components/ActionMenu'
import { readReadingResume, saveReadingResume } from './reading-resume'
import { ResearchWorkspace, type WorkspaceView } from '../components/ResearchWorkspace'
import { RegionPanel } from '../features/annotations/RegionPanel'
import { DeleteAnnotationDialog } from '../features/annotations/DeleteAnnotationDialog'
import { LibraryPanel } from '../features/library/LibraryPanel'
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
import { MEMORY_TEXT } from '../features/memory/memory-text'
import { VideoContextPanel } from '../features/video/VideoContextPanel'
import { VideoLibraryPanel } from '../features/video/VideoLibraryPanel'
import { VideoViewer } from '../features/video/VideoViewer'
import type { TransientChatImage } from '../features/chat/AnnotationChat'
import type { AnnotationToolRequest, EvidenceTool } from '../features/research/evidence-workflow'
import { useI18n } from '../i18n/I18nProvider'
import { useDocumentSession } from './hooks/useDocumentSession'
import { useMemory } from './hooks/useMemory'
import { useNotice } from './hooks/useNotice'
import { useVideoSession } from './hooks/useVideoSession'
import { useZoteroIntegration } from './hooks/useZoteroIntegration'

const DEFAULT_AI: AISettingsPublic = { connections: [] }
const DEFAULT_PROVIDER_PRESETS: AIProviderPresetPublic[] = []
const DEFAULT_ZOTERO_WEB: ZoteroWebSettingsPublic = { configured: false, userId: '' }
const DEFAULT_APP_SETTINGS: AppSettingsPublic = { captureShortcut: 'CommandOrControl+Alt+K', cleanupTempOnExit: true, zoteroAutoSync: true, confirmAnnotationDelete: true }
type ContentMode = 'documents' | 'video'

export function App(): React.JSX.Element {
  const { t, language } = useI18n()
  const memoryText = MEMORY_TEXT[language]
  const { notice, flash, showError } = useNotice()
  const resumeInitialized = useRef(false)
  const resumeSaveFailed = useRef(false)
  const restoringSelection = useRef(false)
  const [view, setView] = useState<WorkspaceView>('reader')
  const [researchView, setResearchView] = useState<WorkspaceView>('notes')
  useEffect(() => { if (['notes', 'ask', 'search'].includes(view)) setResearchView(view) }, [view])
  const setLeftOpen = (value: boolean | ((open: boolean) => boolean)): void => { setView(current => (typeof value === 'function' ? value(current === 'library') : value) ? 'library' : 'reader') }
  const setRightOpen = (value: boolean | ((open: boolean) => boolean)): void => { setView(current => (typeof value === 'function' ? value(['notes', 'ask', 'search'].includes(current)) : value) ? 'notes' : 'reader') }
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('general')
  const [exaOpen, setExaOpen] = useState(false)
  const [memoryOpen, setMemoryOpen] = useState(false)
  const [contentMode, setContentMode] = useState<ContentMode>('documents')
  const [annotationToolRequest, setAnnotationToolRequest] = useState<AnnotationToolRequest>()
  const [storagePathsOpen, setStoragePathsOpen] = useState(false)
  const [trashDialogOpen, setTrashDialogOpen] = useState(false)
  const [onboardingOpen, setOnboardingOpen] = useState(false)
  const [transientImages, setTransientImages] = useState<TransientChatImage[]>([])
  const [deleteCandidate, setDeleteCandidate] = useState<RegionRecord>()
  const [aiSettings, setAISettings] = useState(DEFAULT_AI)
  const [providerPresets, setProviderPresets] = useState(DEFAULT_PROVIDER_PRESETS)
  const [zoteroWebSettings, setZoteroWebSettings] = useState(DEFAULT_ZOTERO_WEB)
  const [appSettings, setAppSettings] = useState(DEFAULT_APP_SETTINGS)
  const session = useDocumentSession({ flash, showError })
  const memory = useMemory()
  const video = useVideoSession({ flash, showError })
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
    if (session.workspace.ready) void session.openLocal().then(() => setView('reader'))
    else void session.chooseWorkspace()
  }

  useEffect(() => {
    void Promise.all([
      window.knowex.workspace.get(),
      window.knowex.document.list(),
      window.knowex.ai.getSettings(),
      window.knowex.ai.getProviderPresets(),
      window.knowex.zotero.getSettings(),
      window.knowex.preferences.get(),
      window.knowex.onboarding.get()
    ]).then(async ([workspace, documents, ai, presets, zoteroSettings, preferences, onboarding]) => {
      session.setWorkspace(workspace)
      session.setDocuments(documents)
      setAISettings(ai)
      setProviderPresets(presets)
      setZoteroWebSettings(zoteroSettings)
      setAppSettings(preferences)
      setOnboardingOpen(!onboarding.completed)
      const resume = workspace.ready && workspace.path ? readReadingResume(localStorage, workspace.path) : undefined
      if (resume && documents.some(document => document.id === resume.documentId)) {
        try {
          const result = await window.knowex.document.openRecent(resume.documentId)
          await session.loadResult(result)
          const activeExists = result.regions.some(region => region.note.id === resume.activeRegionId)
          restoringSelection.current = activeExists
          session.setActiveRegionId(activeExists ? resume.activeRegionId : undefined)
          setView(resume.view)
        } catch (error) { showError(error) }
      }
      resumeInitialized.current = true
    }).catch(error => { resumeInitialized.current = true; showError(error) })
  }, [])

  useEffect(() => {
    if (!resumeInitialized.current || !session.workspace.path || !session.current || contentMode !== 'documents') return
    try {
      saveReadingResume(localStorage, session.workspace.path, { version: 1, documentId: session.current.document.id, page: session.page, scale: session.scale, view, activeRegionId: session.activeRegionId })
    } catch (error) {
      if (!resumeSaveFailed.current) { resumeSaveFailed.current = true; showError(error) }
    }
  }, [session.workspace.path, session.current?.document.id, session.page, session.scale, session.activeRegionId, view, contentMode])

  useEffect(() => {
    if (restoringSelection.current) { restoringSelection.current = false; return }
    if (session.activeRegionId) setView(current => current === 'reader' || current === 'library' ? 'notes' : current)
  }, [session.activeRegionId])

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
  }), [flash, t])

  const finishOnboarding = async (): Promise<void> => {
    await window.knowex.onboarding.complete()
    setOnboardingOpen(false)
  }

  const exportCurrentToZotero = async (): Promise<void> => {
    if (!session.current) return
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

  const openAnnotationTool = (region: RegionRecord | undefined, tool: EvidenceTool): void => {
    if (!region) return
    const translated = tool === 'translate'
    setAnnotationToolRequest({
      requestId: crypto.randomUUID(),
      regionId: region.note.id,
      tool: translated ? 'ai' : tool,
      initialQuestion: translated ? t('evidence.translatePrompt') : undefined
    })
    setView(tool === 'exa' ? 'search' : 'ask')
  }

  const confirmDelete = async (doNotAskAgain: boolean): Promise<void> => {
    const region = deleteCandidate
    if (!region) return
    setDeleteCandidate(undefined)
    if (doNotAskAgain) {
      try {
        const saved = await window.knowex.preferences.save({ ...appSettings, confirmAnnotationDelete: false })
        setAppSettings(saved)
      } catch (error) { showError(error) }
    }
    await session.deleteRegion(region)
  }

  useEffect(() => window.knowex.menu.onCommand((command) => {
    if (command === 'open-file') openLocalOrChooseWorkspace()
    if (command === 'open-zotero') showZoteroInDocuments()
    if (command === 'choose-workspace') void session.chooseWorkspace()
    if (command === 'capture-region' && contentMode === 'documents' && session.current && !session.busy) {
      session.setActiveTool((value) => value === 'capture' ? 'none' : 'capture')
      setView('reader')
    }
    if (command === 'highlight-text' && contentMode === 'documents' && session.current && !session.busy) session.setActiveTool((value) => value === 'highlight' ? 'none' : 'highlight')
    if (command === 'add-page-note' && contentMode === 'documents' && session.current && !session.busy) session.setActiveTool((value) => value === 'note' ? 'none' : 'note')
    if (command === 'show-storage-paths') setStoragePathsOpen(true)
    if (command === 'show-trash') setTrashDialogOpen(true)
    if (command === 'show-memory-center') setMemoryOpen(true)
    if (command === 'settings') openSettings()
    if (command === 'show-onboarding') setOnboardingOpen(true)
    if (command === 'show-user-guide') openSettings('help')
    if (command === 'previous-page' && contentMode === 'documents') session.setPage((value) => Math.max(1, value - 1))
    if (command === 'next-page' && contentMode === 'documents') session.setPage((value) => Math.min(session.totalPages, value + 1))
    if (command === 'toggle-left-sidebar') setLeftOpen((value) => !value)
    if (command === 'toggle-right-sidebar') setRightOpen((value) => !value)
  }), [contentMode, session.current, session.busy, session.totalPages])

  const documentCenter = session.current ? (
    <PdfReader
      key={session.current.document.id}
      bytes={session.current.bytes}
      page={Math.min(session.page, session.totalPages)}
      scale={session.scale}
      tool={session.activeTool}
      regions={session.regions}
      activeRegionId={session.activeRegionId}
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

  const documentRight = <RegionPanel aiLabel={activeAIConnection ? `${activeAIConnection.name} / ${activeAIConnection.model ?? activeAIConnection.transport}` : undefined} section={researchView === 'ask' ? 'ai' : researchView === 'search' ? 'exa' : 'notes'} onReturnSource={() => setView('reader')} regions={session.regions} trash={session.trash} transientImages={transientImages} activeRegionId={session.activeRegionId} toolRequest={annotationToolRequest} busy={session.busy} memoryEnabled={memory.settings.enabled} aiTransport={activeAIConnection?.transport} onSelect={session.selectRegion} onCloseEditor={() => session.setActiveRegionId(undefined)} onConfigureExa={() => openSettings('exa')} onSave={session.saveRegion} onDelete={async (region) => requestDelete(region)} onRestore={session.restoreRegion} onPurge={session.purgeRegion} onRemoveTransientImage={(id) => setTransientImages((value) => value.filter((image) => image.id !== id))} onAsk={session.askAI} onCancelAsk={session.cancelAI} onMemoryChanged={() => void memory.refresh()} onMemoryError={showError} />

  const videoCenter = <VideoViewer video={video.current} embedUrl={video.embedUrl} timestampSeconds={video.timestampSeconds} roi={video.roi} capturedFrame={video.capturedFrame} busy={video.busy} onTimestampChange={video.setTimestampSeconds} onPersistTimestamp={(seconds) => video.updatePosition(seconds)} onRoiChange={(roi) => void video.updatePosition(video.timestampSeconds, roi, !roi)} onCapture={video.captureFrame} />
  const videoRight = <VideoContextPanel section={researchView === 'ask' ? 'chat' : researchView === 'notes' ? 'records' : 'context'} video={video.current} timestampSeconds={video.timestampSeconds} transcript={video.transcript} capturedFrame={video.capturedFrame} knowledge={video.knowledge} busy={video.busy} aiTransport={activeAIConnection?.transport} onAsk={video.ask} onStartAgentAsk={video.startAgentAsk} onUpdateKnowledge={video.updateKnowledge} onJump={(seconds) => { video.setTimestampSeconds(seconds); void video.updatePosition(seconds) }} />

  return (
    <div className="app-shell" style={appearanceTokens(appSettings.appearance)}>
      <header className="topbar">
        <div className="brand"><div className="brand-mark">K</div><strong>Knowex</strong></div>
        <div className="toolbar">
          <button type="button" className="button" onClick={openLocalOrChooseWorkspace} disabled={session.busy}><FolderOpen size={16} />{session.workspace.ready ? t('app.openFile') : t('app.chooseWorkspace')}</button>
          <div className="mode-switch" role="tablist" aria-label={t('app.workMode')}>
            <button type="button" role="tab" aria-selected={contentMode === 'documents'} className={contentMode === 'documents' ? 'active' : ''} onClick={() => setContentMode('documents')}><FileText size={14} />{t('app.documentsMode')}</button>
            <button type="button" role="tab" aria-selected={contentMode === 'video'} className={contentMode === 'video' ? 'active' : ''} onClick={() => setContentMode('video')}><VideoIcon size={14} />{t('app.videoMode')}</button>
          </div>
          <ActionMenu
            label={t('app.research')}
            icon={<Search size={16} />}
            items={[
              { id: 'zotero', label: t('app.openZotero'), icon: <BookOpen size={16} />, onSelect: showZoteroInDocuments },
              { id: 'exa', label: t('app.openExa'), icon: <Search size={16} />, onSelect: () => setExaOpen(true) },
              { id: 'export-zotero', label: t('zotero.exportCurrent'), icon: <CloudUpload size={16} />, disabled: contentMode !== 'documents' || session.current?.document.source !== 'zotero' || session.busy, separatorBefore: true, onSelect: () => void exportCurrentToZotero() }
            ]}
          />
          {contentMode === 'documents' && view === 'reader' && <button type="button" className={`button capture-button ${session.activeTool === 'capture' ? 'active' : ''}`} disabled={!session.current || session.busy} onClick={() => session.setActiveTool((value) => value === 'capture' ? 'none' : 'capture')}><Scan size={16} />{session.activeTool === 'capture' ? t('app.cancelCapture') : t('app.capture')}</button>}
        </div>
        <div className="topbar-spacer" />
        <button type="button" className={`workspace-pill ${session.workspace.ready ? 'ready' : ''}`} onClick={() => void session.chooseWorkspace()} title={session.workspace.path ?? t('app.chooseWorkspace')}>
          {session.workspace.ready ? <CheckCircle2 size={15} /> : <TriangleAlert size={15} />}
          <span>{session.workspace.path ? session.workspace.path.split(/[\\/]/).at(-1) : t('app.chooseWorkspace')}</span>
        </button>
        <button type="button" className={`button memory-entry ${memory.status.status}`} title={t('app.memoryCenter')} onClick={() => setMemoryOpen(true)}><Brain size={18} />{language === 'en-US' ? 'Memory' : '记忆'}</button>
        <button type="button" className="icon-button" title={t('app.settings')} onClick={() => openSettings()}><Settings size={18} /></button>
      </header>

      <ResearchWorkspace
        view={view} onView={setView} appearance={appearanceTokens(appSettings.appearance)}
        title={contentMode === 'documents' ? session.current?.document.title ?? '' : video.current?.title ?? video.current?.videoId ?? ''}
        library={contentMode === 'documents' ? <LibraryPanel documents={session.documents} zoteroAttachments={zotero.attachments} activeDocumentId={session.current?.document.id} onOpen={(id) => { setContentMode('documents'); void session.openRecent(id).then(() => setView('reader')) }} onOpenZotero={showZoteroInDocuments} onOpenZoteroAttachment={(attachment) => { setContentMode('documents'); void zotero.prepare(attachment) }} onConfigureZoteroAttachment={(attachment) => void zotero.configure(attachment)} /> : <VideoLibraryPanel videos={video.videos} activeVideoId={video.current?.videoId} busy={video.busy} onOpen={async (...args) => { await video.open(...args); setView('reader') }} onOpenRecent={async (...args) => { await video.openRecent(...args); setView('reader') }} />}
        reader={contentMode === 'documents' ? documentCenter : videoCenter}
        research={contentMode === 'documents' ? documentRight : videoRight}
      />

      <footer className="statusbar">
        <span>{contentMode === 'documents' ? (session.current ? `${session.current.document.title} · ${Math.min(session.page, session.totalPages)}/${session.totalPages}` : t('app.noDocument')) : (video.current ? `${video.current.title ?? video.current.videoId} · ${video.timestampSeconds}s` : t('app.noVideo'))}</span>
        <span className="status-spacer" /><span>{session.workspace.ready ? t('app.localReady') : t('app.workspaceRequired')}</span><span className="status-dot" />
        <span><Bot size={12} /> {activeAIConnection?.configured ? `${activeAIConnection.name} · ${activeAIConnection.model ?? ''}` : t('app.aiNotConfigured')}</span>
        <span className={`memory-entry ${memory.status.status}`}><Brain size={12} /> {memoryText[memory.status.status]}</span>
      </footer>

      {notice && <div className={`toast ${notice.kind}`}>{notice.kind === 'error' ? <TriangleAlert size={17} /> : <CheckCircle2 size={17} />}{notice.text}</div>}
      <ZoteroSyncDialog attachment={zotero.pendingAttachment} webConfigured={zotero.webConfigured} loading={zotero.loading} initialOptions={zotero.pendingOptions} preferenceScope={zotero.preferenceScope} onCancel={() => zotero.setPendingAttachment(undefined)} onConfigure={() => openSettings('zotero')} onConfirm={(options) => { setContentMode('documents'); void zotero.open(options) }} />
      <SettingsDialog open={settingsOpen} initialSection={settingsSection} settings={aiSettings} providerPresets={providerPresets} memorySettings={memory.settings} zoteroSettings={zoteroWebSettings} appSettings={appSettings} onClose={() => setSettingsOpen(false)} onAISettingsChanged={(next) => { setAISettings(next); flash('success', t('notice.settingsSaved')) }} onMemorySettingsChanged={() => { void memory.refresh(); flash('success', t('notice.settingsSaved')) }} onShowGettingStarted={() => { setSettingsOpen(false); setOnboardingOpen(true) }} onError={showError} onSaveApp={async (input) => { try { setAppSettings(await window.knowex.preferences.save(input)) } catch (error) { showError(error); throw error } }} onSaveZotero={async (input) => { try { setZoteroWebSettings(await window.knowex.zotero.saveSettings(input)) } catch (error) { showError(error); throw error } }} />
      <MemoryCenterDialog open={memoryOpen} memory={memory} documentId={session.current?.document.id} onClose={() => setMemoryOpen(false)} />
      <ExaResearchDialog open={exaOpen} initialContext={exaInitialContext} initialInstruction={exaInitialInstruction} documentTitle={session.current?.document.title} onClose={() => setExaOpen(false)} onConfigure={() => { setExaOpen(false); openSettings('exa') }} />
      <StoragePathsDialog open={storagePathsOpen} documentId={session.current?.document.id} onClose={() => setStoragePathsOpen(false)} onError={showError} />
      <TrashDialog open={trashDialogOpen} documents={session.documents} onClose={() => setTrashDialogOpen(false)} onChanged={async (documentId) => { if (session.current?.document.id === documentId) await session.refreshRegions() }} onError={showError} />
      <DeleteAnnotationDialog open={Boolean(deleteCandidate)} busy={session.busy} onCancel={() => setDeleteCandidate(undefined)} onConfirm={confirmDelete} />
      <ZoteroDialog open={zotero.dialogOpen} loading={zotero.loading} status={zotero.status} attachments={zotero.attachments} error={zotero.error} onClose={() => zotero.setDialogOpen(false)} onRefresh={() => void zotero.load()} onOpen={(attachment) => { setContentMode('documents'); void zotero.prepare(attachment) }} onConfigure={(attachment) => void zotero.configure(attachment)} />
      <OnboardingDialog open={onboardingOpen} workspaceReady={session.workspace.ready} onChooseWorkspace={() => void session.chooseWorkspace()} onOpenDocument={openLocalOrChooseWorkspace} onOpenZotero={showZoteroInDocuments} onOpenVideo={() => setContentMode('video')} onOpenUserGuide={() => openSettings('help')} onFinish={finishOnboarding} />
    </div>
  )
}
