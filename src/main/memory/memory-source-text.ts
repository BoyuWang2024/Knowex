/** Canonical persisted text for extraction signals, backfill and job execution.
 * Keep the kind-specific serialization identical so freshness hashes agree. */
import type { MemoryExtractionSignalKind } from '../../shared/domain/memory'
import type { RegionRecord } from '../../shared/domain/models'

export function persistedRegionText(region: RegionRecord, kind: MemoryExtractionSignalKind = 'annotation'): string {
  if (kind === 'saved_conversation') return region.note.conversation.map(message => `${message.role}: ${message.content}`).join('\n').trim()
  return [region.note.title, region.note.annotation, region.asset.selectedText].filter(Boolean).join('\n').trim()
}
