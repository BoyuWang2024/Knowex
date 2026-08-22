/** Memory source locator button; requests a safe logical locator from main instead of exposing filesystem paths. */
import { ExternalLink } from 'lucide-react'
import type { MemoryFact } from '@shared/domain/memory'

export function MemorySourceLink({ fact }: { fact: MemoryFact }): React.JSX.Element {
  return (
    <button type="button" className="memory-source-link" onClick={() => void window.knowex.memory.revealSource({ factId: fact.id })}>
      <ExternalLink size={14} />
      <span>{fact.documentId ?? fact.sourceId}</span>
    </button>
  )
}
