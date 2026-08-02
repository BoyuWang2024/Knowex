import { BookOpen, Bot, CheckCircle2, CloudUpload, FolderOpen, Library, PanelRight, Scan, Settings, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { AIProviderPresetPublic, AISettingsPublic, AppSettingsPublic, RegionRecord, ZoteroWebSettingsPublic } from '@shared/domain/models'
import { ResizableLayout } from '../components/ResizableLayout'
import { RegionPanel } from '../features/annotations/RegionPanel'
import { DeleteAnnotationDialog } from '../features/annotations/DeleteAnnotationDialog'
import { LibraryPanel } from '../features/library/LibraryPanel'
import { ZoteroDialog } from '../features/library/ZoteroDialog'
import { ZoteroSyncDialog } from '../features/library/ZoteroSyncDialog'
import { OnboardingDialog } from '../features/onboarding/OnboardingDialog'
import { PdfReader } from '../features/reader/PdfReader'
import { SettingsDialog } from '../features/settings/SettingsDialog'
import { StoragePathsDialog } from '../features/workspace/StoragePathsDialog'
import { TrashDialog } from '../features/workspace/TrashDialog'
import type { TransientChatImage } from '../features/chat/AnnotationChat'
import { useI18n } from '../i18n/I18nProvider'
import { useDocumentSession } from './hooks/useDocumentSession'
import { useNotice } from './hooks/useNotice'
import { useZoteroIntegration } from './hooks/useZoteroIntegration'

const DEFAULT_AI: AISettingsPublic = { connections: [] }
const DEFAULT_PROVIDER_PRESETS: AIProviderPresetPublic[] = []
const DEFAULT_ZOTERO_WEB: ZoteroWebSettingsPublic = { configured: false, userId: '' }
const DEFAULT_APP_SETTINGS: AppSettingsPublic = { captureShortcut: 'CommandOrControl+Alt+K', cleanupTempOnExit: true, zoteroAutoSync: true, confirmAnnotationDelete: true }

export function App(): React.JSX.Element {
  const { t } = useI18n()
  const { notice, flash, showError } = useNotice()
  const [leftOpen, setLeftOpen] = useState(true)
  const [rightOpen, setRightOpen] = useState(true)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [storagePathsOpen, setStoragePathsOpen] = useState(false)
  const [trashDialogOpen, setTrashDialogOpen] = useState(false)
  const [onboardingOpen, setOnboardingOpen] = useState(false)
  const [onboardingIsUpdate, setOnboardingIsUpdate] = useState(false)
  const [transientImages, setTransientImages] = useState<TransientChatImage[]>([])
  const [deleteCandidate, setDeleteCandidate] = useState<RegionRecord>()
  const [aiSettings, setAISettings] = useState(DEFAULT_AI)
  const [providerPresets, setProviderPresets] = useState(DEFAULT_PROVIDER_PRESETS)
  const [zoteroWebSettings, setZoteroWebSettings] = useState(DEFAULT_ZOTERO_WEB)
  const [appSettings, setAppSettings] = useState(DEFAULT_APP_SETTINGS)
  const session = useDocumentSession({ flash, showError })
  const zotero = useZoteroIntegration({ webSettings: zoteroWebSettings, loadResult: session.loadResult, flash, autoSync: appSettings.zoteroAutoSync })
  const activeAIConnection = aiSettings.connections.find((connection) => connection.active) ?? aiSettings.connections[0]

  useEffect(() => {
    void Promise.all([
      window.knowex.workspace.get(),
      window.knowex.document.list(),
      window.knowex.ai.getSettings(),
      window.knowex.ai.getProviderPresets(),
      window.knowex.zotero.getSettings(),
      window.knowex.preferences.get(),
      window.knowex.onboarding.get()
    ]).then(([workspace, documents, ai, presets, zoteroSettings, preferences, onboarding]) => {
      session.setWorkspace(workspace)
      session.setDocuments(documents)
      setAISettings(ai)
      setProviderPresets(presets)
      setZoteroWebSettings(zoteroSettings)
      setAppSettings(preferences)
      setOnboardingIsUpdate(onboarding.isUpdate)
      setOnboardingOpen(!onboarding.completed)
    }).catch(showError)
  }, [])

  useEffect(() => {
    if (session.activeRegionId) setRightOpen(true)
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
      setSettingsOpen(true)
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
    if (command === 'open-file') void session.openLocal()
    if (command === 'open-zotero') zotero.show()
    if (command === 'choose-workspace') void session.chooseWorkspace()
    if (command === 'capture-region' && session.current && !session.busy) {
      session.setActiveTool((value) => value === 'capture' ? 'none' : 'capture')
      setRightOpen(true)
    }
    if (command === 'highlight-text' && session.current && !session.busy) session.setActiveTool((value) => value === 'highlight' ? 'none' : 'highlight')
    if (command === 'add-page-note' && session.current && !session.busy) session.setActiveTool((value) => value === 'note' ? 'none' : 'note')
    if (command === 'show-storage-paths') setStoragePathsOpen(true)
    if (command === 'show-trash') setTrashDialogOpen(true)
    if (command === 'settings') setSettingsOpen(true)
    if (command === 'show-onboarding') setOnboardingOpen(true)
    if (command === 'previous-page') session.setPage((value) => Math.max(1, value - 1))
    if (command === 'next-page') session.setPage((value) => Math.min(session.totalPages, value + 1))
    if (command === 'toggle-left-sidebar') setLeftOpen((value) => !value)
    if (command === 'toggle-right-sidebar') setRightOpen((value) => !value)
  }), [session.current, session.busy, session.totalPages])

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand"><div className="brand-mark">K</div><strong>Knowex</strong></div>
        <div className="toolbar">
          <button type="button" className="button" onClick={() => void session.openLocal()} disabled={session.busy}><FolderOpen size={16} />{t('app.openFile')}</button>
          <button type="button" className="button" onClick={zotero.show}><BookOpen size={16} />Zotero</button>
          <button type="button" className={`button capture-button ${session.activeTool === 'capture' ? 'active' : ''}`} disabled={!session.current || session.busy} onClick={() => session.setActiveTool((value) => value === 'capture' ? 'none' : 'capture')}><Scan size={16} />{session.activeTool === 'capture' ? t('app.cancelCapture') : t('app.capture')}</button>
        </div>
        <div className="topbar-spacer" />
        {session.current?.document.source === 'zotero' && <button type="button" className="icon-button" disabled={session.busy} title={t('zotero.exportCurrent')} onClick={() => void exportCurrentToZotero()}><CloudUpload size={17} /></button>}
        <button type="button" className={`workspace-pill ${session.workspace.ready ? 'ready' : ''}`} onClick={() => void session.chooseWorkspace()} title={session.workspace.path ?? t('app.chooseWorkspace')}>
          {session.workspace.ready ? <CheckCircle2 size={15} /> : <TriangleAlert size={15} />}
          <span>{session.workspace.path ? session.workspace.path.split(/[\\/]/).at(-1) : t('app.chooseWorkspace')}</span>
        </button>
        <button type="button" className={`icon-button ${leftOpen ? 'active' : ''}`} title={t('app.toggleSources')} onClick={() => setLeftOpen((value) => !value)}><Library size={18} /></button>
        <button type="button" className={`icon-button ${rightOpen ? 'active' : ''}`} title={t('app.toggleRegions')} onClick={() => setRightOpen((value) => !value)}><PanelRight size={18} /></button>
        <button type="button" className="icon-button" title={t('app.settings')} onClick={() => setSettingsOpen(true)}><Settings size={18} /></button>
      </header>

      <ResizableLayout
        leftOpen={leftOpen}
        rightOpen={rightOpen}
        onToggleLeft={() => setLeftOpen((value) => !value)}
        onToggleRight={() => setRightOpen((value) => !value)}
        left={<LibraryPanel documents={session.documents} zoteroAttachments={zotero.attachments} activeDocumentId={session.current?.document.id} onOpen={(id) => void session.openRecent(id)} onOpenZotero={zotero.show} onOpenZoteroAttachment={(attachment) => void zotero.prepare(attachment)} onConfigureZoteroAttachment={(attachment) => void zotero.configure(attachment)} />}
        center={session.current ? (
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
            onCapture={(page, rect, data) => void session.capture(page, rect, data)}
            onCreateMarkup={(input) => void session.createMarkup(input)}
            onRegionClick={(id) => session.setActiveRegionId(id)}
            onClearRegionSelection={() => session.setActiveRegionId(undefined)}
            onDeleteRegion={(id) => {
              const region = session.regions.find((item) => item.note.id === id)
              if (region) requestDelete(region)
            }}
          />
        ) : (
          <div className="welcome">
            <h1>{t('welcome.title')}</h1><p>{t('welcome.body')}</p>
            {!session.workspace.ready && <p className="welcome-hint">{t('welcome.workspaceHint')}</p>}
            <div className="welcome-actions"><button type="button" className="button primary large" onClick={() => void session.openLocal()}><FolderOpen size={17} />{t('welcome.open')}</button><button type="button" className="button large" onClick={() => void session.chooseWorkspace()}>{session.workspace.ready ? t('app.changeWorkspace') : t('app.chooseWorkspace')}</button></div>
          </div>
        )}
        right={<RegionPanel regions={session.regions} trash={session.trash} transientImages={transientImages} activeRegionId={session.activeRegionId} busy={session.busy} onSelect={session.selectRegion} onCloseEditor={() => session.setActiveRegionId(undefined)} onSave={session.saveRegion} onDelete={async (region) => requestDelete(region)} onRestore={session.restoreRegion} onPurge={session.purgeRegion} onRemoveTransientImage={(id) => setTransientImages((value) => value.filter((image) => image.id !== id))} onAsk={session.askAI} onCancelAsk={session.cancelAI} />}
      />

      <footer className="statusbar">
        <span>{session.current ? `${session.current.document.title} · ${Math.min(session.page, session.totalPages)}/${session.totalPages}` : t('app.noDocument')}</span>
        <span className="status-spacer" /><span>{session.workspace.ready ? t('app.localReady') : t('app.workspaceRequired')}</span><span className="status-dot" />
        <span><Bot size={12} /> {activeAIConnection?.configured ? `${activeAIConnection.name} · ${activeAIConnection.model ?? ''}` : t('app.aiNotConfigured')}</span>
      </footer>

      {notice && <div className={`toast ${notice.kind}`}>{notice.kind === 'error' ? <TriangleAlert size={17} /> : <CheckCircle2 size={17} />}{notice.text}</div>}
      <ZoteroSyncDialog attachment={zotero.pendingAttachment} webConfigured={zotero.webConfigured} loading={zotero.loading} initialOptions={zotero.pendingOptions} preferenceScope={zotero.preferenceScope} onCancel={() => zotero.setPendingAttachment(undefined)} onConfigure={() => setSettingsOpen(true)} onConfirm={(options) => void zotero.open(options)} />
      <SettingsDialog open={settingsOpen} settings={aiSettings} providerPresets={providerPresets} zoteroSettings={zoteroWebSettings} appSettings={appSettings} onClose={() => setSettingsOpen(false)} onAISettingsChanged={(next) => { setAISettings(next); flash('success', t('notice.settingsSaved')) }} onError={showError} onSaveApp={async (input) => { try { setAppSettings(await window.knowex.preferences.save(input)) } catch (error) { showError(error); throw error } }} onSaveZotero={async (input) => { try { setZoteroWebSettings(await window.knowex.zotero.saveSettings(input)) } catch (error) { showError(error); throw error } }} />
      <StoragePathsDialog open={storagePathsOpen} documentId={session.current?.document.id} onClose={() => setStoragePathsOpen(false)} onError={showError} />
      <TrashDialog open={trashDialogOpen} documents={session.documents} onClose={() => setTrashDialogOpen(false)} onChanged={async (documentId) => { if (session.current?.document.id === documentId) await session.refreshRegions() }} onError={showError} />
      <DeleteAnnotationDialog open={Boolean(deleteCandidate)} busy={session.busy} onCancel={() => setDeleteCandidate(undefined)} onConfirm={confirmDelete} />
      <ZoteroDialog open={zotero.dialogOpen} loading={zotero.loading} status={zotero.status} attachments={zotero.attachments} error={zotero.error} onClose={() => zotero.setDialogOpen(false)} onRefresh={() => void zotero.load()} onOpen={(attachment) => void zotero.prepare(attachment)} onConfigure={(attachment) => void zotero.configure(attachment)} />
      <OnboardingDialog open={onboardingOpen} workspaceReady={session.workspace.ready} zoteroStatus={zotero.status} checkingZotero={zotero.loading} captureShortcut={appSettings.captureShortcut} isUpdate={onboardingIsUpdate} onChooseWorkspace={() => void session.chooseWorkspace()} onCheckZotero={() => void zotero.load()} onSaveShortcut={async (captureShortcut) => { const saved = await window.knowex.preferences.save({ ...appSettings, captureShortcut }); setAppSettings(saved) }} onFinish={() => void finishOnboarding()} />
    </div>
  )
}
