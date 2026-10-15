/** Reader navigation owns only the visible document's outline, thumbnails and
 * search. Cancelled/failed PDF work must not publish stale results or escape UI. */
import { FileText, LayoutGrid, List, MessageSquareText, Search, X } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type * as pdfjs from 'pdfjs-dist'
import type { RegionRecord } from '@shared/domain/models'
import { annotationKind } from '@shared/domain/models'
import { useI18n } from '../../i18n/I18nProvider'
import { readOutlineEntries, searchDocumentText, type OutlineEntry, type SearchResult } from './document-navigation'

type NavigatorTab = 'pages' | 'annotations' | 'outline' | 'search'

interface Props {
  document: pdfjs.PDFDocumentProxy
  activePage: number
  regions: RegionRecord[]
  onPageChange(page: number): void
  onRegionClick(id: string): void
  onSearchMatches(matches: Record<number, string[]>): void
}

function PageThumbnail({ document, page, active, onClick }: { document: pdfjs.PDFDocumentProxy; page: number; active: boolean; onClick(): void }): React.JSX.Element {
  const { t } = useI18n()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let task: pdfjs.RenderTask | undefined
    let cancelled = false
    setFailed(false)
    void document.getPage(page).then(async (pdfPage) => {
      if (cancelled || !canvasRef.current) return
      const natural = pdfPage.getViewport({ scale: 1 })
      const viewport = pdfPage.getViewport({ scale: 126 / natural.width })
      const canvas = canvasRef.current
      const context = canvas.getContext('2d')
      if (!context) return
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      task = pdfPage.render({ canvas, canvasContext: context, viewport })
      await task.promise
    }).catch(() => { if (!cancelled) setFailed(true) })
    return () => { cancelled = true; task?.cancel() }
  }, [document, page])
  return <button type="button" className={`page-thumbnail ${active ? 'active' : ''}`} aria-label={t('common.page', { page })} aria-current={active ? 'page' : undefined} title={failed ? t('reader.previewUnavailable') : undefined} onClick={onClick}><canvas ref={canvasRef} hidden={failed} aria-hidden="true" />{failed && <FileText aria-label={t('reader.previewUnavailable')} />}<span>{page}</span></button>
}

export function ReaderNavigator({ document, activePage, regions, onPageChange, onRegionClick, onSearchMatches }: Props): React.JSX.Element {
  const { t } = useI18n()
  const [tab, setTab] = useState<NavigatorTab>('pages')
  const [outline, setOutline] = useState<OutlineEntry[]>([])
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchResult[]>([])
  const [searching, setSearching] = useState(false)
  const [searched, setSearched] = useState(false)
  const [searchError, setSearchError] = useState('')
  const [outlineError, setOutlineError] = useState('')
  const [outlineLoading, setOutlineLoading] = useState(false)
  const [outlineRetry, setOutlineRetry] = useState(0)
  const searchRequest = useRef<AbortController | undefined>(undefined)
  const navigationId = useId()
  const searchInput = useRef<HTMLInputElement>(null)
  const annotationTitle = (region: RegionRecord): string => {
    const kind = annotationKind(region)
    if (kind === 'highlight') return t('region.highlight')
    if (kind === 'underline') return t('region.underline')
    if (kind === 'note') return t('region.note')
    if (kind === 'zotero') return t('region.zotero')
    return t('region.untitled')
  }

  useLayoutEffect(() => {
    const controller = new AbortController()
    setOutline([]); setOutlineError(''); setOutlineLoading(true)
    void readOutlineEntries(document, controller.signal).then(items => {
      if (!controller.signal.aborted) setOutline(items)
    }).catch(error => { if (!controller.signal.aborted) setOutlineError(String(error)) })
      .finally(() => { if (!controller.signal.aborted) setOutlineLoading(false) })
    return () => controller.abort()
  }, [document, outlineRetry])

  useLayoutEffect(() => {
    searchRequest.current?.abort()
    setQuery(''); setResults([]); setSearching(false); setSearched(false); setSearchError('')
    onSearchMatches({})
    return () => { searchRequest.current?.abort() }
  }, [document, onSearchMatches])

  const cancelSearch = (): void => {
    searchRequest.current?.abort()
    searchRequest.current = undefined
    setSearching(false)
  }

  const search = async (): Promise<void> => {
    cancelSearch()
    setResults([]); onSearchMatches({}); setSearched(false); setSearchError('')
    if (!query.trim()) return
    const controller = new AbortController()
    searchRequest.current = controller
    setSearching(true)
    try {
      const found = await searchDocumentText(document, query, controller.signal)
      if (controller.signal.aborted) return
      setResults(found); setSearched(true)
      onSearchMatches(Object.fromEntries(found.map(result => [result.page, result.terms])))
    } catch (error) {
      if (!controller.signal.aborted) setSearchError(String(error))
    } finally {
      if (!controller.signal.aborted) { setSearching(false); searchRequest.current = undefined }
    }
  }

  const tabs = [
    { key: 'pages', label: t('reader.thumbnails'), Icon: LayoutGrid },
    { key: 'annotations', label: t('region.title'), Icon: MessageSquareText },
    { key: 'outline', label: t('reader.outline'), Icon: List },
    { key: 'search', label: t('reader.search'), Icon: Search }
  ] as const

  return (
    <aside className="reader-navigator">
      <div className="navigator-tabs" role="tablist" aria-label={t('reader.navigation')} onKeyDown={event => {
        const index = tabs.findIndex(item => item.key === tab)
        const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : undefined
        if (next === undefined) return
        event.preventDefault(); setTab(tabs[next].key)
        event.currentTarget.querySelectorAll<HTMLButtonElement>('[role=tab]')[next]?.focus()
      }}>
        {tabs.map(({ key, label, Icon }) => <button key={key} id={`${navigationId}-${key}`} type="button" role="tab" aria-selected={tab === key} aria-controls={`${navigationId}-panel`} tabIndex={tab === key ? 0 : -1} className={tab === key ? 'active' : ''} title={label} aria-label={label} onClick={() => { setTab(key); if (key === 'search') requestAnimationFrame(() => searchInput.current?.focus()) }}><Icon size={17} /></button>)}
      </div>
      <div className="navigator-content" id={`${navigationId}-panel`} role="tabpanel" aria-labelledby={`${navigationId}-${tab}`}>
        {tab === 'pages' && <div className="thumbnail-list">{Array.from({ length: document.numPages }, (_, index) => <PageThumbnail key={index + 1} document={document} page={index + 1} active={activePage === index + 1} onClick={() => onPageChange(index + 1)} />)}</div>}
        {tab === 'annotations' && <div className="navigator-list">{regions.length === 0 ? <p>{t('region.emptyTitle')}</p> : regions.map((region) => <button type="button" key={region.note.id} onClick={() => { onPageChange(region.asset.anchor.pageOrSlide); onRegionClick(region.note.id) }}><FileText size={14} /><span><strong>{region.note.title || annotationTitle(region)}</strong><small>{t('common.page', { page: region.asset.anchor.pageOrSlide })} · {region.asset.selectedText?.slice(0, 72)}</small></span></button>)}</div>}
        {tab === 'outline' && <div className="navigator-list outline-list">
          {outlineLoading ? <p role="status">{t('reader.outlineLoading')}</p>
            : outlineError ? <div className="navigator-error">
              <p role="alert">{t('reader.outlineFailed')} {outlineError}</p>
              <button type="button" onClick={() => setOutlineRetry(value => value + 1)}>{t('reader.retryNavigation')}</button>
            </div>
            : outline.length === 0 ? <p>{t('reader.noOutline')}</p>
            : outline.map((item, index) => <button type="button" key={`${item.title}-${index}`} disabled={!item.page} style={{ paddingLeft: 9 + item.depth * 13 }} onClick={() => item.page && onPageChange(item.page)}>
              <span><strong>{item.title}</strong>{item.page && <small>{t('common.page', { page: item.page })}</small>}</span>
            </button>)}
        </div>}
        {tab === 'search' && <div className="navigator-search">
          <form onSubmit={event => { event.preventDefault(); void search() }}>
            <input ref={searchInput} value={query} aria-label={t('reader.searchDocument')} placeholder={t('reader.searchDocument')}
              onKeyDown={event => { if (event.key === 'Escape' && searching) { event.preventDefault(); event.stopPropagation(); cancelSearch() } }}
              onChange={event => { cancelSearch(); setQuery(event.target.value); setResults([]); setSearched(false); setSearchError(''); onSearchMatches({}) }} />
            {searching
              ? <button type="button" title={t('common.cancel')} aria-label={t('common.cancel')} onClick={cancelSearch}><X size={15} /></button>
              : <button type="submit" title={t('reader.search')} aria-label={t('reader.search')} disabled={!query.trim()}><Search size={15} /></button>}
          </form>
          {searchError && <p className="navigator-error" role="alert">{t('reader.searchFailed')} {searchError}</p>}
          {searching ? <p role="status">{t('reader.searching')}</p> : <div className="navigator-list">
            {searched && results.length === 0 && <p role="status">{t('reader.noSearchResults')}</p>}
            {results.map(result => <button type="button" key={result.page} onClick={() => onPageChange(result.page)}>
              <span><strong>{t('common.page', { page: result.page })}{!result.exact && <em>{t('reader.fuzzyMatch')}</em>}</strong><small>{highlightExcerpt(result.excerpt, result.terms)}</small></span>
            </button>)}
          </div>}
        </div>}
      </div>
    </aside>
  )
}

function highlightExcerpt(excerpt: string, terms: string[]): React.ReactNode[] {
  if (!terms.length) return [excerpt]
  const pattern = new RegExp(`(${terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi')
  return excerpt.split(pattern).map((part, index) => terms.some((term) => part.toLocaleLowerCase() === term.toLocaleLowerCase()) ? <mark key={index}>{part}</mark> : part)
}
