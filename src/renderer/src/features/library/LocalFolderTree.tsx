/** Lazily browse multiple OS-picked roots. Removing a root changes only its
 * library reference; files open through the same document session as recents. */
import { FileText, FolderPlus, RefreshCw, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { LocalFolder, LocalFolderListing } from '@shared/domain/models'
import type { LocalFolderLocationInput } from '@shared/contracts/schemas/library-folders'
import { useI18n } from '../../i18n/I18nProvider'

export function LocalFolderTree({ workspacePath, onOpen, onError }: { workspacePath: string | null; onOpen(input: LocalFolderLocationInput): void; onError(error: unknown): void }): React.JSX.Element {
  const { language } = useI18n()
  const en = language === 'en-US'
  const [folders, setFolders] = useState<LocalFolder[]>([])
  const [busy, setBusy] = useState(false)
  const [revision, setRevision] = useState(0)
  useEffect(() => { let live = true; void window.knowex.folders.list().then(value => { if (live) setFolders(value) }).catch(error => { if (live) onError(error) }); return () => { live = false } }, [workspacePath])
  const add = async (): Promise<void> => {
    setBusy(true)
    try { setFolders(await window.knowex.folders.add()) } catch (error) { onError(error) } finally { setBusy(false) }
  }
  return <section className="local-folders" aria-label={en ? 'Local folders' : '本地文件夹'}>
    <div className="local-folder-actions"><button type="button" className="source-action" disabled={!workspacePath || busy} onClick={() => void add()}><FolderPlus size={17} /><span>{en ? 'Add folders' : '添加文件夹'}</span></button>{folders.length > 0 && <button type="button" className="icon-button" title={en ? 'Refresh folders' : '刷新文件夹'} onClick={() => setRevision(value => value + 1)}><RefreshCw size={14} /></button>}</div>
    {folders.map(folder => <div className="local-folder-root" key={`${folder.id}:${revision}`}>
      <FolderBranch folderId={folder.id} name={folder.name} relativePath="" rootPath={folder.path} depth={0} onOpen={onOpen} />
      <button type="button" className="local-folder-remove icon-button" disabled={busy} title={en ? `Remove folder link: ${folder.name} (keeps files)` : `移除文件夹入口：${folder.name}（保留文件）`} onClick={() => { void window.knowex.folders.remove(folder.id).then(setFolders).catch(onError) }}><X size={13} /></button>
    </div>)}
  </section>
}

function FolderBranch({ folderId, name, relativePath, rootPath, depth, onOpen }: { folderId: string; name: string; relativePath: string; rootPath?: string; depth: number; onOpen(input: LocalFolderLocationInput): void }): React.JSX.Element {
  const { language } = useI18n()
  const en = language === 'en-US'
  const [open, setOpen] = useState(false)
  const [listing, setListing] = useState<LocalFolderListing>()
  const [error, setError] = useState<string>()
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    if (!open) return
    let live = true
    setError(undefined)
    void window.knowex.folders.browse({ folderId, relativePath }).then(value => { if (live) setListing(value) }).catch(error => { if (live) setError(error instanceof Error ? error.message : String(error)) })
    return () => { live = false }
  }, [folderId, relativePath, open, retry])
  return <details className="local-folder-branch" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary title={rootPath ?? relativePath}>{name}</summary>
    {open && <div className="local-folder-children">
      {error ? <div role="alert"><p>{error}</p><button type="button" className="button" onClick={() => setRetry(value => value + 1)}>{en ? 'Retry' : '重试'}</button></div> : !listing ? <p role="status">{en ? 'Loading…' : '正在加载…'}</p> : <>
        {!listing.entries.length && <p className="empty-copy">{en ? 'No folders or PDF / PPT / PPTX files.' : '没有子文件夹或 PDF / PPT / PPTX 文件。'}</p>}
        {listing.entries.map(entry => entry.kind === 'folder' && depth < 24 ? <FolderBranch key={entry.relativePath} folderId={folderId} name={entry.name} relativePath={entry.relativePath} depth={depth + 1} onOpen={onOpen} /> : entry.kind === 'document' ? <button type="button" className="local-folder-file" key={entry.relativePath} title={entry.relativePath} onClick={() => onOpen({ folderId, relativePath: entry.relativePath })}><FileText size={14} /><span>{entry.name}</span></button> : <p key={entry.relativePath}>{entry.name} — {en ? 'Add this deep folder directly.' : '请直接添加此深层文件夹。'}</p>)}
        {listing.truncated && <p role="status">{en ? 'Showing the first 1,000 entries. Add a subfolder to narrow the list.' : '仅显示前 1000 项，可直接添加子文件夹缩小范围。'}</p>}
      </>}
    </div>}
  </details>
}
