/** Converts persisted Region changes into locator-only Memory extraction signals; source text is hashed for freshness but never published to the queue. */
import type { MemoryExtractionSignalKind, MemorySettings, MemorySignal } from '../../shared/domain/memory'
import type { RegionRecord } from '../../shared/domain/models'
import { decideMemoryExtractionEligibility, sha256 } from './memory-eligibility'

export interface MemorySignalSink {
  publish(signal: MemorySignal): Promise<void>
}

export interface MemorySignalServiceOptions {
  sink: MemorySignalSink
  idFactory?: () => string
  now?: () => string
}

export class MemorySignalService {
  private readonly idFactory: () => string
  private readonly now: () => string

  constructor(private readonly options: MemorySignalServiceOptions) {
    this.idFactory = options.idFactory ?? (() => `msig_${crypto.randomUUID()}`)
    this.now = options.now ?? (() => new Date().toISOString())
  }

  async publishRegionUpdate(previous: RegionRecord, updated: RegionRecord): Promise<MemorySignal[]> {
    const signals: MemorySignal[] = []
    const annotationText = [updated.note.title, updated.note.annotation, updated.asset.selectedText].filter(Boolean).join('\n')
    const previousAnnotationHash = sha256([previous.note.title, previous.note.annotation, previous.asset.selectedText].filter(Boolean).join('\n').trim())
    signals.push(...await this.maybePublish({
      kind: 'annotation',
      documentId: updated.asset.anchor.documentId,
      regionId: updated.note.id,
      text: annotationText,
      previousHash: previousAnnotationHash
    }))

    const conversationText = updated.note.conversation.map((message) => `${message.role}: ${message.content}`).join('\n')
    const previousConversationHash = sha256(previous.note.conversation.map((message) => `${message.role}: ${message.content}`).join('\n').trim())
    signals.push(...await this.maybePublish({
      kind: 'saved_conversation',
      documentId: updated.asset.anchor.documentId,
      regionId: updated.note.id,
      text: conversationText,
      previousHash: previousConversationHash
    }))
    return signals
  }

  async publishZoteroImports(records: RegionRecord[]): Promise<MemorySignal[]> {
    const signals: MemorySignal[] = []
    for (const record of records) {
      signals.push(...await this.maybePublish({
        kind: 'zotero_import',
        documentId: record.asset.anchor.documentId,
        regionId: record.note.id,
        text: [record.note.title, record.note.annotation, record.asset.selectedText].filter(Boolean).join('\n')
      }))
    }
    return signals
  }

  private async maybePublish(input: { kind: MemorySignal['kind']; documentId: string; regionId: string; text: string; previousHash?: string }): Promise<MemorySignal[]> {
    const decision = decideMemoryExtractionEligibility({ kind: input.kind, persisted: true, text: input.text, previousHash: input.previousHash })
    if (!decision.eligible) return []
    const signal: MemorySignal = {
      id: this.idFactory(),
      kind: input.kind,
      documentId: input.documentId,
      regionId: input.regionId,
      contentHash: decision.contentHash,
      reasonCode: decision.reason,
      createdAt: this.now()
    }
    await this.options.sink.publish(signal)
    return [signal]
  }
}

export function shouldQueueMemorySignal(settings: MemorySettings, kind: MemoryExtractionSignalKind): boolean {
  const enabledForSource = kind === 'annotation'
    ? settings.backgroundExtraction.annotations
    : kind === 'saved_conversation'
      ? settings.backgroundExtraction.savedConversations
      : settings.backgroundExtraction.zoteroImports
  return settings.enabled
    && settings.backgroundExtraction.enabled
    && !settings.backgroundExtraction.paused
    && enabledForSource
    && Boolean(settings.extractionConnectionId)
}
