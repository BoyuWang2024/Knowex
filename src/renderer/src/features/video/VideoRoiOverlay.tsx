/** Video ROI overlay converts pointer selections into normalized rectangles before they cross IPC. */
import { useRef, useState } from 'react'
import type { NormalizedRect } from '@shared/domain/models'
import { pixelsToNormalized } from '@shared/video/capture-geometry'
import { useI18n } from '../../i18n/I18nProvider'

interface Props {
  roi?: NormalizedRect
  picking: boolean
  onChange(roi: NormalizedRect | undefined): void
}

export function VideoRoiOverlay({ roi, picking, onChange }: Props): React.JSX.Element {
  const { language } = useI18n()
  const host = useRef<HTMLDivElement>(null)
  const start = useRef<{ x: number; y: number } | undefined>(undefined)
  const [draft, setDraft] = useState<NormalizedRect>()
  const visible = draft ?? roi

  const pointer = (event: React.PointerEvent): { x: number; y: number; width: number; height: number } | undefined => {
    const box = host.current?.getBoundingClientRect()
    if (!box) return undefined
    return { x: event.clientX - box.left, y: event.clientY - box.top, width: box.width, height: box.height }
  }

  return (
    <div
      ref={host}
      className={`video-roi-overlay ${picking ? 'picking' : ''}`}
      onPointerDown={(event) => {
        if (!picking) return
        const point = pointer(event)
        if (!point) return
        start.current = { x: point.x, y: point.y }
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={(event) => {
        if (!picking || !start.current) return
        const point = pointer(event)
        if (!point) return
        const x = Math.min(start.current.x, point.x)
        const y = Math.min(start.current.y, point.y)
        const width = Math.abs(point.x - start.current.x)
        const height = Math.abs(point.y - start.current.y)
        setDraft(pixelsToNormalized({ x, y, width, height }, point.width, point.height))
      }}
      onPointerUp={(event) => {
        if (!picking || !draft) return
        event.currentTarget.releasePointerCapture(event.pointerId)
        start.current = undefined
        if (draft.width > 0.01 && draft.height > 0.01) onChange(draft)
        setDraft(undefined)
      }}
    >
      {visible && <div className="video-roi-box" style={{ left: `${visible.x * 100}%`, top: `${visible.y * 100}%`, width: `${visible.width * 100}%`, height: `${visible.height * 100}%` }} />}
      {picking && <div className="video-roi-hint">{language === 'en-US' ? 'Drag to select · Esc to cancel' : '拖动选择区域 · Esc 取消'}</div>}
    </div>
  )
}
