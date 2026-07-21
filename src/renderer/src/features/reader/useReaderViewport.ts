import { useCallback, useEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { ReadingMode } from '@shared/domain/models'
import type { FitMode } from './reader-types'

interface Options {
  document: PDFDocumentProxy | null
  page: number
  scale: number
  mode: ReadingMode
  onPageChange(page: number): void
  onScaleChange(scale: number): void
}

const clampScale = (scale: number): number => Math.max(0.45, Math.min(3, scale))

export function useReaderViewport({ document, page, scale, mode, onPageChange, onScaleChange }: Options) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const pageElements = useRef(new Map<number, HTMLDivElement>())
  const lastReportedPage = useRef(page)
  const scrollFrame = useRef<number | undefined>(undefined)
  const [fitMode, setFitMode] = useState<FitMode>('width')

  const fitWidth = useCallback(async (): Promise<void> => {
    if (!document || !scrollRef.current) return
    const natural = (await document.getPage(page)).getViewport({ scale: 1 })
    const available = Math.max(280, scrollRef.current.clientWidth - 48)
    onScaleChange(clampScale(available / natural.width))
  }, [document, page, onScaleChange])

  const fitHeight = useCallback(async (): Promise<void> => {
    if (!document || !scrollRef.current) return
    const natural = (await document.getPage(page)).getViewport({ scale: 1 })
    const available = Math.max(300, scrollRef.current.clientHeight - 36)
    onScaleChange(clampScale(available / natural.height))
  }, [document, page, onScaleChange])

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
      const anchorX = container.scrollLeft + event.clientX - rect.left
      const anchorY = container.scrollTop + event.clientY - rect.top
      const next = clampScale(scale * (event.deltaY < 0 ? 1.1 : 0.9))
      if (next === scale) return
      setFitMode('none')
      onScaleChange(next)
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const ratio = next / scale
        container.scrollLeft = anchorX * ratio - (event.clientX - rect.left)
        container.scrollTop = anchorY * ratio - (event.clientY - rect.top)
      }))
    }
    container.addEventListener('wheel', onWheel, { passive: false })
    return () => container.removeEventListener('wheel', onWheel)
  }, [scale, onScaleChange])

  const setManualScale = (next: number): void => {
    setFitMode('none')
    onScaleChange(clampScale(next))
  }

  const goToPage = useCallback((nextPage: number): void => {
    onPageChange(Math.max(1, Math.min(document?.numPages ?? 1, nextPage)))
  }, [document, onPageChange])

  const registerPage = useCallback((pageNumber: number, element: HTMLDivElement | null): void => {
    if (element) pageElements.current.set(pageNumber, element)
    else pageElements.current.delete(pageNumber)
  }, [])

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
      if (nearestPage !== lastReportedPage.current) { lastReportedPage.current = nearestPage; onPageChange(nearestPage) }
    })
  }

  useEffect(() => {
    if (mode !== 'continuous' || page === lastReportedPage.current) return
    lastReportedPage.current = page
    pageElements.current.get(page)?.scrollIntoView({ block: 'start' })
  }, [mode, page])

  return { scrollRef, fitMode, setFitMode, fitWidth, fitHeight, setManualScale, goToPage, registerPage, reportVisiblePage }
}
