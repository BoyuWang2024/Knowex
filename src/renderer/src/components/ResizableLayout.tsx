import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

interface Props {
  left: ReactNode
  center: ReactNode
  right: ReactNode
  leftOpen: boolean
  rightOpen: boolean
}

export function ResizableLayout({ left, center, right, leftOpen, rightOpen }: Props): React.JSX.Element {
  const container = useRef<HTMLDivElement>(null)
  const [leftWidth, setLeftWidth] = useState(260)
  const [rightWidth, setRightWidth] = useState(350)
  const [dragging, setDragging] = useState<'left' | 'right' | null>(null)

  const move = useCallback((event: PointerEvent) => {
    if (!dragging || !container.current) return
    const box = container.current.getBoundingClientRect()
    if (dragging === 'left') setLeftWidth(Math.max(190, Math.min(420, event.clientX - box.left)))
    if (dragging === 'right') setRightWidth(Math.max(300, Math.min(520, box.right - event.clientX)))
  }, [dragging])

  useEffect(() => {
    if (!dragging) return
    const stop = (): void => setDragging(null)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop, { once: true })
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
    }
  }, [dragging, move])

  return (
    <div ref={container} className={`resizable-layout ${dragging ? 'is-resizing' : ''}`}>
      {leftOpen && <aside className="layout-panel layout-left" style={{ width: leftWidth }}>{left}</aside>}
      {leftOpen && <div className="resize-handle" onPointerDown={() => setDragging('left')} aria-hidden="true" />}
      <main className="layout-center">{center}</main>
      {rightOpen && <div className="resize-handle" onPointerDown={() => setDragging('right')} aria-hidden="true" />}
      {rightOpen && <aside className="layout-panel layout-right" style={{ width: rightWidth }}>{right}</aside>}
    </div>
  )
}
