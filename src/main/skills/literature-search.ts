/** Explicit Crossref metadata search. Search receipts retain actual query/time;
 * a DOI record is not evidence that the full text or a scientific claim was verified. */
import { randomUUID } from 'node:crypto'
import type { LiteratureSearchResult, LiteratureSource } from '../../shared/domain/skills'
import { fetchBounded } from './bounded-download'
const text = (value: unknown, limit: number): string => typeof value === 'string' ? value.replace(/<[^>]*>/g, '').slice(0, limit) : ''
export class LiteratureSearch {
  private receipts = new Map<string, LiteratureSearchResult>()
  constructor(private readonly fetcher: typeof fetch = fetch) {}
  async search(query: string, options: { rows?: number; fromYear?: number; toYear?: number; signal?: AbortSignal } = {}): Promise<LiteratureSearchResult & { token: string }> {
    const rows = Math.max(1, Math.min(12, options.rows ?? 12))
    const url = new URL('https://api.crossref.org/works'); url.searchParams.set('query.bibliographic', query); url.searchParams.set('rows', String(rows)); url.searchParams.set('select', 'DOI,title,author,published,publisher,abstract')
    const filters = [options.fromYear ? `from-pub-date:${options.fromYear}-01-01` : '', options.toYear ? `until-pub-date:${options.toYear}-12-31` : ''].filter(Boolean)
    if (filters.length) url.searchParams.set('filter', filters.join(','))
    const data = JSON.parse((await fetchBounded(url.href, 2 * 1024 * 1024, this.fetcher, options.signal)).toString('utf8'))
    if (!Array.isArray(data.message?.items)) throw new Error('Invalid Crossref response / 检索服务返回格式无效')
    const sources: LiteratureSource[] = data.message.items.slice(0, rows).flatMap((item: Record<string, unknown>) => {
      const doi = text(item.DOI, 200), title = text(Array.isArray(item.title) ? item.title[0] : '', 1000)
      if (!/^10\.\d{4,9}\/\S+$/.test(doi) || !title) return []
      const published = item.published as { 'date-parts'?: number[][] } | undefined
      const year = published?.['date-parts']?.[0]?.[0]
      const authors = Array.isArray(item.author) ? item.author.slice(0, 20).map(author => [text(author.given, 80), text(author.family, 80)].filter(Boolean).join(' ')).join('; ') : ''
      return [{ title, doi, url: `https://doi.org/${encodeURIComponent(doi).replace(/%2F/gi, '/')}`, authors, publisher: text(item.publisher, 200), year: typeof year === 'number' && year > 1000 && year < 3000 ? year : undefined, ...(item.abstract ? { abstract: text(item.abstract, 12000) } : {}) }]
    })
    const token = randomUUID(), result: LiteratureSearchResult = { query, provider: 'Crossref', retrievedAt: new Date().toISOString(), sources }
    while (this.receipts.size >= 10) this.receipts.delete(this.receipts.keys().next().value!)
    this.receipts.set(token, result); return { ...result, token }
  }
  get(token: string): LiteratureSearchResult {
    const result = this.receipts.get(token)
    if (!result || Date.now() - Date.parse(result.retrievedAt) > 30 * 60 * 1000) throw new Error('Search receipt expired; search again / 检索记录已过期，请重新检索')
    return structuredClone(result)
  }
}
