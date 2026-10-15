/** PDF.js navigation adapter shared by the reader outline and text search.
 * Results use one-based UI pages; cancellation must not publish obsolete data. */
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { fuzzyMatch } from './fuzzy-search'

export interface OutlineEntry { title: string; page?: number; depth: number }
export interface SearchResult { page: number; excerpt: string; terms: string[]; exact: boolean }
type NavigationDocument = Pick<PDFDocumentProxy, 'numPages' | 'getOutline' | 'getDestination' | 'getPageIndex' | 'getPage'>

export async function readOutlineEntries(document: NavigationDocument, signal?: AbortSignal): Promise<OutlineEntry[]> {
  signal?.throwIfAborted()
  const outline = await document.getOutline()
  signal?.throwIfAborted()
  if (!outline) return []
  const entries: OutlineEntry[] = []
  const visit = async (items: Awaited<ReturnType<NavigationDocument['getOutline']>>, depth: number): Promise<void> => {
    if (!items) return
    for (const item of items) {
      signal?.throwIfAborted()
      let page: number | undefined
      try {
        const destination = typeof item.dest === 'string' ? await document.getDestination(item.dest) : item.dest
        signal?.throwIfAborted()
        if (Array.isArray(destination)) {
          const target = destination[0]
          // PDF.js accepts either an indirect reference or a zero-based integer,
          // including zero. Invalid links leave the row visible but disabled.
          const index = Number.isInteger(target) ? target : target && typeof target === 'object' ? await document.getPageIndex(target) : undefined
          if (Number.isInteger(index) && index >= 0 && index < document.numPages) page = index + 1
        }
      } catch { /* One malformed bookmark must not hide its siblings/children. */ }
      signal?.throwIfAborted()
      entries.push({ title: item.title || '—', page, depth })
      await visit(item.items, depth + 1)
    }
  }
  await visit(outline, 0)
  return entries
}

export async function searchDocumentText(document: NavigationDocument, query: string, signal?: AbortSignal): Promise<SearchResult[]> {
  signal?.throwIfAborted()
  const needle = query.trim().toLocaleLowerCase()
  if (!needle) return []
  const found: SearchResult[] = []
  for (let page = 1; page <= document.numPages; page++) {
    signal?.throwIfAborted()
    const pdfPage = await document.getPage(page)
    signal?.throwIfAborted()
    const content = await pdfPage.getTextContent()
    signal?.throwIfAborted()
    const text = content.items.map(item => 'str' in item ? item.str : '').join(' ').replace(/\s+/g, ' ')
    const match = fuzzyMatch(text, needle)
    if (match.matched) found.push({ page, excerpt: text.slice(Math.max(0, match.index - 52), Math.min(text.length, match.index + Math.max(needle.length, 20) + 90)), terms: match.terms, exact: match.exact })
  }
  return found
}
