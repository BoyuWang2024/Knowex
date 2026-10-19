/** Two-paper layout and document drop target. Reader sessions own content;
 * this component owns only the divider ratio and the secondary pane's chrome. */
import { useRef, useState, type ReactNode, type CSSProperties } from 'react'
import { useI18n } from '../i18n/I18nProvider'

import { isDocumentDrag, droppedDocumentId } from '../features/library/document-drag'
export function DocumentComparison({ primary, secondary, title, onCompare, onClose, onDetach }: {
  primary: ReactNode; secondary?: ReactNode; title?: string
  onCompare(id: string): void; onClose(): void; onDetach(): void
}): React.JSX.Element {
  const { language } = useI18n()
  const en = language === 'en-US'
  const root = useRef<HTMLDivElement>(null)
  const [ratio, setRatio] = useState(50)
  return <div ref={root} className={`document-comparison ${secondary ? 'has-secondary' : ''}`} style={{ '--paper-ratio': `${ratio}%` } as CSSProperties}
    onDragOver={event => { if (isDocumentDrag(event.dataTransfer)) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy' } }}
    onDrop={event => { const id = droppedDocumentId(event.dataTransfer); if (id) { event.preventDefault(); event.stopPropagation(); onCompare(id) } }}>
    <div className="paper-pane">{primary}</div>
    {secondary && <><div className="paper-divider" role="separator" tabIndex={0} aria-label={en ? 'Resize papers' : '调整论文栏宽度'} aria-orientation="vertical" aria-valuemin={25} aria-valuemax={75} aria-valuenow={ratio}
      onDoubleClick={() => setRatio(50)} onKeyDown={event => { if (['ArrowLeft', 'ArrowRight', 'Home'].includes(event.key)) { event.preventDefault(); setRatio(value => event.key === 'Home' ? 50 : Math.max(25, Math.min(75, value + (event.key === 'ArrowLeft' ? -2 : 2)))) } }}
      onPointerDown={event => { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId) }}
      onPointerMove={event => { const rect = root.current?.getBoundingClientRect(); if (rect && event.currentTarget.hasPointerCapture(event.pointerId)) setRatio(Math.max(25, Math.min(75, (window.innerWidth <= 900 ? (event.clientY - rect.top) / rect.height : (event.clientX - rect.left) / rect.width) * 100))) }}
      onPointerUp={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId) }} />
      <div className="paper-pane secondary-paper"><header><strong title={title}>{title}</strong><button className="button" onClick={onDetach}>{en ? 'Separate window' : '独立窗口'}</button><button className="button" onClick={onClose}>{en ? 'Close comparison' : '结束对照'}</button></header>{secondary}</div></>}
  </div>
}
