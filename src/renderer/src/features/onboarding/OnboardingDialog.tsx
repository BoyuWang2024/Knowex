/**
 * First-run guide for the product workflow: local storage, optional services,
 * Evidence-centered reading, and safe next steps.
 */
import { Bot, BookOpen, Brain, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, FileText, FolderOpen, Highlighter, Search, ShieldCheck, Sparkles, Video, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useI18n } from '../../i18n/I18nProvider'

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
  const { t } = useI18n()
  const [step, setStep] = useState(0)
  const [saving, setSaving] = useState(false)
  useEffect(() => { if (props.open) setStep(0) }, [props.open])
  if (!props.open) return null

  const finishThen = async (action?: () => void): Promise<void> => {
    setSaving(true)
    try {
      await props.onFinish()
      action?.()
    } finally {
      setSaving(false)
    }
  }

  const pages = [
    <div className="onboarding-page" key="welcome"><div className="onboarding-icon"><Sparkles size={28} /></div><h3>{t('onboarding.welcomeTitle')}</h3><p>{t('onboarding.welcomeBody')}</p><div className="onboarding-privacy"><ShieldCheck size={18} /><span>{t('onboarding.localFirst')}</span></div></div>,
    <div className="onboarding-page" key="workspace"><div className="onboarding-icon"><FolderOpen size={28} /></div><h3>{t('onboarding.workspaceTitle')}</h3><p>{t('onboarding.workspaceBody')}</p><button type="button" className={`button ${props.workspaceReady ? '' : 'primary'}`} onClick={props.onChooseWorkspace}>{props.workspaceReady ? <CheckCircle2 size={16} /> : <FolderOpen size={16} />}{props.workspaceReady ? t('onboarding.workspaceReady') : t('app.chooseWorkspace')}</button></div>,
    <div className="onboarding-page" key="services"><div className="onboarding-icon"><CircleHelp size={28} /></div><h3>{t('onboarding.servicesTitle')}</h3><p>{t('onboarding.servicesBody')}</p><div className="onboarding-services"><Service icon={<Bot size={17} />} title={t('onboarding.aiTitle')} body={t('onboarding.aiBody')} /><Service icon={<Search size={17} />} title={t('onboarding.exaTitle')} body={t('onboarding.exaBody')} /><Service icon={<BookOpen size={17} />} title={t('onboarding.zoteroTitle')} body={t('onboarding.zoteroBody')} /><Service icon={<Brain size={17} />} title={t('onboarding.memoryTitle')} body={t('onboarding.memoryBody')} /></div><div className="onboarding-privacy"><ShieldCheck size={18} /><span>{t('onboarding.servicesOptional')}</span></div></div>,
    <div className="onboarding-page" key="workflow"><div className="onboarding-icon"><Highlighter size={28} /></div><h3>{t('onboarding.workflowTitle')}</h3><p>{t('onboarding.workflowBody')}</p><div className="onboarding-workflow"><WorkflowStep icon={<FileText size={16} />} label={t('onboarding.workflowOpen')} /><ChevronDown size={17} /><WorkflowStep icon={<Highlighter size={16} />} label={t('onboarding.workflowCapture')} /><ChevronDown size={17} /><WorkflowStep icon={<Sparkles size={16} />} label={t('onboarding.workflowEvidence')} /><ChevronDown size={17} /><WorkflowStep icon={<FileText size={16} />} label={t('onboarding.workflowNote')} /><div className="workflow-branches"><span>{t('evidence.ai')}</span><span>{t('evidence.exa')}</span><span>{t('onboarding.remember')}</span></div></div></div>,
    <div className="onboarding-page" key="ready"><div className="onboarding-icon"><CheckCircle2 size={28} /></div><h3>{t('onboarding.readyTitle')}</h3><p>{t('onboarding.readyBody')}</p><div className="onboarding-ready-actions"><button type="button" className="button primary" disabled={saving} onClick={() => void finishThen(props.onOpenDocument)}><FolderOpen size={16} />{t('welcome.open')}</button><button type="button" className="button" disabled={saving} onClick={() => void finishThen(props.onOpenZotero)}><BookOpen size={16} />{t('app.openZotero')}</button><button type="button" className="button" disabled={saving} onClick={() => void finishThen(props.onOpenVideo)}><Video size={16} />{t('app.videoMode')}</button><button type="button" className="button" disabled={saving} onClick={() => void finishThen(props.onOpenUserGuide)}><CircleHelp size={16} />{t('onboarding.openUserGuide')}</button></div></div>
  ]
  return (
    <div className="dialog-backdrop onboarding-backdrop">
      <section className="dialog onboarding-dialog" role="dialog" aria-modal="true">
        <button type="button" className="onboarding-close" title={t('onboarding.skip')} disabled={saving} onClick={() => void finishThen()}><X size={18} /></button>
        <div className="onboarding-brand"><span>K</span><div><strong>Knowex</strong><small>{t('onboarding.subtitle')}</small></div></div>
        <div className="onboarding-progress">{pages.map((_, index) => <i key={index} className={index <= step ? 'active' : ''} />)}</div>
        {pages[step]}
        <div className="onboarding-actions"><button type="button" className="button" disabled={step === 0 || saving} onClick={() => setStep((value) => value - 1)}><ChevronLeft size={15} />{t('onboarding.previous')}</button>{step < pages.length - 1 ? <button type="button" className="button primary" disabled={step === 1 && !props.workspaceReady} onClick={() => setStep((value) => value + 1)}>{t('onboarding.next')}<ChevronRight size={15} /></button> : <button type="button" className="button primary" disabled={saving} onClick={() => void finishThen()}>{t('onboarding.finish')}</button>}</div>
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
