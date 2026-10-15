/** Capture and annotation overlay; forwards evidence intents to the reader.
 * Draft coordinates are normalized to survive pane/zoom changes. A saved
 * screenshot uses a compact note anchor, never a persistent selection box. */
import { Camera, Check, MapPin, RotateCcw, X } from 'lucide-react'
import { useEffect, useState, type CSSProperties, type MouseEvent, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { rectFromPoints, type Point } from '@shared/domain/coordinates'
import { annotationKind, type NormalizedRect, type RegionRecord } from '@shared/domain/models'
import { useI18n } from '../../i18n/I18nProvider'
import { highlightAlpha, regionsAtPoint } from '../reader/highlight-overlap'
import { EvidenceQuickActions } from '../research/EvidenceQuickActions'
import { EvidenceContextMenu } from '../research/EvidenceContextMenu'
import type { EvidenceTool } from '../research/evidence-workflow'

export type ReaderTool = 'none' | 'capture' | 'highlight' | 'underline' | 'note'

interface Props {
  tool: ReaderTool
  canvasRef: RefObject<HTMLCanvasElement | null>
  regions: RegionRecord[]
  activeRegionId?: string
  onCancel(): void
  onConfirm(rect: NormalizedRect, pngDataUrl: string, tool?: EvidenceTool): void
  onCreateNote(rect: NormalizedRect): void
  onRegionClick(regionId: string): void
}

export function CaptureOverlay({ tool, canvasRef, regions, activeRegionId, onCancel, onConfirm, onCreateNote, onRegionClick }: Props): React.JSX.Element {
  const { t, language } = useI18n()
  const [start, setStart] = useState<Point | null>(null)
  const [end, setEnd] = useState<Point | null>(null)
  const [evidenceMenu, setEvidenceMenu] = useState<{ x: number; y: number }>()

  useEffect(() => {
    if (tool !== 'capture') {
      setStart(null)
      setEnd(null)
      setEvidenceMenu(undefined)
    }
  }, [tool])

  const localPoint = (event: ReactPointerEvent<HTMLDivElement>): Point => {
    const box = event.currentTarget.getBoundingClientRect()
    return {
      x: Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)),
      y: Math.max(0, Math.min(1, (event.clientY - box.top) / box.height))
    }
  }

  const selection = start && end
    ? rectFromPoints(start, end, 1, 1)
    : null

  const captureData = (): { rect: NormalizedRect; dataUrl: string } | undefined => {
    const canvas = canvasRef.current
    if (!selection || !canvas || selection.width < 0.005 || selection.height < 0.005) return undefined
    const output = document.createElement('canvas')
    const sx = Math.round(selection.x * canvas.width)
    const sy = Math.round(selection.y * canvas.height)
    const sw = Math.max(1, Math.round(selection.width * canvas.width))
    const sh = Math.max(1, Math.round(selection.height * canvas.height))
    output.width = sw
    output.height = sh
    output.getContext('2d')?.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh)
    return { rect: selection, dataUrl: output.toDataURL('image/png') }
  }

  const confirm = (tool?: EvidenceTool): void => {
    const captured = captureData()
    if (!captured) return
    onConfirm(captured.rect, captured.dataUrl, tool)
    setEvidenceMenu(undefined)
    setStart(null)
    setEnd(null)
  }

  const copySelection = async (): Promise<void> => {
    const captured = captureData()
    if (!captured) return
    const blob = await (await fetch(captured.dataUrl)).blob()
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
  }

  const selectMarker = (event: MouseEvent<HTMLButtonElement>, fallbackId: string): void => {
    event.stopPropagation()
    const layer = event.currentTarget.parentElement
    if (!layer) return onRegionClick(fallbackId)
    const box = layer.getBoundingClientRect()
    const candidates = regionsAtPoint((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height, regions)
    if (candidates.length < 2) return onRegionClick(fallbackId)
    const activeIndex = candidates.findIndex((region) => region.note.id === activeRegionId)
    onRegionClick(candidates[(activeIndex + 1) % candidates.length].note.id)
  }

  return (
    <>
      <div className={`annotation-markers ${tool === 'highlight' || tool === 'underline' ? 'markup-tool-active' : ''}`} aria-label={t('capture.savedRegions')}>
        {regions.flatMap((region) => {
          const kind = annotationKind(region)
          if (kind === 'zotero') return []
          const rects = (kind === 'highlight' || kind === 'underline') && region.asset.rects?.length
              ? region.asset.rects
              : [region.asset.anchor.rect]
          if (kind === 'note') {
            const rect = region.asset.anchor.rect
            return [<button
              type="button"
              key={region.note.id}
              className={`page-note-marker color-${region.asset.color ?? 'yellow'}`}
              style={{ left: `${rect.x * 100}%`, top: `${rect.y * 100}%` }}
              onClick={(event) => selectMarker(event, region.note.id)}
              title={region.note.title || t('region.note')}
            ><MapPin size={17} /></button>]
          }
          const markers = rects.map((rect, index) => {
            const style = {
              left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.width * 100}%`, height: `${rect.height * 100}%`,
              '--highlight-alpha': kind === 'highlight' ? highlightAlpha(rect, regions) : undefined
            } as CSSProperties
            if (kind === 'snapshot') {
              const label = language === 'en-US'
                ? `Open screenshot note: ${region.note.title || region.asset.id}`
                : `打开截图笔记：${region.note.title || region.asset.id}`
              // Keep the evidence reachable without drawing a rectangle over the
              // document. The original normalized crop remains stored unchanged.
              return <button
                type="button"
                key={`${region.note.id}-${index}`}
                className="snapshot-note-marker"
                style={{ left: style.left, top: style.top, pointerEvents: tool === 'none' ? 'auto' : 'none' }}
                tabIndex={tool === 'none' ? 0 : -1}
                aria-label={label}
                title={label}
                onClick={(event) => { event.stopPropagation(); if (tool === 'none') onRegionClick(region.note.id) }}
              ><Camera size={15} /></button>
            }
            return <span
            key={`${region.note.id}-${index}`}
            className={`${kind === 'highlight' ? 'text-highlight-marker' : kind === 'underline' ? 'text-underline-marker' : 'region-marker'} color-${region.asset.color ?? 'yellow'}`}
            style={style}
            title={region.note.title || region.asset.id}
          />
          })
          if ((kind === 'highlight' || kind === 'underline') && region.note.id === activeRegionId) {
            const rect = region.asset.anchor.rect
            markers.push(<span key={`${region.note.id}-selection`} className="markup-selection-box" style={{ left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.width * 100}%`, height: `${rect.height * 100}%` }} />)
          }
          return markers
        })}
      </div>

      {tool === 'note' && <div
        className="note-insert-overlay"
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect()
          const width = 0.028
          const height = 0.028
          const x = Math.max(0, Math.min(1 - width, (event.clientX - box.left) / box.width - width / 2))
          const y = Math.max(0, Math.min(1 - height, (event.clientY - box.top) / box.height - height / 2))
          onCreateNote({ x, y, width, height })
        }}
      ><div className="capture-hint">{t('capture.noteHint')}</div></div>}

      {tool === 'capture' && <div
        className="capture-overlay"
        onPointerDown={(event) => {
          if (event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
          const point = localPoint(event)
          setStart(point)
          setEnd(point)
        }}
        onPointerMove={(event) => {
          if (start && event.currentTarget.hasPointerCapture(event.pointerId)) setEnd(localPoint(event))
        }}
        onPointerUp={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId) }}
        onPointerCancel={() => { setStart(null); setEnd(null) }}
      >
        <div className="capture-hint">{t('capture.hint')}</div>
        {selection && <div className="capture-selection" style={{ left: `${selection.x * 100}%`, top: `${selection.y * 100}%`, width: `${selection.width * 100}%`, height: `${selection.height * 100}%` }} onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); setEvidenceMenu({ x: Math.max(8, Math.min(event.clientX, window.innerWidth - 190)), y: Math.max(8, Math.min(event.clientY, window.innerHeight - 210)) }) }}>
          <div className="capture-toolbar" onPointerDown={(event) => event.stopPropagation()}>
          <div className="capture-actions">
            <button type="button" className="icon-button" title={t('capture.retry')} onClick={() => { setStart(null); setEnd(null) }}><RotateCcw size={15} /></button>
            <button type="button" className="icon-button" title={t('common.cancel')} onClick={onCancel}><X size={15} /></button>
            <button type="button" className="icon-button primary" title={t('capture.save')} onClick={() => confirm()}><Check size={15} /></button>
          </div>
          <div className="capture-quick-actions">
            <EvidenceQuickActions onAction={confirm} onCopy={() => void copySelection()} />
          </div>
          </div>
        </div>}
        {evidenceMenu && selection && <EvidenceContextMenu x={evidenceMenu.x} y={evidenceMenu.y} onAction={confirm} onCopy={() => void copySelection()} onClose={() => setEvidenceMenu(undefined)} />}
      </div>}
    </>
  )
}
