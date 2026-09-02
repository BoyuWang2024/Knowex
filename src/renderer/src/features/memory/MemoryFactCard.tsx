/** Compact Memory fact row used by search results; it displays labels but no source file paths. */
import type { MemoryFact } from '@shared/domain/memory'
import type { AppLanguage } from '@shared/domain/models'
import { MEMORY_TEXT } from './memory-text'

export function MemoryFactCard({ fact, selected, language, onSelect }: { fact: MemoryFact; selected: boolean; language: AppLanguage; onSelect(): void }): React.JSX.Element {
  const text = MEMORY_TEXT[language]
  return (
    <button type="button" className={`memory-fact-card ${selected ? 'active' : ''}`} onClick={onSelect}>
      <strong>{fact.claim}</strong>
      <span>{text[fact.kind] ?? fact.kind} / {text[fact.layer] ?? fact.layer} / {text[fact.state] ?? fact.state}</span>
    </button>
  )
}
