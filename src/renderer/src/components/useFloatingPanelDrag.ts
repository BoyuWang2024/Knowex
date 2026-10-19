/** Temporary floating-panel positioning shared by reader overlays. Pointer capture
 * keeps drags alive outside the header; resize clamps the user's chosen position. */
import { useLayoutEffect, useRef, useState, type PointerEvent, type KeyboardEvent } from 'react'

export function useFloatingPanelDrag(x: number, y: number) {
  const panel = useRef<HTMLDivElement>(null)
  const desired = useRef({ left: x, top: y })
  const drag = useRef<{ id: number; x: number; y: number; left: number; top: number } | undefined>(undefined)
  const [position, setPosition] = useState(desired.current)
  const place = (left = desired.current.left, top = desired.current.top): void => {
    const rect = panel.current?.getBoundingClientRect()
    const gap = 12
    desired.current = { left: Math.max(gap, Math.min(left, window.innerWidth - (rect?.width ?? 480) - gap)), top: Math.max(gap, Math.min(top, window.innerHeight - (rect?.height ?? 320) - gap)) }
    setPosition(desired.current)
  }
  useLayoutEffect(() => {
    place(x, y)
    const resize = (): void => place()
    const observer = new ResizeObserver(resize)
    if (panel.current) observer.observe(panel.current)
    window.addEventListener('resize', resize)
    return () => { observer.disconnect(); window.removeEventListener('resize', resize) }
  }, [x, y])
  return { panel, position,
    onPointerDown(event: PointerEvent<HTMLDivElement>) {
      event.stopPropagation()
      const target = event.target as HTMLElement
      // Only the outer padding and title handle move the panel; controls/text stay usable.
      if (event.button !== 0 || (target !== event.currentTarget && !target.closest('[data-drag-handle]')) || target.closest('button,select,input,a')) return
      event.preventDefault()
      drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, ...desired.current }
      event.currentTarget.setPointerCapture(event.pointerId)
    },
    onPointerMove(event: PointerEvent<HTMLDivElement>) {
      const start = drag.current
      if (start?.id === event.pointerId) place(start.left + event.clientX - start.x, start.top + event.clientY - start.y)
    },
    onPointerUp(event: PointerEvent<HTMLDivElement>) {
      drag.current = undefined
      if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    },
    onLostPointerCapture() { drag.current = undefined },
    onHandleKeyDown(event: KeyboardEvent<HTMLElement>) {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
      event.preventDefault(); event.stopPropagation()
      const step = event.shiftKey ? 40 : 10
      place(desired.current.left + (event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0), desired.current.top + (event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0))
    }
  }
}
