/** Accessible screenshot inspection shared by evidence views. Native modal focus
 * stays in the owning window; zoom is temporary and never changes the asset. */
import { useRef, useState } from 'react'
import { useI18n } from '../i18n/I18nProvider'

export function EvidenceImage({ src, alt }: { src: string; alt: string }): React.JSX.Element {
  const { language } = useI18n()
  const en = language === 'en-US'
  const dialog = useRef<HTMLDialogElement>(null)
  const [zoom, setZoom] = useState(1)
  const open = (): void => { setZoom(1); dialog.current?.showModal() }
  return <div className="evidence-image">
    <img className="region-preview" src={src} alt={alt} onDoubleClick={open} />
    <button type="button" className="button" onClick={open}>{en ? 'Enlarge image' : '放大截图'}</button>
    <dialog ref={dialog} className="evidence-image-dialog" aria-label={en ? 'Screenshot preview' : '截图预览'}>
      <div className="evidence-image-toolbar">
        <button type="button" className="button" disabled={zoom <= 0.5} onClick={() => setZoom(value => Math.max(0.5, value - 0.25))}>{en ? 'Zoom out' : '缩小'}</button>
        <span aria-live="polite">{Math.round(zoom * 100)}%</span>
        <button type="button" className="button" disabled={zoom >= 4} onClick={() => setZoom(value => Math.min(4, value + 0.25))}>{en ? 'Zoom in' : '放大'}</button>
        <button type="button" className="button" onClick={() => setZoom(1)}>{en ? 'Fit' : '适应窗口'}</button>
        <button type="button" className="button" autoFocus onClick={() => dialog.current?.close()}>{en ? 'Close (Esc)' : '关闭（Esc）'}</button>
      </div>
      <div className="evidence-image-scroll" onWheel={event => { if (event.ctrlKey) { event.preventDefault(); setZoom(value => Math.max(0.5, Math.min(4, value + (event.deltaY < 0 ? 0.25 : -0.25)))) } }}>
        <img src={src} alt={alt} style={{ width: `${zoom * 100}%` }} onDoubleClick={() => setZoom(value => value === 1 ? 2 : 1)} />
      </div>
    </dialog>
  </div>
}
