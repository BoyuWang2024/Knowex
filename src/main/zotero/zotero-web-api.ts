/** Explicit Zotero exports serialize per source document. Network responses and
 * their local receipts remain bound to the initiating workspace, never the
 * workspace selected while a request was in flight. */
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { annotationKind, type DocumentRecord, type RegionRecord } from '../../shared/domain/models'
import { ConfigStore } from '../storage/config-store'
import { WorkspaceRepository } from '../storage/workspace-repository'

interface ZoteroWriteResponse { successful?: Record<string, { key?: string }>; success?: Record<string, string>; failed?: Record<string, { message?: string }> }
interface ZoteroWebItem { data?: Record<string, unknown> & { version?: number } }

const WEB_API = 'https://api.zotero.org'

export class ZoteroWebApi {
  private readonly exports = new Map<string, Promise<number>>()
  private readonly pendingReceipts = new Map<string, { documentId: string; parentItemKey: string; noteKey: string; workspacePath: string }>()
  constructor(private readonly config: ConfigStore, private readonly repository: WorkspaceRepository) {}

  async exportDocument(documentId: string, expectedWorkspacePath?: string): Promise<number> {
    const workspacePath = await this.repository.ensureWorkspace()
    if (expectedWorkspacePath && expectedWorkspacePath !== workspacePath) throw new Error('Workspace changed while preparing Zotero export. / 准备 Zotero 导出时工作区已切换。')
    const normalized = resolve(workspacePath)
    const owner = `${process.platform === 'win32' ? normalized.toLowerCase() : normalized}\0${documentId}`
    const next = (this.exports.get(owner) ?? Promise.resolve()).catch(() => undefined).then(async () => {
      // Repair a confirmed remote creation before allowing another create. The
      // error includes its key for manual recovery if the app is restarted.
      await this.saveReceipt(owner)
      await this.assertWorkspace(workspacePath)
      return this.exportAt(documentId, workspacePath, owner)
    })
    this.exports.set(owner, next)
    try { return await next }
    finally { if (this.exports.get(owner) === next) this.exports.delete(owner) }
  }

  private async exportAt(documentId: string, workspacePath: string, owner: string): Promise<number> {
    const [document, allRegions, credentials] = await Promise.all([
      this.repository.getDocument(documentId, workspacePath),
      this.repository.listRegions(documentId, workspacePath),
      this.config.getZoteroCredentials()
    ])
    if (!document.zoteroParentItemKey) throw new Error('当前 PDF 没有关联的 Zotero 父文献，无法确定导出位置。')
    const regions = allRegions.filter((region) => region.asset.externalSource !== 'zotero')
    if (!regions.length) return 0
    await this.assertWorkspace(workspacePath)
    const payload = {
      itemType: 'note',
      parentItem: document.zoteroParentItemKey,
      note: renderZoteroNote(document, regions),
      tags: [{ tag: 'Knowex' }],
      collections: [],
      relations: {}
    }

    let noteKey = document.zoteroExportNoteKey
    if (noteKey) {
      const current = await this.request(`${WEB_API}/users/${credentials.userId}/items/${noteKey}`, credentials.apiKey, { allowNotFound: true })
      if (current) {
        const body = await current.json() as ZoteroWebItem
        const data = { ...(body.data ?? {}), ...payload, key: noteKey, version: body.data?.version }
        await this.assertWorkspace(workspacePath)
        await this.request(`${WEB_API}/users/${credentials.userId}/items/${noteKey}`, credentials.apiKey, { method: 'PUT', body: JSON.stringify(data) })
        return regions.length
      }
      noteKey = undefined
    }

    await this.assertWorkspace(workspacePath)
    const response = await this.request(`${WEB_API}/users/${credentials.userId}/items`, credentials.apiKey, {
      method: 'POST',
      body: JSON.stringify([payload]),
      writeToken: randomUUID().replaceAll('-', '').slice(0, 32)
    })
    const result = await response?.json() as ZoteroWriteResponse
    // Accept the full successful-item result and the older key-only response.
    // A malformed key must not become a persisted URL component on retry.
    const created = result.successful?.['0']?.key ?? result.success?.['0']
    if (typeof created !== 'string' || !/^[A-Z0-9]{8}$/i.test(created)) throw new Error(result.failed?.['0']?.message || 'Zotero 没有返回有效的新建笔记条目 ID。')
    this.pendingReceipts.set(owner, { documentId, parentItemKey: document.zoteroParentItemKey, noteKey: created, workspacePath })
    await this.saveReceipt(owner)
    return regions.length
  }

  private async saveReceipt(owner: string): Promise<void> {
    const receipt = this.pendingReceipts.get(owner)
    if (!receipt) return
    try {
      await this.repository.recordZoteroExport(receipt.documentId, receipt.parentItemKey, receipt.noteKey, receipt.workspacePath)
      this.pendingReceipts.delete(owner)
    } catch (cause) {
      throw new Error(`Zotero 已创建笔记 ${receipt.noteKey}，但本地回执未保存。请解除工作区文件占用后在本次会话中重试；若已重启，请先检查 Zotero 中的该笔记，避免重复创建。 / Zotero created note ${receipt.noteKey}; the local receipt could not be saved. Retry in this session after fixing workspace access. If restarted, check that note first to avoid duplicates.`, { cause })
    }
  }

  private async assertWorkspace(workspacePath: string): Promise<void> {
    if (await this.repository.ensureWorkspace() !== workspacePath) throw new Error('Workspace changed while preparing Zotero export. / 准备 Zotero 导出时工作区已切换。')
  }

  private async request(url: string, apiKey: string, options: { method?: string; body?: string; writeToken?: string; allowNotFound?: boolean } = {}): Promise<Response | null> {
    let response: Response
    try {
      response = await fetch(url, {
        method: options.method ?? 'GET',
        headers: {
          'Zotero-API-Version': '3',
          'Zotero-API-Key': apiKey,
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
          ...(options.writeToken ? { 'Zotero-Write-Token': options.writeToken } : {})
        },
        body: options.body,
        signal: AbortSignal.timeout(20_000)
      })
    } catch (error) { throw new Error('无法连接 Zotero Web API，请检查网络后重试。', { cause: error }) }
    if (options.allowNotFound && response.status === 404) return null
    if (response.status === 403) throw new Error('Zotero Web API 拒绝写入。请确认用户 ID 正确，且 API Key 已授予文献库写权限。')
    if (response.status === 412) throw new Error('Zotero 云端条目已发生变化，请同步 Zotero 后重试。')
    if (!response.ok) {
      const detail = await response.text().catch(() => '')
      throw new Error(`Zotero Web API 返回 HTTP ${response.status}${detail ? `：${detail.slice(0, 240)}` : ''}`)
    }
    return response
  }
}

function renderZoteroNote(document: DocumentRecord, regions: RegionRecord[]): string {
  const entries = regions.map((region) => {
    const kind = annotationKind(region)
    const label = kind === 'snapshot' ? '截图' : kind === 'highlight' ? '高亮' : kind === 'underline' ? '下划线' : '页面标签'
    const title = region.note.title || label
    const quote = region.asset.selectedText ? `<blockquote>${escapeHtml(region.asset.selectedText)}</blockquote>` : ''
    const annotation = region.note.annotation ? `<p>${escapeHtml(region.note.annotation).replaceAll('\n', '<br>')}</p>` : ''
    const tags = region.note.tags.length ? `<p><small>${region.note.tags.map((tag) => `#${escapeHtml(tag)}`).join(' ')}</small></p>` : ''
    return `<h3>第 ${region.asset.anchor.pageOrSlide} 页 · ${escapeHtml(title)}</h3>${quote}${annotation}${tags}<p><small>Knowex ID: ${escapeHtml(region.asset.id)}</small></p>`
  }).join('<hr>')
  return `<h1>Knowex 批注 · ${escapeHtml(document.title)}</h1><p><small>由 Knowex 于 ${new Date().toLocaleString('zh-CN')} 导出。再次导出会更新此笔记。</small></p>${entries}`
}

function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}
