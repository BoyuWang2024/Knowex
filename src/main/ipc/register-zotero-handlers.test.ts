/** IPC workflow tests verify original-workspace propagation across attachment,
 * annotation and optional export waits without touching a live Zotero library. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { IPC_CHANNELS } from '../../shared/contracts/channels'

const captured = vi.hoisted(() => new Map<string, (...args: unknown[]) => unknown>())
vi.mock('./trusted-ipc-sender', () => ({ registerTrustedHandler: vi.fn((channel: string, handler: (...args: unknown[]) => unknown) => captured.set(channel, handler)) }))
const { registerZoteroHandlers } = await import('./register-zotero-handlers')

describe('Zotero import workflow ownership', () => {
  beforeEach(() => captured.clear())

  it('keeps the starting workspace through every asynchronous stage', async () => {
    let selected = 'workspace-a'
    const result = { workspacePath: 'workspace-a', document: { id: 'doc-1', zoteroParentItemKey: 'PARENT01' } }
    const records = [{ key: 'EXTERN01' }]
    const repository = { ensureWorkspace: vi.fn(async () => selected) }
    const zotero = {
      openAttachment: vi.fn(async () => { selected = 'workspace-b'; return result }),
      listImportedRecords: vi.fn(async () => records)
    }
    const regions = { importZotero: vi.fn(async () => 1) }
    const zoteroWeb = { exportDocument: vi.fn(async () => 2) }
    registerZoteroHandlers({ repository, zotero, regions, zoteroWeb, config: {} } as never)
    await expect(captured.get(IPC_CHANNELS.zoteroOpen)!({}, 'ATTACH01', { importAnnotations: true, exportKnowex: true })).resolves.toEqual({ result, importedCount: 1, exportedCount: 2 })
    expect(zotero.openAttachment).toHaveBeenCalledExactlyOnceWith('ATTACH01', 'workspace-a')
    expect(regions.importZotero).toHaveBeenCalledExactlyOnceWith('doc-1', records, 'workspace-a')
    expect(zoteroWeb.exportDocument).toHaveBeenCalledExactlyOnceWith('doc-1', 'workspace-a')
  })

  it('stops before remote export if annotation import rejects the workspace', async () => {
    const zoteroWeb = { exportDocument: vi.fn() }
    registerZoteroHandlers({ repository: { ensureWorkspace: async () => 'workspace-a' }, config: {}, zoteroWeb,
      zotero: { openAttachment: async () => ({ document: { id: 'doc-1' } }), listImportedRecords: async () => [] },
      regions: { importZotero: async () => { throw new Error('Workspace changed') } }
    } as never)
    await expect(captured.get(IPC_CHANNELS.zoteroOpen)!({}, 'ATTACH01', { importAnnotations: true, exportKnowex: true })).rejects.toThrow('Workspace changed')
    expect(zoteroWeb.exportDocument).not.toHaveBeenCalled()
  })
})
