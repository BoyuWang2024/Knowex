/** Memory Foundation module ported from the donor line; keep it independent from renderer, IPC, and AI wiring while Markdown remains canonical and PGLite remains derived. */
import type { MemoryFact, MemoryProvenance } from '../../shared/domain/memory'
import { memoryFactSchema } from '../../shared/contracts/schemas/memory'

const START = '<!-- KNOWEX:MEMORY:FACTS:START v=1 -->'
const START_PREFIX = '<!-- KNOWEX:MEMORY:FACTS:START'
const END = '<!-- KNOWEX:MEMORY:FACTS:END -->'

const KNOWN_COLUMNS = [
  'id',
  'claim',
  'kind',
  'slot_key',
  'entities',
  'confidence',
  'visibility',
  'notability',
  'state',
  'state_reason',
  'evidence',
  'valid_from',
  'valid_until',
  'provenance',
  'superseded_by',
  'created_at',
  'context'
] as const

type KnownColumn = typeof KNOWN_COLUMNS[number]

export interface FactsFenceDiagnostic {
  code: 'invalid_row'
  row: number
  message: string
}

export interface ParseFactsFenceResult {
  facts: MemoryFact[]
  diagnostics: FactsFenceDiagnostic[]
  unknownColumnsByFactId: Record<string, Record<string, string>>
}

export interface RenderFactsFenceOptions {
  unknownColumnsByFactId?: Record<string, Record<string, string>>
}

export function renderFactsFence(facts: MemoryFact[], options: RenderFactsFenceOptions = {}): string {
  const unknownColumns = collectUnknownColumns(facts, options.unknownColumnsByFactId ?? {})
  const columns = [...KNOWN_COLUMNS, ...unknownColumns]
  const header = `| ${columns.join(' | ')} |`
  const separator = `|${columns.map((column) => column === 'confidence' ? '---:' : '---').join('|')}|`
  const rows = facts.map((fact) => {
    const known = factToCells(fact)
    const unknown = options.unknownColumnsByFactId?.[fact.id] ?? {}
    return `| ${columns.map((column) => escapeCell(known[column as KnownColumn] ?? unknown[column] ?? '')).join(' | ')} |`
  })
  return `${START}\n${header}\n${separator}\n${rows.join('\n')}${rows.length ? '\n' : ''}${END}`
}

export function parseFactsFence(markdown: string): ParseFactsFenceResult {
  const startMatches = [...markdown.matchAll(/<!-- KNOWEX:MEMORY:FACTS:START\b[^>]*-->/g)]
  const endMatches = [...markdown.matchAll(/<!-- KNOWEX:MEMORY:FACTS:END -->/g)]
  if (startMatches.length > 1 || endMatches.length > 1) throw new Error('Duplicate Memory facts fence.')
  if (startMatches.length === 0 && endMatches.length === 0) return { facts: [], diagnostics: [], unknownColumnsByFactId: {} }
  if (startMatches.length !== 1 || endMatches.length !== 1) throw new Error('Incomplete Memory facts fence.')
  const startText = startMatches[0][0]
  if (startText !== START) {
    if (startText.startsWith(START_PREFIX)) throw new Error('Unsupported Memory facts fence version.')
    throw new Error('Invalid Memory facts fence.')
  }
  const start = startMatches[0].index ?? -1
  const end = endMatches[0].index ?? -1
  if (end < start) throw new Error('Incomplete Memory facts fence.')
  const body = markdown.slice(start + startText.length, end).trim()
  if (!body) return { facts: [], diagnostics: [], unknownColumnsByFactId: {} }
  const lines = body.split(/\r?\n/).filter((line) => line.trim())
  if (lines.length < 2) throw new Error('Memory facts fence is missing a table header.')
  const headers = splitRow(lines[0]).map(normalizeHeader)
  const missing = KNOWN_COLUMNS.filter((column) => !headers.includes(column))
  if (missing.length) throw new Error(`Memory facts fence is missing required header: ${missing[0]}.`)
  const facts: MemoryFact[] = []
  const diagnostics: FactsFenceDiagnostic[] = []
  const unknownColumnsByFactId: Record<string, Record<string, string>> = {}
  const seen = new Set<string>()
  for (let rowIndex = 2; rowIndex < lines.length; rowIndex += 1) {
    try {
      const values = splitRow(lines[rowIndex])
      const row: Record<string, string> = {}
      headers.forEach((header, index) => { row[header] = values[index] ?? '' })
      const fact = rowToFact(row)
      if (seen.has(fact.id)) throw new Error(`Duplicate fact ID ${fact.id}.`)
      seen.add(fact.id)
      facts.push(fact)
      const unknown = Object.fromEntries(headers
        .filter((header) => !KNOWN_COLUMNS.includes(header as KnownColumn))
        .map((header) => [header, row[header] ?? ''])
        .filter(([, value]) => value !== ''))
      if (Object.keys(unknown).length) unknownColumnsByFactId[fact.id] = unknown
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('Duplicate fact ID')) throw new Error(`Duplicate fact ID in Memory facts fence.`)
      diagnostics.push({ code: 'invalid_row', row: rowIndex + 1, message: error instanceof Error ? error.message : 'Invalid Memory row.' })
    }
  }
  return { facts, diagnostics, unknownColumnsByFactId }
}

export function replaceFactsFence(existing: string, facts: MemoryFact[], options: RenderFactsFenceOptions = {}): string {
  const rendered = renderFactsFence(facts, options)
  const start = existing.indexOf(START_PREFIX)
  const end = existing.indexOf(END)
  if (start < 0 || end < start) return `${existing.trimEnd()}\n\n${rendered}\n`
  return `${existing.slice(0, start)}${rendered}${existing.slice(end + END.length)}`
}

function factToCells(fact: MemoryFact): Record<KnownColumn, string> {
  return {
    id: fact.id,
    claim: fact.claim,
    kind: fact.kind,
    slot_key: fact.slotKey ?? '',
    entities: fact.entitySlugs.join(','),
    confidence: fact.confidence.toFixed(3),
    visibility: fact.visibility,
    notability: fact.notability,
    state: fact.state,
    state_reason: fact.stateReason ?? '',
    evidence: fact.evidenceLevel,
    valid_from: fact.validFrom ?? '',
    valid_until: fact.validUntil ?? '',
    provenance: encodeProvenance(fact.provenance),
    superseded_by: fact.supersededBy ?? '',
    created_at: fact.createdAt,
    context: fact.context ?? ''
  }
}

function rowToFact(row: Record<string, string>): MemoryFact {
  const provenance = decodeProvenance(row.provenance)
  return memoryFactSchema.parse({
    id: row.id,
    layer: inferLayer(row.visibility, provenance.sourceId, provenance.documentId),
    sourceId: provenance.sourceId,
    documentId: provenance.documentId,
    claim: row.claim,
    kind: row.kind,
    slotKey: blankToUndefined(row.slot_key),
    entitySlugs: row.entities ? row.entities.split(',').map((entity) => entity.trim()).filter(Boolean) : [],
    confidence: Number(row.confidence),
    visibility: row.visibility,
    notability: row.notability,
    state: row.state,
    stateReason: blankToUndefined(row.state_reason),
    evidenceLevel: row.evidence,
    validFrom: blankToUndefined(row.valid_from),
    validUntil: blankToUndefined(row.valid_until),
    provenance,
    supersededBy: blankToUndefined(row.superseded_by),
    createdAt: row.created_at,
    context: blankToUndefined(row.context)
  })
}

function inferLayer(visibility: string, sourceId: string, documentId?: string): 'profile' | 'workspace' | 'research' {
  if (sourceId.startsWith('brain_')) return 'profile'
  if (documentId) return 'research'
  return 'workspace'
}

function encodeProvenance(provenance: MemoryProvenance): string {
  const pairs: [string, string | number | undefined][] = [
    ['source', provenance.sourceId],
    ['document', provenance.documentId],
    ['region', provenance.regionId],
    ['page', provenance.pageOrSlide],
    ['message', provenance.messageId],
    ['evidence_sha256', provenance.evidenceSha256],
    // Additive provenance metadata keeps existing v1 table headers readable.
    ['superseded_claim_hashes', provenance.supersededClaimHashes?.join(',')]
  ]
  return [provenance.type, ...pairs.filter(([, value]) => value !== undefined && value !== '').map(([key, value]) => `${key}=${encodeURIComponent(String(value))}`)].join(';')
}

function decodeProvenance(value: string): MemoryProvenance {
  const [type, ...parts] = value.split(';')
  const data = new Map<string, string>()
  for (const part of parts) {
    const separator = part.indexOf('=')
    if (separator < 0) continue
    data.set(part.slice(0, separator), decodeURIComponent(part.slice(separator + 1)))
  }
  return {
    type: type as MemoryProvenance['type'],
    sourceId: data.get('source') ?? '',
    documentId: blankToUndefined(data.get('document') ?? ''),
    regionId: blankToUndefined(data.get('region') ?? ''),
    pageOrSlide: data.has('page') ? Number(data.get('page')) : undefined,
    messageId: blankToUndefined(data.get('message') ?? ''),
    evidenceSha256: data.get('evidence_sha256') ?? '',
    supersededClaimHashes: data.has('superseded_claim_hashes') ? data.get('superseded_claim_hashes')!.split(',') : undefined
  }
}

function collectUnknownColumns(facts: MemoryFact[], unknownByFactId: Record<string, Record<string, string>>): string[] {
  const columns: string[] = []
  for (const fact of facts) {
    for (const column of Object.keys(unknownByFactId[fact.id] ?? {})) {
      const normalized = normalizeHeader(column)
      if (!KNOWN_COLUMNS.includes(normalized as KnownColumn) && !columns.includes(normalized)) columns.push(normalized)
    }
  }
  return columns
}

function splitRow(row: string): string[] {
  const trimmed = row.trim().replace(/^\|/, '').replace(/\|$/, '')
  const cells: string[] = []
  let current = ''
  let escaped = false
  for (const char of trimmed) {
    if (escaped) {
      current += char
      escaped = false
      continue
    }
    if (char === '\\') {
      escaped = true
      continue
    }
    if (char === '|') {
      cells.push(unescapeCell(current.trim()))
      current = ''
      continue
    }
    current += char
  }
  cells.push(unescapeCell(current.trim()))
  return cells
}

function escapeCell(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('|', '\\|').replaceAll('\n', '<br>')
}

function unescapeCell(value: string): string {
  return value.replaceAll('<br>', '\n')
}

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replaceAll('-', '_').replace(/\s+/g, '_')
}

function blankToUndefined(value: string): string | undefined {
  return value.trim() ? value : undefined
}
