/** Canonical Memory store that commits facts to Markdown first and treats PGLite as rebuildable derived state. */
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import type { CorrectMemoryInput, ForgetMemoryInput, GetMemoryFactInput, MemoryFact, MemoryMutationResult, PurgeMemoryInput, RememberMemoryInput, UpdateMemoryNotabilityInput } from '../../shared/domain/memory'
import { AtomicMarkdownEditor } from './atomic-markdown-editor'
import { parseFactsFence, replaceFactsFence } from './facts-fence'
import type { MemoryIndexPort } from './memory-index'
import { sha256Text as sha256Markdown } from './memory-projection'
import type { MemorySourceRegistry } from './memory-source-registry'
import { MemoryScopeRouter } from './memory-scope-router'
import { resolvePathInsideRoot } from './memory-path-policy'
import { decideMemoryCandidateDedup, hashMemoryClaim } from './memory-dedup'

export interface MemoryMarkdownStoreOptions {
  router: MemoryScopeRouter
  editor?: AtomicMarkdownEditor
  editorFactory?: (root: string) => AtomicMarkdownEditor
  index?: MemoryIndexPort
  sourceRegistry?: MemorySourceRegistry
  idFactory?: () => string
  now?: () => string
}

export class MemoryMarkdownStore {
  private readonly factPaths = new Map<string, { root: string; filePath: string }>()
  private readonly knownPaths = new Map<string, string>()
  private readonly idFactory: () => string
  private readonly now: () => string

  constructor(private readonly options: MemoryMarkdownStoreOptions) {
    this.idFactory = options.idFactory ?? (() => `mem_${crypto.randomUUID()}`)
    this.now = options.now ?? (() => new Date().toISOString())
  }

  async remember(input: RememberMemoryInput): Promise<MemoryMutationResult> {
    const route = await this.options.router.resolve(input)
    let fact: MemoryFact = {
      id: this.idFactory(),
      layer: route.layer,
      sourceId: route.sourceId,
      documentId: route.documentId,
      claim: input.claim.trim(),
      kind: input.kind,
      slotKey: input.slotKey,
      entitySlugs: input.entitySlugs ?? [],
      confidence: input.confidence ?? 1,
      notability: input.notability ?? 'medium',
      visibility: input.visibility ?? (route.layer === 'profile' ? 'private' : 'source'),
      state: 'active',
      evidenceLevel: input.evidenceLevel ?? 'user_assertion',
      validFrom: input.validFrom ?? this.now(),
      provenance: {
        type: input.provenance?.type ?? (route.layer === 'research' ? 'annotation' : 'manual'),
        sourceId: route.provenance.sourceId,
        documentId: route.provenance.documentId,
        regionId: route.provenance.regionId,
        pageOrSlide: route.provenance.pageOrSlide,
        evidenceSha256: input.provenance?.evidenceSha256 ?? sha256Text([input.claim, input.context, route.documentId, route.provenance.regionId].filter(Boolean).join('\n'))
      },
      createdAt: this.now(),
      context: input.context
    }
    // Dedup under the canonical file lock, after resolving the current source.
    // Equal claims from another paper, workspace or evidence region stay distinct.
    let deduplicated = false
    const projectionReady = await this.writeFacts(route.root, route.filePath, route.sourceId, (facts) => {
      // The queue's earlier read can race with a correction or forget action.
      // Recheck the same authoritative rule under the canonical file lock.
      const automatic = fact.layer === 'research' && fact.provenance.type === 'automatic_extraction'
        ? decideMemoryCandidateDedup(fact, facts, { sourceId: fact.sourceId, documentId: fact.documentId!, regionId: fact.provenance.regionId }) : undefined
      const duplicate = automatic ? facts.find(existing => existing.id === automatic.factId) : facts.find(existing => existing.state === 'active'
        && existing.sourceId === fact.sourceId && existing.layer === fact.layer
        && existing.documentId === fact.documentId && existing.provenance.regionId === fact.provenance.regionId
        && existing.kind === fact.kind && existing.slotKey === fact.slotKey && existing.claim.trim() === fact.claim)
      if (duplicate) { fact = duplicate; deduplicated = true; return facts }
      return [...facts, fact]
    })
    this.track(fact.id, route.root, route.filePath)
    return { ...await this.indexFact(fact, projectionReady), ...(deduplicated ? { deduplicated: true } : {}) }
  }

  async getFact(input: GetMemoryFactInput): Promise<MemoryFact | undefined> {
    return (await this.findFact(input.factId))?.fact
  }

  /** Main-only canonical locator. Revalidate the filesystem boundary before an
   * OS reveal; cached IDs cannot escape the current registry scope. */
  async locateSource(input: GetMemoryFactInput): Promise<{ fact: MemoryFact; filePath: string }> {
    const found = await this.findFact(input.factId)
    if (!found) throw new Error('Memory fact not found.')
    const path = await resolvePathInsideRoot({ root: found.root, targetPath: found.filePath })
    return { fact: found.fact, filePath: path.targetRealPath }
  }

  async correct(input: CorrectMemoryInput): Promise<MemoryMutationResult> {
    return await this.mutateExisting(input.factId, (fact) => ({
      ...fact,
      claim: input.claim.trim(),
      evidenceLevel: 'user_assertion',
      stateReason: input.reason,
      provenance: { ...fact.provenance, type: 'manual_correction', supersededClaimHashes: [...new Set([...(fact.provenance.supersededClaimHashes ?? []), hashMemoryClaim(fact.claim)])] }
    }))
  }

  async updateNotability(input: UpdateMemoryNotabilityInput): Promise<MemoryMutationResult> {
    return await this.mutateExisting(input.factId, (fact) => ({ ...fact, notability: input.notability }))
  }

  async forget(input: ForgetMemoryInput): Promise<MemoryMutationResult> {
    return await this.mutateExisting(input.factId, (fact) => ({
      ...fact,
      state: 'forgotten',
      stateReason: input.reason,
      validUntil: this.now()
    }))
  }

  async purge(input: PurgeMemoryInput): Promise<MemoryMutationResult> {
    const found = await this.findFact(input.factId)
    if (!found) throw new Error('Memory fact not found.')
    const projectionReady = await this.writeFacts(found.root, found.filePath, found.fact.sourceId, (facts) => facts.filter((fact) => fact.id !== input.factId))
    this.factPaths.delete(input.factId)
    try {
      await this.options.index?.deleteFact(input.factId)
      return { factId: input.factId, status: projectionReady ? 'committed' : 'pending_reconcile' }
    } catch {
      return { factId: input.factId, status: 'pending_reconcile' }
    }
  }

  async scan(): Promise<MemoryFact[]> {
    const facts: MemoryFact[] = []
    for (const [filePath, root] of this.scanCandidates()) {
      const parsed = parseFactsFence(await readTextIfExists(filePath))
      for (const fact of parsed.facts) {
        this.track(fact.id, root, filePath)
        facts.push(fact)
      }
    }
    return facts
  }

  private async mutateExisting(factId: string, mutate: (fact: MemoryFact) => MemoryFact): Promise<MemoryMutationResult> {
    const found = await this.findFact(factId)
    if (!found) throw new Error('Memory fact not found.')
    let updated: MemoryFact | undefined
    const projectionReady = await this.writeFacts(found.root, found.filePath, found.fact.sourceId, (facts) => facts.map((fact) => {
      if (fact.id !== factId) return fact
      updated = mutate(fact)
      return updated
    }))
    if (!updated) throw new Error('Memory fact not found.')
    return await this.indexFact(updated, projectionReady)
  }

  /** Commit canonical text first. A false result means only the disposable
   * projection needs repair; callers must not misreport the saved fact as lost. */
  private async writeFacts(root: string, filePath: string, sourceId: string, mutate: (facts: MemoryFact[]) => MemoryFact[]): Promise<boolean> {
    await this.editorFor(root).update({
      root,
      targetPath: filePath,
      transform: (existing) => {
        const parsed = parseFactsFence(existing)
        // Partial parsing is useful for read-only recovery, but rewriting only
        // those rows would silently discard the user's invalid canonical data.
        if (parsed.diagnostics.length) throw new Error('记忆文件含无效事实行，请先修复文件后重试。 / Memory contains invalid fact rows; repair the source file before saving.')
        return replaceFactsFence(existing || '# Knowex Memory\n', mutate(parsed.facts), { unknownColumnsByFactId: parsed.unknownColumnsByFactId })
      }
    })
    this.knownPaths.set(filePath, root)
    try {
      const markdown = await readTextIfExists(filePath)
      const parsed = parseFactsFence(markdown)
      const layer = parsed.facts[0]?.layer
      if (layer) await this.options.sourceRegistry?.register({
        sourceId, root, filePath,
        kind: layer === 'profile' ? 'profile' : layer === 'workspace' ? 'workspace' : 'research',
        documentId: parsed.facts[0]?.documentId
      })
      // Keep the resolved identity even when the last fact was removed: an
      // empty canonical fence must replace all previous projections as well.
      await this.options.index?.replaceFileProjection?.({
        sourceId,
        filePath,
        fileSha256: sha256Markdown(markdown),
        fenceVersion: 1,
        facts: parsed.facts,
        snippets: []
      })
      return true
    } catch {
      return false
    }
  }

  private async findFact(factId: string): Promise<{ fact: MemoryFact; root: string; filePath: string } | undefined> {
    const known = this.factPaths.get(factId)
    const allowed = this.scanCandidates()
    const candidates = known && allowed.some(([filePath, root]) => filePath === known.filePath && root === known.root)
      ? [[known.filePath, known.root] as const] : allowed
    for (const [filePath, root] of candidates) {
      const parsed = parseFactsFence(await readTextIfExists(filePath))
      const fact = parsed.facts.find((item) => item.id === factId)
      if (fact) {
        this.track(fact.id, root, filePath)
        return { fact, root, filePath }
      }
    }
    return undefined
  }

  private async indexFact(fact: MemoryFact, projectionReady: boolean): Promise<MemoryMutationResult> {
    if (!projectionReady) return { fact, factId: fact.id, status: 'pending_reconcile' }
    try {
      if (!this.options.index?.replaceFileProjection) await this.options.index?.upsertFact(fact)
      return { fact, factId: fact.id, status: 'committed' }
    } catch {
      return { fact, factId: fact.id, status: 'pending_reconcile' }
    }
  }

  private track(factId: string, root: string, filePath: string): void {
    this.factPaths.set(factId, { root, filePath })
    this.knownPaths.set(filePath, root)
  }

  private scanCandidates(): Array<readonly [string, string]> {
    if (!this.options.sourceRegistry) return [...this.knownPaths.entries()]
    return this.options.sourceRegistry.list().filter(source => !source.trashed).map(source => [source.filePath, source.root] as const)
  }

  private editorFor(root: string): AtomicMarkdownEditor {
    return this.options.editorFactory?.(root) ?? this.options.editor ?? new AtomicMarkdownEditor()
  }
}

function sha256Text(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex')
}

async function readTextIfExists(path: string): Promise<string> {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return ''
    throw error
  }
}
