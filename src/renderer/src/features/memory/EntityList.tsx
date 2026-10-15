/** Memory entity list displays grouped fact references returned by the Memory backend. */
import type { MemoryEntityResult } from '@shared/domain/memory'
import type { AppLanguage } from '@shared/domain/models'
import { MEMORY_TEXT } from './memory-text'

export function EntityList({ result, language, selectedSlug, onOpen }: { result?: MemoryEntityResult; language: AppLanguage; selectedSlug?: string; onOpen(slug: string): void }): React.JSX.Element {
  const text = MEMORY_TEXT[language]
  if (!result || result.entities.length === 0) return <p className="empty-copy">{text.noEntities}</p>
  return <div className="entity-list">{result.entities.map((entity) => <button key={entity.slug} type="button" aria-pressed={selectedSlug === entity.slug} onClick={() => onOpen(entity.slug)}><strong>{entity.displayName}</strong><span>{text.factCount.replace('{count}', String(entity.factIds.length))}</span></button>)}</div>
}
