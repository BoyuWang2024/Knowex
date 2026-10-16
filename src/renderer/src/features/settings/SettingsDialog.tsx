/**
 * Composes settings as category navigation plus focused panes.
 * Provider editors stay isolated, and the renderer receives non-secret status metadata only.
 * Memory is added as an opt-in local subsystem without replacing the 0.7 Exa/Zotero panes.
 */
import { Bot, BookOpen, Brain, CheckCircle2, CircleHelp, FileText, Info, KeyRound, PlayCircle, Search, SlidersHorizontal, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useModalFocus } from '../../components/useModalFocus'
import type { AIProviderPresetPublic, AISettingsPublic, AppLanguage, AppSettingsPublic, ZoteroWebSettingsPublic } from '@shared/domain/models'
import type { MemorySettings } from '@shared/domain/memory'
import { useI18n } from '../../i18n/I18nProvider'
import { ExaSettingsPanel } from '../exa/ExaSettingsPanel'
import { MarkdownPreview } from './MarkdownPreview'
import { AIConnectionsPanel } from './ai/AIConnectionsPanel'
import { MemorySettingsPanel } from './MemorySettingsPanel'
import { SkillManager } from '../skills/SkillManager'
import { AppearanceSettingsPanel } from './AppearanceSettingsPanel'
import { appearanceColorIssue, normalizeAppearance } from '@shared/domain/appearance'

interface Props {
  open: boolean
  initialSection?: SettingsSection
  settings: AISettingsPublic
  providerPresets: AIProviderPresetPublic[]
  memorySettings: MemorySettings
  zoteroSettings: ZoteroWebSettingsPublic
  appSettings: AppSettingsPublic
  onClose(): void
  onAISettingsChanged(settings: AISettingsPublic): void
  onMemorySettingsChanged(settings: MemorySettings): void
  onSaveZotero(input: { userId: string; apiKey?: string }): Promise<void>
  onSaveApp(input: AppSettingsPublic): Promise<void>
  onShowGettingStarted(): void
  onError(error: unknown): void
}

export type SettingsSection = 'general' | 'appearance' | 'ai' | 'exa' | 'memory' | 'skills' | 'zotero' | 'help'
type SaveReceipt = 'general' | 'zotero'

export function SettingsDialog({ open, initialSection = 'general', settings, providerPresets, memorySettings, zoteroSettings, appSettings, onClose, onAISettingsChanged, onMemorySettingsChanged, onSaveZotero, onSaveApp, onShowGettingStarted, onError }: Props): React.JSX.Element | null {
  const { t, language, setLanguage } = useI18n()
  const text = copy(language)
  const [section, setSection] = useState<SettingsSection>(initialSection)
  const [saving, setSaving] = useState(false)
  const dialogRef = useModalFocus(open, onClose, !saving)
  const [receipt, setReceipt] = useState<SaveReceipt>()
  const [zoteroUserId, setZoteroUserId] = useState(zoteroSettings.userId)
  const [zoteroApiKey, setZoteroApiKey] = useState('')
  const [captureShortcut, setCaptureShortcut] = useState(appSettings.captureShortcut)
  const [cleanupTempOnExit, setCleanupTempOnExit] = useState(appSettings.cleanupTempOnExit)
  const [zoteroAutoSync, setZoteroAutoSync] = useState(appSettings.zoteroAutoSync)
  const [confirmAnnotationDelete, setConfirmAnnotationDelete] = useState(appSettings.confirmAnnotationDelete)
  // Keep appearance with General's draft, so visiting another category never resets it.
  const [appearance, setAppearance] = useState(() => normalizeAppearance(appSettings.appearance))
  const [guideText, setGuideText] = useState('')
  const [guideLoading, setGuideLoading] = useState(false)
  const [guideError, setGuideError] = useState<string>()
  const configuredAI = settings.connections.filter((connection) => connection.configured).length

  useEffect(() => {
    if (!open) return
    setSection(initialSection)
    setZoteroUserId(zoteroSettings.userId)
    setZoteroApiKey('')
    setCaptureShortcut(appSettings.captureShortcut)
    setCleanupTempOnExit(appSettings.cleanupTempOnExit)
    setZoteroAutoSync(appSettings.zoteroAutoSync)
    setConfirmAnnotationDelete(appSettings.confirmAnnotationDelete)
    setAppearance(normalizeAppearance(appSettings.appearance))
    setReceipt(undefined)
    // Only initialize on open; successful saves update parent props while this dialog must keep its receipt visible.
  }, [open, initialSection])

  useEffect(() => {
    if (!open || section !== 'help') return
    setGuideLoading(true)
    setGuideError(undefined)
    void window.knowex.help.getUserGuide(language)
      .then(setGuideText)
      .catch((error: unknown) => setGuideError(error instanceof Error ? error.message : String(error)))
      .finally(() => setGuideLoading(false))
  }, [open, section, language])

  if (!open) return null

  const saveGeneral = async (): Promise<void> => {
    setSaving(true)
    try {
      await onSaveApp({ ...appSettings, captureShortcut, cleanupTempOnExit, zoteroAutoSync, confirmAnnotationDelete, appearance })
      setReceipt('general')
    } catch {
      // App reports the error; keep all draft fields available for a retry.
    } finally {
      setSaving(false)
    }
  }

  const saveZotero = async (): Promise<void> => {
    setSaving(true)
    try {
      await onSaveZotero({ userId: zoteroUserId, apiKey: zoteroApiKey || undefined })
      setZoteroApiKey('')
      setReceipt('zotero')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={onClose}>
      <section ref={dialogRef} className="dialog settings-dialog" role="dialog" aria-modal="true" aria-labelledby="settings-title" onMouseDown={(event) => event.stopPropagation()}>
        <header className="settings-header">
          <div><span>{text.preferences}</span><h2 id="settings-title">{t('settings.title')}</h2></div>
          <button type="button" className="icon-button" aria-label={t('common.close')} onClick={onClose}><X size={18} /></button>
        </header>

        <div className="settings-layout">
          <nav className="settings-nav" aria-label={text.navigation}>
            <SettingsNavButton active={section === 'general'} icon={<SlidersHorizontal size={17} />} label={text.general} detail={text.generalDetail} onClick={() => setSection('general')} />
            <SettingsNavButton active={section === 'appearance'} icon={<SlidersHorizontal size={17} />} label={language === 'en-US' ? 'Appearance' : '外观'} detail={language === 'en-US' ? 'Theme, fonts and colors' : '主题、字体与颜色'} onClick={() => setSection('appearance')} />
            <SettingsNavButton active={section === 'ai'} icon={<Bot size={17} />} label={text.ai} detail={configuredAI ? text.connections(configuredAI) : text.notConfigured} ready={configuredAI > 0} onClick={() => setSection('ai')} />
            <SettingsNavButton active={section === 'exa'} icon={<Search size={17} />} label={text.exa} detail={text.searchDetail} onClick={() => setSection('exa')} />
            <SettingsNavButton active={section === 'memory'} icon={<Brain size={17} />} label={text.memory} detail={memorySettings.enabled ? text.memoryEnabled : text.memoryDisabled} ready={memorySettings.enabled} onClick={() => setSection('memory')} />
            <SettingsNavButton active={section === 'skills'} icon={<BookOpen size={17} />} label="Skills" detail={language === 'en-US' ? 'Bundled and installed workflows' : '内置与用户安装的科研流程'} onClick={() => setSection('skills')} />
            <SettingsNavButton active={section === 'zotero'} icon={<BookOpen size={17} />} label={text.zotero} detail={zoteroSettings.configured ? text.savedLocally : text.notConfigured} ready={zoteroSettings.configured} onClick={() => setSection('zotero')} />
            <SettingsNavButton active={section === 'help'} icon={<CircleHelp size={17} />} label={text.help} detail={text.helpDetail} onClick={() => setSection('help')} />
            <div className="settings-nav-security"><KeyRound size={15} /><span>{text.security}</span></div>
          </nav>

          <main className="settings-content">
            {section === 'general' && (
              <SettingsPane title={text.general}>
                <fieldset className="general-settings-fields" disabled={saving}>
                <div className="settings-card">
                  <div className="settings-card-heading"><div><h3>{t('settings.interface')}</h3></div></div>
                  <label className="field settings-control"><span>{t('settings.language')}</span><select value={language} onChange={(event) => void setLanguage(event.target.value as AppLanguage)}><option value="zh-CN">{t('settings.chinese')}</option><option value="en-US">{t('settings.english')}</option></select></label>
                </div>
                <div className="settings-card">
                  <div className="settings-card-heading"><div><h3>{t('settings.capture')}</h3></div></div>
                  <label className="field settings-control"><span>{t('settings.captureShortcut')}</span><input value={captureShortcut} placeholder="CommandOrControl+Alt+K" onChange={(event) => { setCaptureShortcut(event.target.value); setReceipt(undefined) }} /></label>
                  <p className="settings-help">{t('settings.captureShortcutHint')}</p>
                  <div className="settings-toggle-list">
                    <label className="checkbox-field"><input type="checkbox" checked={cleanupTempOnExit} onChange={(event) => { setCleanupTempOnExit(event.target.checked); setReceipt(undefined) }} /><span>{t('settings.cleanupTemp')}</span></label>
                    <label className="checkbox-field"><input type="checkbox" checked={zoteroAutoSync} onChange={(event) => { setZoteroAutoSync(event.target.checked); setReceipt(undefined) }} /><span>{t('settings.zoteroAutoSync')}</span></label>
                    <label className="checkbox-field"><input type="checkbox" checked={confirmAnnotationDelete} onChange={(event) => { setConfirmAnnotationDelete(event.target.checked); setReceipt(undefined) }} /><span>{t('settings.confirmAnnotationDelete')}</span></label>
                  </div>
                </div>

                </fieldset>
                <PaneActions saved={receipt === 'general'} savedText={text.saved} saving={saving} disabled={!captureShortcut.trim() || Boolean(appearanceColorIssue(appearance))} saveText={t('settings.save')} onSave={() => void saveGeneral()} />
              </SettingsPane>
            )}

            {section === 'appearance' && <SettingsPane title={language === 'en-US' ? 'Appearance' : '外观'} description={language === 'en-US' ? 'Preview, then save. PDF typography stays unchanged.' : '预览后保存，PDF 原页字体与版式保持独立。'}><fieldset className="general-settings-fields" disabled={saving}><AppearanceSettingsPanel value={appearance} onChange={(next) => { setAppearance(next); setReceipt(undefined) }} language={language} updatedAt={appSettings.appearanceUpdatedAt} /></fieldset><PaneActions saved={receipt === 'general'} savedText={text.saved} saving={saving} disabled={Boolean(appearanceColorIssue(appearance))} saveText={t('settings.save')} onSave={() => void saveGeneral()} /></SettingsPane>}
            <RetainedSettingsPane active={section === 'ai'} title={text.ai}>
                <AIConnectionsPanel settings={settings} presets={providerPresets} onSettingsChanged={onAISettingsChanged} onError={onError} />
            </RetainedSettingsPane>

            <RetainedSettingsPane active={section === 'exa'} title={text.exa}><ExaSettingsPanel onError={onError} /></RetainedSettingsPane>

            <RetainedSettingsPane active={section === 'memory'} title={text.memory} description={text.memoryDescription}><MemorySettingsPanel settings={memorySettings} connections={settings.connections} onSaved={onMemorySettingsChanged} onError={onError} /></RetainedSettingsPane>
            <RetainedSettingsPane active={section === 'skills'} title="Skills"><SkillManager /></RetainedSettingsPane>

            {section === 'zotero' && (
              <SettingsPane title={text.zotero} description={text.zoteroDescription}>
                <ConnectionReceipt configured={zoteroSettings.configured} updatedAt={zoteroSettings.updatedAt} language={language} configuredText={text.credentialSaved} missingText={text.credentialMissing} />
                <div className="settings-card">
                  <div className="privacy-note"><KeyRound size={18} /><p>{t('settings.zoteroWriteHint')}</p></div>
                  <label className="field settings-control"><span>{t('settings.zoteroUserId')}</span><input inputMode="numeric" value={zoteroUserId} placeholder="1234567" onChange={(event) => { setZoteroUserId(event.target.value.replace(/\D/g, '')); setReceipt(undefined) }} /></label>
                  <label className="field settings-control"><span>Zotero Web API Key</span><input type="password" autoComplete="off" value={zoteroApiKey} placeholder={zoteroSettings.configured ? text.leaveBlank : text.enterKey} onChange={(event) => { setZoteroApiKey(event.target.value); setReceipt(undefined) }} /></label>
                  <p className="settings-help">{t('settings.zoteroKeyHelp')} <a href="https://www.zotero.org/settings/keys" target="_blank" rel="noreferrer">zotero.org/settings/keys</a></p>
                </div>
                <PaneActions saved={receipt === 'zotero'} savedText={text.saved} saving={saving} disabled={!zoteroUserId.trim() || (!zoteroSettings.configured && !zoteroApiKey.trim())} saveText={text.saveZotero} onSave={() => void saveZotero()} />
              </SettingsPane>
            )}

            {section === 'help' && (
              <SettingsPane title={text.help}>
                <div className="help-actions">
                  <button type="button" className="button" onClick={() => { setSection('help'); void window.knowex.help.getUserGuide(language).then(setGuideText).catch((error: unknown) => setGuideError(error instanceof Error ? error.message : String(error))) }}><FileText size={16} />{text.userGuide}</button>
                  <button type="button" className="button" onClick={onShowGettingStarted}><PlayCircle size={16} />{text.showGettingStarted}</button>
                  <button type="button" className="button" onClick={() => void window.knowex.help.showAbout()}><Info size={16} />{text.aboutKnowex}</button>
                </div>
                <div className="settings-card user-guide-card">
                  <div className="settings-card-heading"><div><h3>{text.userGuide}</h3></div></div>
                  {guideLoading && <div className="help-loading">{text.loadingGuide}</div>}
                  {guideError && <div className="inline-error">{text.guideError}: {guideError}</div>}
                  {!guideLoading && !guideError && guideText && <MarkdownPreview markdown={guideText} />}
                </div>
              </SettingsPane>
            )}
          </main>
        </div>
      </section>
    </div>
  )
}

function SettingsNavButton({ active, icon, label, detail, ready, onClick }: { active: boolean; icon: React.ReactNode; label: string; detail: string; ready?: boolean; onClick(): void }): React.JSX.Element {
  return <button type="button" className={`settings-nav-item ${active ? 'active' : ''}`} aria-current={active ? 'page' : undefined} onClick={onClick}><span className="settings-nav-icon">{icon}</span><span><strong>{label}</strong><small>{detail}</small></span>{ready && <CheckCircle2 className="settings-nav-ready" size={14} />}</button>
}

function SettingsPane({ title, description, children }: { title: string; description?: string; children: React.ReactNode }): React.JSX.Element {
  return <section className="settings-pane"><div className="settings-pane-header"><h2>{title}</h2>{description && <p>{description}</p>}</div>{children}</section>
}

/** Mount on the first visit, then hide inactive panes without losing child
 * drafts or starting optional discovery before the user visits that category.
 * Closing the settings dialog unmounts these children and clears secret drafts. */
function RetainedSettingsPane({ active, ...props }: { active: boolean; title: string; description?: string; children: React.ReactNode }): React.JSX.Element | null {
  const [visited, setVisited] = useState(false)
  useEffect(() => { if (active) setVisited(true) }, [active])
  if (!active && !visited) return null
  return <div hidden={!active}><SettingsPane {...props} /></div>
}

function PaneActions({ saved, savedText, saving, disabled, saveText, onSave }: { saved: boolean; savedText: string; saving: boolean; disabled: boolean; saveText: string; onSave(): void }): React.JSX.Element {
  return <div className="settings-pane-actions">{saved && <span className="settings-saved" role="status"><CheckCircle2 size={15} />{savedText}</span>}<button type="button" className="button primary" disabled={saving || disabled} onClick={onSave}>{saving ? '…' : saveText}</button></div>
}

function ConnectionReceipt({ configured, updatedAt, language, configuredText, missingText }: { configured: boolean; updatedAt?: string; language: AppLanguage; configuredText: string; missingText: string }): React.JSX.Element {
  return <div className={`settings-receipt ${configured ? 'ready' : ''}`}><span className="settings-receipt-icon">{configured ? <CheckCircle2 size={18} /> : <KeyRound size={18} />}</span><div><strong>{configured ? configuredText : missingText}</strong><small>{updatedAt ? formatTimestamp(updatedAt, language) : (language === 'en-US' ? 'No saved record yet' : '暂无保存记录')}</small></div></div>
}

function formatTimestamp(value: string, language: AppLanguage): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return `${language === 'en-US' ? 'Last saved' : '上次保存'} · ${new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(date)}`
}

function copy(language: AppLanguage) {
  if (language === 'en-US') return {
    preferences: 'KNOWEX PREFERENCES', navigation: 'Settings categories',
    general: 'General', generalDetail: 'Language, capture & behavior', ai: 'AI connections', connections: (count: number) => `${count} configured`,
    exa: 'Exa search', searchDetail: 'Academic web search', memory: 'Memory', memoryEnabled: 'Local Memory enabled', memoryDisabled: 'Disabled by default', memoryDescription: 'Control local Markdown Memory, AI recall, and optional background extraction separately.',
    zotero: 'Zotero', zoteroDescription: 'Configure only the Web API credential used for explicit write-back. Local reading remains separate.',
    help: 'Help', helpDetail: 'Guide and getting started', userGuide: 'User Guide', showGettingStarted: 'Show Getting Started', aboutKnowex: 'About Knowex', loadingGuide: 'Loading guide...', guideError: 'Could not load the User Guide',
    notConfigured: 'Needs configuration', savedLocally: 'Credential stored', security: 'API keys are encrypted locally and never displayed again.', saved: 'Saved locally', credentialSaved: 'Credential securely stored', credentialMissing: 'Write-back not configured', leaveBlank: 'Leave blank to keep saved key', enterKey: 'Enter API key', saveZotero: 'Save Zotero credential'
  }
  return {
    preferences: 'KNOWEX 偏好设置', navigation: '设置分类',
    general: '通用', generalDetail: '语言、截屏与使用习惯', ai: 'AI 连接', connections: (count: number) => `已配置 ${count} 个`,
    exa: 'Exa 搜索', searchDetail: '独立的学术网页检索', memory: '记忆', memoryEnabled: '本地记忆已启用', memoryDisabled: '默认关闭', memoryDescription: '分别管理本地 Markdown 记忆、AI 召回和可选后台提取。',
    zotero: 'Zotero', zoteroDescription: '这里只配置显式回写所需的 Web API 凭据；本地只读访问与它相互独立。',
    help: '帮助', helpDetail: '指南与新手引导', userGuide: '用户指南', showGettingStarted: '显示新手引导', aboutKnowex: '关于 Knowex', loadingGuide: '正在加载指南...', guideError: '无法加载用户指南',
    notConfigured: '需要配置', savedLocally: '凭据已保存', security: 'API Key 仅在本机加密保存，之后不会回显。', saved: '已保存到本机', credentialSaved: '凭据已安全保存', credentialMissing: '尚未配置回写', leaveBlank: '留空以保留已保存的 Key', enterKey: '输入 API Key', saveZotero: '保存 Zotero 凭据'
  }
}
