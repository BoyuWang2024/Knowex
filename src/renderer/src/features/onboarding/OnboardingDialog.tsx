/**
 * First-run guide for the product workflow: local storage, optional services,
 * Evidence-centered reading, and safe next steps.
 */
import { Bot, BookOpen, Brain, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, FileText, FolderOpen, Highlighter, Search, ShieldCheck, Sparkles, Video, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { useModalFocus } from '../../components/useModalFocus'
import { ONBOARDING_COPY } from './onboarding-copy'

interface Props {
  open: boolean
  workspaceReady: boolean
  onChooseWorkspace(): void
  onOpenDocument(): void
  onOpenZotero(): void
  onOpenVideo(): void
  onOpenUserGuide(): void
  onFinish(): Promise<void>
}

export function OnboardingDialog(props: Props): React.JSX.Element | null {
  const { t, language } = useI18n()
  const copy = ONBOARDING_COPY[language]
  const [step, setStep] = useState(0)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(false)
  useEffect(() => { if (props.open) { setStep(0); setSaveError(false) } }, [props.open])

  const finishThen = async (action?: () => void): Promise<void> => {
    setSaving(true)
    setSaveError(false)
    try {
      await props.onFinish()
      action?.()
    } catch {
      setSaveError(true)
    } finally {
      setSaving(false)
    }
  }
  const dialogRef = useModalFocus(props.open, () => { void finishThen() }, !saving)
  if (!props.open) return null

  const pages = [
    <div className="onboarding-page" tabIndex={0} key="welcome"><div className="onboarding-icon"><Sparkles size={28} /></div><h3>{copy.welcomeTitle}</h3><p>{copy.welcomeBody}</p><div className="onboarding-privacy"><ShieldCheck size={18} /><span>{copy.localFirst}</span></div></div>,
    <div className="onboarding-page" tabIndex={0} key="workspace"><div className="onboarding-icon"><FolderOpen size={28} /></div><h3>{copy.workspaceTitle}</h3><p>{copy.workspaceBody}</p><button type="button" className={`button ${props.workspaceReady ? '' : 'primary'}`} onClick={props.onChooseWorkspace}>{props.workspaceReady ? <CheckCircle2 size={16} /> : <FolderOpen size={16} />}{props.workspaceReady ? copy.workspaceReady : t('app.chooseWorkspace')}</button></div>,
    <div className="onboarding-page" tabIndex={0} key="workflow"><div className="onboarding-icon"><Highlighter size={28} /></div><h3>{copy.workflowTitle}</h3><p>{copy.workflowBody}</p><div className="onboarding-workflow"><WorkflowStep icon={<FileText size={16} />} label={copy.workflowOpen} /><ChevronDown size={17} /><WorkflowStep icon={<Highlighter size={16} />} label={copy.workflowCapture} /><ChevronDown size={17} /><WorkflowStep icon={<Sparkles size={16} />} label={copy.workflowEvidence} /><ChevronDown size={17} /><WorkflowStep icon={<FileText size={16} />} label={copy.workflowNote} /><div className="workflow-branches"><span>{t('evidence.ai')}</span><span>{t('evidence.exa')}</span><span>{copy.remember}</span></div></div></div>,
    <div className="onboarding-page" tabIndex={0} key="services"><div className="onboarding-icon"><CircleHelp size={28} /></div><h3>{copy.servicesTitle}</h3><p>{copy.servicesBody}</p><div className="onboarding-services"><Service icon={<Bot size={17} />} title={copy.aiTitle} body={copy.aiBody} /><Service icon={<Search size={17} />} title={copy.exaTitle} body={copy.exaBody} /><Service icon={<BookOpen size={17} />} title={copy.zoteroTitle} body={copy.zoteroBody} /><Service icon={<Brain size={17} />} title={copy.memoryTitle} body={copy.memoryBody} /></div><div className="onboarding-privacy"><ShieldCheck size={18} /><span>{copy.servicesOptional}</span></div></div>,
    <div className="onboarding-page" tabIndex={0} key="ready"><div className="onboarding-icon"><CheckCircle2 size={28} /></div><h3>{copy.readyTitle}</h3><p>{copy.readyBody}</p><div className="onboarding-ready-actions"><button type="button" className="button primary" disabled={saving} onClick={() => void finishThen(props.onOpenDocument)}><FolderOpen size={16} />{t('welcome.open')}</button><button type="button" className="button" disabled={saving} onClick={() => void finishThen(props.onOpenZotero)}><BookOpen size={16} />{t('app.openZotero')}</button><button type="button" className="button" disabled={saving} onClick={() => void finishThen(props.onOpenVideo)}><Video size={16} />{t('app.videoMode')}</button><button type="button" className="button" disabled={saving} onClick={() => void finishThen(props.onOpenUserGuide)}><CircleHelp size={16} />{copy.openUserGuide}</button></div></div>
  ]
  return (
    <div className="dialog-backdrop onboarding-backdrop">
      <section ref={dialogRef} className="dialog onboarding-dialog" role="dialog" aria-modal="true" aria-label={copy.subtitle}>
        <button type="button" className="onboarding-close" title={copy.skip} disabled={saving} onClick={() => void finishThen()}><X size={18} /></button>
        <div className="onboarding-brand"><span>K</span><div><strong>Knowex</strong><small>{copy.subtitle}</small></div></div>
        <div className="onboarding-progress" role="status" aria-label={language === 'en-US' ? `Step ${step + 1} of ${pages.length}` : `第 ${step + 1} 步，共 ${pages.length} 步`}>{pages.map((_, index) => <i key={index} className={index <= step ? 'active' : ''} />)}</div>
        {pages[step]}
        {saveError && <p className="onboarding-error" role="alert">{copy.saveError}</p>}
        <div className="onboarding-actions"><button type="button" className="button" disabled={step === 0 || saving} onClick={() => setStep((value) => value - 1)}><ChevronLeft size={15} />{copy.previous}</button>{step < pages.length - 1 ? <button type="button" className="button primary" disabled={saving || (step === 1 && !props.workspaceReady)} onClick={() => setStep((value) => value + 1)}>{copy.next}<ChevronRight size={15} /></button> : <button type="button" className="button primary" disabled={saving} onClick={() => void finishThen()}>{copy.finish}</button>}</div>
      </section>
    </div>
  )
}

function Service({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }): React.JSX.Element {
  return <div className="onboarding-service"><span>{icon}</span><div><strong>{title}</strong><small>{body}</small></div></div>
}

function WorkflowStep({ icon, label }: { icon: React.ReactNode; label: string }): React.JSX.Element {
  return <div className="workflow-step">{icon}<strong>{label}</strong></div>
}
