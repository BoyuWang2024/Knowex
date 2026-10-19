/** Source and research workspace. A stable portal host moves between windows without
 * remounting editors or duplicating session state; App remains the sole owner. */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { LibrarySidebar } from './LibrarySidebar'
import { useI18n } from '../i18n/I18nProvider'

export type WorkspaceView = 'reader' | 'library' | 'notes' | 'ask' | 'search'
interface Props {
  captureActive?: boolean
  documentTabs?: ReactNode
  view: WorkspaceView
  onView(view: WorkspaceView): void
  title: string
  reader: ReactNode
  library: ReactNode
  research: ReactNode
  appearance: CSSProperties
  navigationHost: HTMLElement | null
  navigationActions: ReactNode
}
export function ResearchWorkspace({ captureActive, documentTabs, view, onView, title, reader, library, research, appearance, navigationHost, navigationActions }: Props): React.JSX.Element {
  const { language } = useI18n()
  const en = language === 'en-US'
  const labels = { reader: en ? 'Read / watch' : '阅读 / 观看', library: en ? 'Library' : '资料库', notes: en ? 'Notes' : '笔记', ask: en ? 'Ask' : '问答', search: en ? 'Search' : '检索' }
  const [host] = useState(() => document.createElement('div'))
  const [detached, setDetached] = useState(false)
  const [windowError, setWindowError] = useState(false)
  const [sourceVisible, setSourceVisible] = useState(true)
  useEffect(() => { if (captureActive) setSourceVisible(true) }, [captureActive])
  const [sourceWidth, setSourceWidth] = useState(55)
  const body = useRef<HTMLDivElement>(null)
  const dock = useRef<HTMLDivElement>(null)
  const popup = useRef<Window | null>(null)
  const lastResearchView = useRef<WorkspaceView>('notes')
  const researchVisible = !['reader', 'library'].includes(view)
  const split = researchVisible && !detached && sourceVisible
  if (researchVisible) lastResearchView.current = view
  const merge = (): void => { if (dock.current) dock.current.append(host); popup.current?.close(); popup.current = null; setDetached(false); onView(lastResearchView.current) }
  const detach = (): void => {
    if (popup.current && !popup.current.closed) { popup.current.focus(); return }
    const child = window.open('about:blank', 'knowex-research', 'popup,width=1050,height=850')
    if (!child) { setWindowError(true); return }
    setWindowError(false)
    popup.current = child
    child.document.title = `Knowex · ${title}`
    // Only local styles are copied; the child runs no independent app or IPC session.
    document.querySelectorAll('link[rel="stylesheet"], style').forEach((node) => (() => { const copy = node.cloneNode(true) as HTMLElement; if (node instanceof HTMLLinkElement) (copy as HTMLLinkElement).href = node.href; child.document.head.append(copy) })())
    child.document.body.append(host)
    child.addEventListener('beforeunload', () => { if (dock.current) dock.current.append(host); popup.current = null; setDetached(false) })
    setDetached(true)
    onView('reader')
  }
  // Legacy saved library views now reveal the sidebar beside the reader.
  useEffect(() => { if (view === 'library') onView('reader') }, [view, onView])
  useEffect(() => { dock.current?.append(host); return () => { popup.current?.close(); host.remove() } }, [host])
  useEffect(() => { host.className = 'workspace-research-host'; Object.assign(host.style, appearance) }, [host, appearance])
  const navigation = <nav className="workspace-navigation" aria-label={en ? 'Workspace views' : '工作区视图'} onDragOver={(event) => { if (event.dataTransfer.types.includes('application/x-knowex-research')) event.preventDefault() }} onDrop={(event) => { if (event.dataTransfer.getData('application/x-knowex-research') !== 'research') return; event.preventDefault(); merge() }}>
      <div className="workspace-tabs">{(['reader', 'notes', 'ask', 'search'] as WorkspaceView[]).map((key) => <button type="button" key={key} aria-current={view === key ? 'page' : undefined} draggable={['notes', 'ask', 'search'].includes(key)} onDragStart={(event) => { event.dataTransfer.setData('application/x-knowex-research', 'research'); lastResearchView.current = key; onView(key) }} onDragEnd={(event) => { if (event.clientX < 0 || event.clientY < 0 || event.clientX > window.innerWidth || event.clientY > window.innerHeight) detach() }} onClick={() => { onView(key); if (detached && ['notes', 'ask', 'search'].includes(key)) popup.current?.focus() }}>{labels[key]}</button>)}</div>
      <div className="workspace-actions">{navigationActions}<button type="button" className="button" onClick={detached ? merge : detach}>{detached ? (en ? 'Merge window' : '合并窗口') : (en ? 'Separate window' : '独立窗口')}</button>
      {researchVisible && !detached && <button type="button" className="button" aria-pressed={sourceVisible} onClick={() => setSourceVisible(value => !value)}>{sourceVisible ? (en ? 'Focus research' : '专注研究') : (en ? 'Show source alongside' : '原文对照')}</button>}
      </div>
    </nav>
  return <div className="research-workspace">
    {documentTabs}
    {navigationHost && createPortal(navigation, navigationHost)}
    {windowError && <p role="alert">{en ? 'Could not open a separate window. Please try again.' : '独立窗口未能打开，请重试。'}</p>}
    <LibrarySidebar library={library} reveal={view === 'library'}>
    <div className={`workspace-body ${split ? 'workspace-split' : ''}`} ref={body} style={{ '--source-width': `${sourceWidth}%` } as CSSProperties}>
      <section className="workspace-reader" hidden={view !== 'reader' && view !== 'library' && !split}>{reader}</section>
      {split && <div className="workspace-divider" role="separator" tabIndex={0} aria-label={en ? 'Resize source pane' : '调整原文栏宽度'} aria-orientation="vertical" aria-valuemin={25} aria-valuemax={75} aria-valuenow={sourceWidth}
        onDoubleClick={() => setSourceWidth(55)}
        onKeyDown={event => { if (['ArrowLeft', 'ArrowRight', 'Home'].includes(event.key)) { event.preventDefault(); setSourceWidth(value => event.key === 'Home' ? 55 : Math.max(25, Math.min(75, value + (event.key === 'ArrowLeft' ? -2 : 2)))) } }}
        onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); event.preventDefault() }}
        onPointerMove={event => { if (!event.currentTarget.hasPointerCapture(event.pointerId)) return; const rect = body.current?.getBoundingClientRect(); if (rect) setSourceWidth(Math.max(25, Math.min(75, (event.clientX - rect.left) / rect.width * 100))) }}
        onPointerUp={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId) }} />}
      <section className="workspace-research" hidden={!researchVisible} ref={dock} />
      {detached && researchVisible && <div className="welcome"><p>{en ? 'This view is open in another window.' : '此视图已在独立窗口打开。'}</p><button className="button" onClick={merge}>{en ? 'Bring back' : '合并回主窗口'}</button></div>}
    </div>
    </LibrarySidebar>
    {createPortal(<div className="research-surface" style={appearance}>{detached && <header className="detached-toolbar"><strong>{title}</strong><button className="button" onClick={merge}>{en ? 'Merge window' : '合并回主窗口'}</button><div className="workspace-tabs">{(['notes', 'ask', 'search'] as WorkspaceView[]).map(key => <button key={key} onClick={() => onView(key)}>{labels[key]}</button>)}</div></header>}{research}</div>, host)}
  </div>
}
