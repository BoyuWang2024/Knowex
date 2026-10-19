/** User-owned collections in the library sidebar. All mutations cross the typed
 * library bridge; deleting a collection never removes its documents or notes. */
import { useEffect, useState } from 'react'
import { Folder, Plus, Pencil, Trash2, X } from 'lucide-react'
import type { DocumentRecord } from '@shared/domain/models'
import type { LibraryFolder, LibraryMutation } from '@shared/contracts/schemas/library'
import { DOCUMENT_MIME, isDocumentDrag, droppedDocumentId } from './document-drag'
import { useNotice } from '../../app/hooks/useNotice'
import { NoticeToast } from '../../components/NoticeToast'
import { useI18n } from '../../i18n/I18nProvider'

export function LibraryFolders({ documents, onOpen }: { documents: DocumentRecord[]; onOpen(id: string): void }): React.JSX.Element {
  const { language } = useI18n()
  const en = language === 'en-US'
  const { notice, flash } = useNotice()
  const [folders, setFolders] = useState<LibraryFolder[]>([])
  const [selected, setSelected] = useState<string>()
  const [editing, setEditing] = useState<string>()
  const [name, setName] = useState('')
  const [deleting, setDeleting] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const active = folders.find(folder => folder.id === selected)
  useEffect(() => {
    let alive = true
    void window.knowex.library.list().then(items => { if (alive) { setFolders(items); setReady(true); setError('') } }).catch(failure => { if (alive) setError(String(failure)) })
    return () => { alive = false }
  }, [loadAttempt])
  const mutate = async (change: LibraryMutation): Promise<void> => {
    if (busy || !ready) return
    setBusy(true); setError('')
    try {
      const next = await window.knowex.library.mutate(change)
      flash('success', en ? 'Library updated' : '资料库已更新')
      setFolders(next); setEditing(undefined); setDeleting(undefined)
      if (change.type === 'create') setSelected(next.at(-1)?.id)
      if (change.type === 'delete') setSelected(undefined)
    } catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)) }
    finally { setBusy(false) }
  }
  return <section className="library-folders" aria-label={en ? 'My folders' : '我的文件夹'}>
    <NoticeToast notice={notice} />
    <div className="folder-heading"><strong>{en ? 'My folders' : '我的文件夹'}</strong><button type="button" className="icon-button" disabled={busy || !ready} aria-label={en ? 'New folder' : '新建文件夹'} onClick={() => { setEditing('new'); setName('') }}><Plus size={16} /></button></div>
    {error && <p role="alert">{error}{!ready && <button className="button" onClick={() => setLoadAttempt(value => value + 1)}>{en ? 'Retry' : '重试'}</button>}</p>}
    {editing && <form className="folder-editor" onSubmit={event => { event.preventDefault(); void mutate(editing === 'new' ? { type: 'create', name: name.trim() } : { type: 'rename', id: editing, name: name.trim() }) }}>
      <input autoFocus maxLength={80} required aria-label={en ? 'Folder name' : '文件夹名称'} placeholder={en ? 'Folder name' : '文件夹名称'} value={name} onChange={event => setName(event.target.value)} />
      <button className="button" disabled={busy || !name.trim()}>{en ? 'Save' : '保存'}</button><button type="button" className="icon-button" disabled={busy} aria-label={en ? 'Cancel' : '取消'} onClick={() => setEditing(undefined)}><X size={16} /></button>
    </form>}
    {ready && !folders.length && !editing && <button type="button" className="button" onClick={() => { setEditing('new'); setName('') }}>{en ? 'Create a folder' : '新建文件夹'}</button>}
    {folders.map(folder => <div className="folder-row" key={folder.id} onDragOver={event => { if (!busy && isDocumentDrag(event.dataTransfer)) event.preventDefault() }} onDrop={event => { const documentId = droppedDocumentId(event.dataTransfer); if (busy || !documentId) return; event.preventDefault(); void mutate({ type: 'membership', id: folder.id, documentId, included: true }) }}>
      <button type="button" className={`document-item ${selected === folder.id ? 'active' : ''}`} aria-expanded={selected === folder.id} onClick={() => setSelected(selected === folder.id ? undefined : folder.id)}><Folder size={16} /><span>{folder.name}</span><small>{folder.documentIds.length}</small></button>
      <button type="button" className="icon-button" disabled={busy} aria-label={`${en ? 'Rename' : '重命名'} ${folder.name}`} onClick={() => { setEditing(folder.id); setName(folder.name) }}><Pencil size={14} /></button>
      <button type="button" className="icon-button" disabled={busy} aria-label={`${en ? 'Delete folder' : '删除文件夹'} ${folder.name}`} onClick={() => setDeleting(folder.id)}><Trash2 size={14} /></button>
    </div>)}
    {deleting && <div className="folder-confirm"><p>{en ? 'Delete this folder? Documents and notes will be kept.' : '删除此文件夹？文献和笔记会保留。'}</p><button className="button" disabled={busy} onClick={() => void mutate({ type: 'delete', id: deleting })}>{en ? 'Delete folder' : '删除文件夹'}</button><button className="button" disabled={busy} onClick={() => setDeleting(undefined)}>{en ? 'Cancel' : '取消'}</button></div>}
    {active && <div className="folder-documents">
      <select aria-label={en ? 'Add document to folder' : '将文献加入文件夹'} disabled={busy} value="" onChange={event => { if (event.target.value) void mutate({ type: 'membership', id: active.id, documentId: event.target.value, included: true }) }}><option value="">{en ? 'Add document…' : '添加文献…'}</option>{documents.filter(doc => !active.documentIds.includes(doc.id)).map(doc => <option value={doc.id} key={doc.id}>{doc.title}</option>)}</select>
      {documents.filter(doc => active.documentIds.includes(doc.id)).map(doc => <div className="folder-row" key={doc.id}><button type="button" className="document-item" draggable={!busy} onDragStart={event => { event.dataTransfer.setData(DOCUMENT_MIME, doc.id); event.dataTransfer.effectAllowed = 'copy' }} title={doc.title} onClick={() => onOpen(doc.id)}>{doc.title}</button><button type="button" className="icon-button" disabled={busy} aria-label={`${en ? 'Remove from folder' : '移出文件夹'} ${doc.title}`} onClick={() => void mutate({ type: 'membership', id: active.id, documentId: doc.id, included: false })}><X size={14} /></button></div>)}
    </div>}
  </section>
}
