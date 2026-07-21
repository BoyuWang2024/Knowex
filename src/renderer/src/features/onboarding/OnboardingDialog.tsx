import { BookOpen, CheckCircle2, ChevronLeft, ChevronRight, FolderOpen, Highlighter, ShieldCheck, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { ZoteroConnectionStatus } from '@shared/domain/models'
import { useI18n } from '../../i18n/I18nProvider'

interface Props {
  open: boolean
  workspaceReady: boolean
  zoteroStatus?: ZoteroConnectionStatus
  checkingZotero: boolean
  onChooseWorkspace(): void
  onCheckZotero(): void
  onFinish(): void
}

export function OnboardingDialog(props: Props): React.JSX.Element | null {
  const { t } = useI18n()
  const [step, setStep] = useState(0)
  useEffect(() => { if (props.open) setStep(0) }, [props.open])
  if (!props.open) return null
  const pages = [
    <div className="onboarding-page" key="workspace"><div className="onboarding-icon"><FolderOpen size={28} /></div><h3>{t('onboarding.workspaceTitle')}</h3><p>{t('onboarding.workspaceBody')}</p><button type="button" className={`button ${props.workspaceReady ? '' : 'primary'}`} onClick={props.onChooseWorkspace}>{props.workspaceReady ? <CheckCircle2 size={16} /> : <FolderOpen size={16} />}{props.workspaceReady ? t('onboarding.workspaceReady') : t('app.chooseWorkspace')}</button></div>,
    <div className="onboarding-page" key="zotero"><div className="onboarding-icon"><BookOpen size={28} /></div><h3>{t('onboarding.zoteroTitle')}</h3><ol><li>{t('zotero.step1')}</li><li>{t('zotero.step2')}</li><li>{t('zotero.step3')}</li><li>{t('onboarding.zoteroReturn')}</li></ol><button type="button" className="button" disabled={props.checkingZotero} onClick={props.onCheckZotero}>{props.zoteroStatus?.state === 'ready' ? <CheckCircle2 size={16} /> : <BookOpen size={16} />}{props.zoteroStatus?.state === 'ready' ? t('onboarding.zoteroReady') : t('zotero.retry')}</button>{props.zoteroStatus && <small className={`onboarding-status ${props.zoteroStatus.state}`}>{props.zoteroStatus.message}</small>}</div>,
    <div className="onboarding-page" key="reading"><div className="onboarding-icon"><Highlighter size={28} /></div><h3>{t('onboarding.readTitle')}</h3><ul><li>{t('onboarding.read1')}</li><li>{t('onboarding.read2')}</li><li>{t('onboarding.read3')}</li></ul><div className="onboarding-privacy"><ShieldCheck size={18} /><span>{t('onboarding.privacy')}</span></div></div>
  ]
  return (
    <div className="dialog-backdrop onboarding-backdrop">
      <section className="dialog onboarding-dialog" role="dialog" aria-modal="true">
        <button type="button" className="onboarding-close" title={t('onboarding.skip')} onClick={props.onFinish}><X size={18} /></button>
        <div className="onboarding-brand"><span>K</span><div><strong>Knowex</strong><small>{t('onboarding.subtitle')}</small></div></div>
        <div className="onboarding-progress">{pages.map((_, index) => <i key={index} className={index <= step ? 'active' : ''} />)}</div>
        {pages[step]}
        <div className="onboarding-actions"><button type="button" className="button" disabled={step === 0} onClick={() => setStep((value) => value - 1)}><ChevronLeft size={15} />{t('onboarding.previous')}</button>{step < pages.length - 1 ? <button type="button" className="button primary" onClick={() => setStep((value) => value + 1)}>{t('onboarding.next')}<ChevronRight size={15} /></button> : <button type="button" className="button primary" onClick={props.onFinish}>{t('onboarding.finish')}</button>}</div>
      </section>
    </div>
  )
}
