/** Reads the installed Codex catalog via metadata-only stdio RPC. No thread,
 * generation, config writes or credentials cross this service boundary. */
import type { AIModelPublic, ModelDiscoveryResult } from '../../shared/domain/models'
import { AI_REASONING_EFFORTS, type AIReasoningEffort } from '../../shared/domain/ai-inference'
import type { LocalProcessRuntime } from '../agent/core/agent-types'
import { NodeLocalProcessRuntime } from '../agent/runtime/local-process-runtime'
import { CodexJsonRpcClient } from '../agent/codex/codex-json-rpc-client'
import { cleanupCliWorkdir, createIsolatedCliWorkdir } from './secure-process-runner'

export class LocalModelDiscovery {
  constructor(private readonly runtime: LocalProcessRuntime = new NodeLocalProcessRuntime()) {}

  async discover(executablePath: string): Promise<ModelDiscoveryResult> {
    const cwd = createIsolatedCliWorkdir()
    let client: CodexJsonRpcClient | undefined
    try {
      const process = await this.runtime.spawn(executablePath, ['app-server', '--listen', 'stdio://'], { cwd, timeoutMs: 30_000, maxStdoutBytes: 500_000, maxStderrBytes: 40_000, diagnosticProvider: 'codex' })
      client = new CodexJsonRpcClient(process, { requestTimeoutMs: 15_000 })
      await client.request('initialize', { clientInfo: { name: 'knowex', title: 'Knowex', version: '0.7.2' }, capabilities: null })
      client.notify('initialized')
      const models = new Map<string, AIModelPublic>(), cursors = new Set<string>()
      let cursor: string | undefined
      for (let page = 0; page < 20; page++) {
        const response = await client.request('model/list', { limit: 100, includeHidden: false, ...(cursor ? { cursor } : {}) }) as { data?: unknown; nextCursor?: unknown }
        if (!response || !Array.isArray(response.data)) throw new Error('Invalid Codex model catalog. / Codex 返回的模型目录无效。')
        for (const raw of response.data) {
          const model = normalizeModel(raw)
          if (model) models.set(model.id, model)
        }
        if (!response.nextCursor) break
        if (typeof response.nextCursor !== 'string' || cursors.has(response.nextCursor) || page === 19) throw new Error('Invalid Codex model catalog cursor.')
        cursor = response.nextCursor; cursors.add(cursor)
      }
      if (!models.size) throw new Error('Codex did not return available models. Sign in to the CLI, then refresh. / Codex 未返回可用模型，请登录 CLI 后刷新。')
      return { success: true, models: [...models.values()], recommendedModelId: [...models.values()].find(model => model.recommended)?.id, source: 'local-cli', message: '已读取本机 Codex 模型目录 / Local Codex model catalog loaded.' }
    } finally {
      await client?.close().catch(() => undefined)
      await cleanupCliWorkdir(cwd)
    }
  }
}

function normalizeModel(raw: unknown): AIModelPublic | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const value = raw as Record<string, unknown>
  const id = typeof value.model === 'string' ? value.model : value.id
  if (value.hidden || typeof id !== 'string' || !id.trim() || id.length > 160 || /[\u0000-\u001f]/.test(id)) return undefined
  const efforts: AIReasoningEffort[] = ['default']
  if (Array.isArray(value.supportedReasoningEfforts)) for (const item of value.supportedReasoningEfforts) {
    const effort = item?.reasoningEffort as AIReasoningEffort
    if (AI_REASONING_EFFORTS.includes(effort) && !efforts.includes(effort)) efforts.push(effort)
  }
  return {
    id, displayName: typeof value.displayName === 'string' ? value.displayName.slice(0, 160) : id,
    provider: 'codex', transport: 'codex-cli', recommended: value.isDefault === true,
    reasoningEfforts: efforts,
    declaredCapabilities: { text: true, image: Array.isArray(value.inputModalities) ? value.inputModalities.includes('image') : undefined }
  }
}
