/** Reader viewport geometry and zoom; UI fit preference survives restarts while
 * document page/scale restoration remains owned by the application session. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { ReadingMode } from '@shared/domain/models'
import type { FitMode } from './reader-types'

interface Options {
  onError?(): void
  autoFitWidth?: boolean
  preferenceScope?: string
  document: PDFDocumentProxy | null
  page: number
  scale: number
  mode: ReadingMode
  onPageChange(page: number): void
  onScaleChange(scale: number): void
}

const clampScale = (scale: number): number => Math.max(0.45, Math.min(3, scale))

export function useReaderViewport({ autoFitWidth, preferenceScope, document, page, scale, mode, onError, onPageChange, onScaleChange }: Options) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const pageElements = useRef(new Map<number, HTMLDivElement>())
  const lastReportedPage = useRef(page)
  // Keep a document-relative anchor while placeholder dimensions and automatic
  // fit scales settle. Pixel scrollTop alone drifts to a different PDF page.
  const scrollAnchor = useRef({ page, fraction: 0 })
  const scrolledDocument = useRef<PDFDocumentProxy | null>(null)
  const scrollFrame = useRef<number | undefined>(undefined)
  const fitRequest = useRef(0)
  const fitKey = preferenceScope ? `knowex:fit-mode:${encodeURIComponent(preferenceScope)}` : 'knowex:fit-mode'
  const [initialFit] = useState<FitMode>(() => { if (autoFitWidth) return 'width'; try { const saved = localStorage.getItem(fitKey) ?? localStorage.getItem('knowex:fit-mode'); return saved === 'none' || saved === 'height' ? saved : 'width' } catch { return 'width' } })
  const fitModeRef = useRef<FitMode>(initialFit)
  const zoomTarget = useRef(scale)
  const visualScaleRef = useRef(scale)
  const zoomFrame = useRef<number | undefined>(undefined)
  const zoomAnchorFrame = useRef<number | undefined>(undefined)
  const zoomCommit = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const [fitMode, setFitModeState] = useState<FitMode>(initialFit)
  const [visualScale, setVisualScale] = useState(scale)

  // Explicit fit/manual choices and document disposal supersede every phase of
  // a wheel gesture, including the delayed commit and post-layout scroll fix.
  const cancelZoom = useCallback((): void => {
    if (zoomFrame.current !== undefined) cancelAnimationFrame(zoomFrame.current)
    if (zoomAnchorFrame.current !== undefined) cancelAnimationFrame(zoomAnchorFrame.current)
    if (zoomCommit.current !== undefined) clearTimeout(zoomCommit.current)
    zoomFrame.current = undefined; zoomAnchorFrame.current = undefined; zoomCommit.current = undefined
  }, [])

  const setFitMode = useCallback((next: FitMode): void => {
    cancelZoom()
    try { localStorage.setItem(fitKey, next) } catch { /* Zoom still works if UI preference storage is unavailable. */ }
    fitModeRef.current = next
    fitRequest.current += 1
    setFitModeState(next)
  }, [fitKey, cancelZoom])

  const commitScale = useCallback((next: number, minimum = 0.45): void => {
    cancelZoom()
    zoomTarget.current = Math.max(minimum, Math.min(3, next))
    visualScaleRef.current = zoomTarget.current
    // The parent scale can already equal this value while the wheel preview
    // differs; update the visible scale even if React skips the parent update.
    setVisualScale(zoomTarget.current)
    onScaleChange(zoomTarget.current)
  }, [cancelZoom, onScaleChange])

  // Enter fit mode once per split activation; resize observation maintains it.
  // Manual zoom can then opt out without an unrelated render resetting the choice.
  useEffect(() => { if (autoFitWidth) setFitMode('width') }, [autoFitWidth, setFitMode])

  const fitWidth = useCallback(async (): Promise<void> => {
    if (!document || !scrollRef.current) return
    const request = ++fitRequest.current
    try {
      const natural = (await document.getPage(Math.min(document.numPages, Math.max(1, page)))).getViewport({ scale: 1 })
      // Narrow split panes may need less than the manual zoom minimum.
      const container = scrollRef.current
      if (!container || container.clientWidth === 0) return
      const styles = getComputedStyle(container)
      const available = Math.max(1, container.clientWidth - parseFloat(styles.paddingLeft) - parseFloat(styles.paddingRight))
      if (request === fitRequest.current && fitModeRef.current === 'width') commitScale(available / natural.width, 0.1)
    } catch { if (request === fitRequest.current) onError?.() }
  }, [document, page, commitScale, onError])

  const fitHeight = useCallback(async (): Promise<void> => {
    if (!document || !scrollRef.current) return
    const request = ++fitRequest.current
    try {
      const natural = (await document.getPage(Math.min(document.numPages, Math.max(1, page)))).getViewport({ scale: 1 })
      const available = Math.max(300, (scrollRef.current?.clientHeight ?? 0) - 36)
      if (request === fitRequest.current && fitModeRef.current === 'height') commitScale(available / natural.height)
    } catch { if (request === fitRequest.current) onError?.() }
  }, [document, page, commitScale, onError])

  useLayoutEffect(() => {
    if (zoomCommit.current !== undefined) return
    zoomTarget.current = scale
    visualScaleRef.current = scale
    setVisualScale(scale)
  }, [scale])

  useEffect(() => () => {
    ++fitRequest.current
    cancelZoom()
    if (scrollFrame.current !== undefined) cancelAnimationFrame(scrollFrame.current)
    scrollFrame.current = undefined
  }, [document, cancelZoom])

  useEffect(() => {
    localStorage.setItem('knowex:reading-mode', mode)
    if (fitMode === 'width') void fitWidth()
    if (fitMode === 'height') void fitHeight()
  }, [mode, fitMode, fitWidth, fitHeight])

  useEffect(() => {
    if (fitMode === 'none' || !scrollRef.current) return
    const observer = new ResizeObserver(() => { if (fitMode === 'width') void fitWidth(); else void fitHeight() })
    observer.observe(scrollRef.current)
    return () => observer.disconnect()
  }, [fitMode, fitWidth, fitHeight])

  useEffect(() => {
    const container = scrollRef.current
    if (!container) return
    const onWheel = (event: WheelEvent): void => {
      if (!event.ctrlKey && !event.metaKey) return
      event.preventDefault()
      const rect = container.getBoundingClientRect()
      const localX = event.clientX - rect.left
      const localY = event.clientY - rect.top
      const next = clampScale(zoomTarget.current * Math.exp(-event.deltaY * 0.0015))
      if (Math.abs(next - zoomTarget.current) < 0.001) return
      // Subsequent wheel events keep the preceding frame's anchor correction;
      // only entering manual mode needs to cancel an automatic fit request.
      if (fitModeRef.current !== 'none') setFitMode('none')
      zoomTarget.current = next
      if (zoomFrame.current !== undefined) cancelAnimationFrame(zoomFrame.current)
      zoomFrame.current = requestAnimationFrame(() => {
        zoomFrame.current = undefined
        const previous = visualScaleRef.current
        const anchorX = container.scrollLeft + localX
        const anchorY = container.scrollTop + localY
        visualScaleRef.current = next
        setVisualScale(next)
        if (zoomAnchorFrame.current !== undefined) cancelAnimationFrame(zoomAnchorFrame.current)
        zoomAnchorFrame.current = requestAnimationFrame(() => {
          zoomAnchorFrame.current = undefined
          const ratio = next / previous
          container.scrollLeft = anchorX * ratio - localX
          container.scrollTop = anchorY * ratio - localY
        })
      })
      if (zoomCommit.current !== undefined) clearTimeout(zoomCommit.current)
      zoomCommit.current = setTimeout(() => {
        zoomCommit.current = undefined
        onScaleChange(zoomTarget.current)
      }, 170)
    }
    container.addEventListener('wheel', onWheel, { passive: false })
    return () => container.removeEventListener('wheel', onWheel)
  }, [onScaleChange, setFitMode])

  const setManualScale = (next: number): void => {
    setFitMode('none')
    commitScale(next)
  }

  const goToPage = useCallback((nextPage: number): void => {
    onPageChange(Math.max(1, Math.min(document?.numPages ?? 1, nextPage)))
  }, [document, onPageChange])

  const registerPage = useCallback((pageNumber: number, element: HTMLDivElement | null): void => {
    if (element) pageElements.current.set(pageNumber, element)
    else pageElements.current.delete(pageNumber)
  }, [])

  const restoreScrollAnchor = useCallback((): void => {
    if (mode !== 'continuous') return
    const container = scrollRef.current
    const element = pageElements.current.get(scrollAnchor.current.page)
    if (!container || !element) return
    const rect = element.getBoundingClientRect()
    container.scrollTop += rect.top - container.getBoundingClientRect().top + scrollAnchor.current.fraction * rect.height
  }, [mode])

  const reportVisiblePage = (): void => {
    if (mode !== 'continuous' || !scrollRef.current) return
    if (scrollFrame.current) cancelAnimationFrame(scrollFrame.current)
    scrollFrame.current = requestAnimationFrame(() => {
      const container = scrollRef.current
      if (!container) return
      const center = container.getBoundingClientRect().top + container.clientHeight * 0.38
      let nearestPage = page
      let nearestDistance = Number.POSITIVE_INFINITY
      for (const [pageNumber, element] of pageElements.current) {
        const rect = element.getBoundingClientRect()
        const distance = Math.abs(rect.top + Math.min(rect.height / 2, container.clientHeight * 0.3) - center)
        if (distance < nearestDistance) { nearestDistance = distance; nearestPage = pageNumber }
      }
      const anchorRect = pageElements.current.get(nearestPage)?.getBoundingClientRect()
      if (anchorRect?.height) scrollAnchor.current = { page: nearestPage, fraction: (container.getBoundingClientRect().top - anchorRect.top) / anchorRect.height }
      if (nearestPage !== lastReportedPage.current) { lastReportedPage.current = nearestPage; onPageChange(nearestPage) }
    })
  }

  useLayoutEffect(() => {
    if (!document || mode !== 'continuous') return
    if (scrolledDocument.current === document && page === lastReportedPage.current) return
    // Initial metadata load must scroll too: the saved page already equals the state.
    scrolledDocument.current = document
    lastReportedPage.current = page
    scrollAnchor.current = { page, fraction: 0 }
    // scrollIntoView also scrolls every clipping ancestor, which can move the
    // reader toolbar above the split pane when restoring a saved note.
    restoreScrollAnchor()
  }, [document, mode, page, restoreScrollAnchor])

  useLayoutEffect(() => { restoreScrollAnchor() }, [scale, visualScale, restoreScrollAnchor])

  return { scrollRef, fitMode, visualScale, setFitMode, fitWidth, fitHeight, setManualScale, goToPage, registerPage, restoreScrollAnchor, reportVisiblePage }
}
