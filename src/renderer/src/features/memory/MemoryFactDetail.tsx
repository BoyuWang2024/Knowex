/** Memory fact detail provides correction, forget, and purge actions through validated Memory IPC commands. */
import type { MemoryFact, MemoryNotability } from '@shared/domain/memory'
import { useI18n } from '../../i18n/I18nProvider'
import { MemorySourceLink } from './MemorySourceLink'
import { MEMORY_TEXT } from './memory-text'

export function MemoryFactDetail({ fact, onChanged }: { fact?: MemoryFact; onChanged(): void }): React.JSX.Element {
  const { language } = useI18n()
  const text = MEMORY_TEXT[language]
  if (!fact) return <div className="memory-detail empty">{text.selectFact}</div>
  const setNotability = async (notability: MemoryNotability): Promise<void> => {
    await window.knowex.memory.updateNotability({ factId: fact.id, notability })
    onChanged()
  }
  return (
    <div className="memory-detail">
      <h3>{fact.claim}</h3>
      <dl>
        <dt>{text.kind}</dt><dd>{text[fact.kind] ?? fact.kind}</dd>
        <dt>{text.scope}</dt><dd>{text[fact.layer] ?? fact.layer}</dd>
        <dt>{text.evidence}</dt><dd>{text[fact.evidenceLevel] ?? fact.evidenceLevel}</dd>
        <dt>{text.status}</dt><dd>{text[fact.state] ?? fact.state}</dd>
        <dt>{text.created}</dt><dd>{new Date(fact.createdAt).toLocaleString(language)}</dd>
      </dl>
      {fact.context && <blockquote>{fact.context}</blockquote>}
      <MemorySourceLink fact={fact} />
      <div className="memory-inline-actions">
        {(['high', 'medium', 'low'] as MemoryNotability[]).map((value) => <button key={value} type="button" className={fact.notability === value ? 'active' : ''} onClick={() => void setNotability(value)}>{text[value]}</button>)}
        <button type="button" onClick={async () => { const claim = window.prompt(text.correctClaim, fact.claim); if (claim) { await window.knowex.memory.correct({ factId: fact.id, claim, reason: text.manualCorrection }); onChanged() } }}>{text.correct}</button>
        <button type="button" onClick={async () => { const reason = window.prompt(text.forgetReason, text.manualForget); if (reason) { await window.knowex.memory.forget({ factId: fact.id, reason }); onChanged() } }}>{text.forget}</button>
        <button type="button" className="danger" onClick={async () => { if (window.prompt(text.typeDeleteToPurge) === 'DELETE') { await window.knowex.memory.purge({ factId: fact.id, confirm: true }); onChanged() } }}>{text.purge}</button>
      </div>
    </div>
  )
}
