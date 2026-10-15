/** Persistent left library shell for ResearchWorkspace. Only layout preferences live
 * here; document/video selection and drafts remain owned by their existing modules. */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { useI18n } from '../i18n/I18nProvider'

const STORAGE_KEY = 'knowex:library-layout'
const DEFAULT_WIDTH = 280
const MIN_WIDTH = 200
const MAX_WIDTH = 480
const clamp = (width: number): number => Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, width))

function readLayout(): { open: boolean; width: number } {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    return { open: saved?.open !== false, width: Number.isFinite(saved?.width) ? clamp(saved.width) : DEFAULT_WIDTH }
  } catch { return { open: true, width: DEFAULT_WIDTH } }
}

/** Keeps children mounted while collapsed; old library-view requests simply reveal it. */
export function LibrarySidebar({ library, children, reveal }: { library: ReactNode; children: ReactNode; reveal: boolean }): React.JSX.Element {
  const { language } = useI18n()
  const en = language === 'en-US'
  const [layout, setLayout] = useState(readLayout)
  const pane = useRef<HTMLElement>(null)
  const drag = useRef<{ x: number; width: number } | null>(null)
  useEffect(() => { if (reveal) setLayout(value => ({ ...value, open: true })) }, [reveal])
  // The native Window menu controls this shell's existing layout state. Routing
  // through the legacy library view only revealed the pane and could not hide it.
  useEffect(() => window.knowex.menu.onCommand(command => {
    if (command === 'toggle-left-sidebar') setLayout(value => ({ ...value, open: !value.open }))
  }), [])
  useEffect(() => {
    // A denied/full browser store must not prevent local layout interaction.
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(layout)) } catch { /* Session layout still works. */ }
  }, [layout])
  const resize = (width: number): void => setLayout(value => ({ ...value, width: clamp(width) }))
  const toggleLabel = layout.open ? (en ? 'Collapse library' : '收起资料库') : (en ? 'Expand library' : '展开资料库')
  return <div className={`workspace-layout ${layout.open ? 'library-expanded' : 'library-collapsed'}`} style={{ '--library-width': `${layout.width}px` } as CSSProperties}>
    <aside ref={pane} className="library-sidebar" aria-label={en ? 'Library' : '资料库'}>
      <header className="library-sidebar-heading">
        {layout.open && <strong>{en ? 'Library' : '资料库'}</strong>}
        <button type="button" className="icon-button" aria-label={toggleLabel} title={toggleLabel} aria-expanded={layout.open} aria-controls="workspace-library-content" onClick={() => setLayout(value => ({ ...value, open: !value.open }))}>
          {layout.open ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
        </button>
      </header>
      <div id="workspace-library-content" className="library-sidebar-content" hidden={!layout.open}>{library}</div>
    </aside>
    {layout.open && <div className="workspace-divider library-divider" role="separator" tabIndex={0} aria-label={en ? 'Resize library' : '调整资料库宽度'} aria-orientation="vertical" aria-valuemin={MIN_WIDTH} aria-valuemax={MAX_WIDTH} aria-valuenow={layout.width}
      onDoubleClick={() => resize(DEFAULT_WIDTH)}
      onKeyDown={event => { if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return; event.preventDefault(); resize(event.key === 'Home' ? DEFAULT_WIDTH : event.key === 'End' ? MAX_WIDTH : layout.width + (event.key === 'ArrowLeft' ? -16 : 16)) }}
      onPointerDown={event => { if (event.button !== 0) return; drag.current = { x: event.clientX, width: pane.current?.getBoundingClientRect().width ?? layout.width }; event.currentTarget.setPointerCapture(event.pointerId); event.preventDefault() }}
      onPointerMove={event => { if (drag.current && event.currentTarget.hasPointerCapture(event.pointerId)) resize(drag.current.width + event.clientX - drag.current.x) }}
      onPointerUp={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); drag.current = null }}
      onLostPointerCapture={() => { drag.current = null }} />}
    {children}
  </div>
}
