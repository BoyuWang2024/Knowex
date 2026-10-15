/** Memory fact detail edits canonical facts through validated IPC. In-app forms
 * replace unsupported Electron prompts, preserve failed drafts and require an
 * explicit DELETE confirmation before irreversible removal. */
import { useState } from 'react'
import type { MemoryFact, MemoryMutationResult, MemoryNotability } from '@shared/domain/memory'
import { MEMORY_LIMITS } from '@shared/domain/memory'
import { useI18n } from '../../i18n/I18nProvider'
import { MemorySourceLink } from './MemorySourceLink'
import { MEMORY_TEXT } from './memory-text'

export function MemoryFactDetail({ fact, onChanged }: { fact?: MemoryFact; onChanged(): Promise<void> }): React.JSX.Element {
  const { language } = useI18n()
  const text = MEMORY_TEXT[language]
  const [action, setAction] = useState<'correct' | 'forget' | 'purge'>()
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [receipt, setReceipt] = useState<string>()
  if (!fact) return <div className="memory-detail empty">{text.selectFact}</div>

  const mutate = async (operation: () => Promise<MemoryMutationResult>): Promise<void> => {
    setBusy(true)
    setError(undefined)
    setReceipt(undefined)
    try {
      const result = await operation()
      setAction(undefined)
      setReceipt(result.status === 'pending_reconcile' ? text.savedPendingIndex : text.saved)
      await onChanged()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
    }
  }
  const begin = (next: 'correct' | 'forget' | 'purge'): void => {
    setAction(next)
    setDraft(next === 'correct' ? fact.claim : next === 'forget' ? text.manualForget : '')
    setError(undefined)
    setReceipt(undefined)
  }
  const submit = (): void => {
    if (busy || !draft.trim()) return
    if (action === 'correct') void mutate(() => window.knowex.memory.correct({ factId: fact.id, claim: draft.trim(), reason: text.manualCorrection }))
    if (action === 'forget') void mutate(() => window.knowex.memory.forget({ factId: fact.id, reason: draft.trim() }))
    if (action === 'purge' && draft === 'DELETE') void mutate(() => window.knowex.memory.purge({ factId: fact.id, confirm: true }))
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
      <div className="memory-inline-actions" aria-label={text.notability}>
        <span>{text.notability}</span>
        {(['high', 'medium', 'low'] as MemoryNotability[]).map((value) => <button key={value} type="button" disabled={busy || Boolean(action)} aria-pressed={fact.notability === value} className={fact.notability === value ? 'active' : ''} onClick={() => void mutate(() => window.knowex.memory.updateNotability({ factId: fact.id, notability: value }))}>{text[value]}</button>)}
      </div>
      <div className="memory-inline-actions">
        <button type="button" disabled={busy} onClick={() => begin('correct')}>{text.correct}</button>
        <button type="button" disabled={busy || fact.state === 'forgotten'} onClick={() => begin('forget')}>{text.forget}</button>
        <button type="button" disabled={busy} className="danger" onClick={() => begin('purge')}>{text.purge}</button>
      </div>
      {action && <form className="memory-fact-form" onSubmit={(event) => { event.preventDefault(); submit() }}>
        <label className="field">
          <span>{action === 'correct' ? text.correctClaim : action === 'forget' ? text.forgetReason : text.typeDeleteToPurge}</span>
          {action === 'correct'
            ? <textarea key={action} autoFocus rows={4} maxLength={MEMORY_LIMITS.claimMax} disabled={busy} value={draft} onChange={(event) => setDraft(event.target.value)} />
            : <input key={action} autoFocus maxLength={action === 'forget' ? MEMORY_LIMITS.stateReasonMax : 6} disabled={busy} autoComplete="off" value={draft} onChange={(event) => setDraft(event.target.value)} />}
        </label>
        {action === 'forget' && <p>{text.forgetHint}</p>}
        {action === 'purge' && <p>{text.purgeHint}</p>}
        <div className="memory-inline-actions">
          <button type="submit" className={action === 'purge' ? 'danger' : 'button primary'} disabled={busy || !draft.trim() || (action === 'purge' && draft !== 'DELETE')}>{busy ? text.saving : action === 'correct' ? text.saveCorrection : action === 'forget' ? text.confirmForget : text.confirmPurge}</button>
          <button type="button" disabled={busy} onClick={() => setAction(undefined)}>{text.cancel}</button>
        </div>
      </form>}
      {error && <p className="inline-error" role="alert">{error}</p>}
      {receipt && <p role="status">{receipt}</p>}
    </div>
  )
}
