/** AI query planning plus verified Crossref metadata. Each panel owns its
 * cancellation handle; stale responses cannot replace another evidence view. */
import { useEffect, useRef, useState } from 'react'
import type { LiteratureSearchResult } from '@shared/domain/skills'
import { AIModelControls } from '../ai/AIModelControls'
import { useAIInference } from '../ai/useAIInference'
import { useI18n } from '../../i18n/I18nProvider'

export function AIResearchPanel({ context, initialQuery, onConfigure }: { context?: string; initialQuery?: string; onConfigure(): void }): React.JSX.Element {
  const { language } = useI18n(); const en = language === 'en-US'
  const ai = useAIInference('literature-research')
  const [query, setQuery] = useState(initialQuery ?? ''), [error, setError] = useState('')
  const [fromYear, setFromYear] = useState(''), [toYear, setToYear] = useState(''), [count, setCount] = useState(8)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<LiteratureSearchResult & { originalQuery: string }>()
  const active = useRef<string | undefined>(undefined)
  const cancel = (): void => {
    const id = active.current; active.current = undefined; setBusy(false)
    if (id) void window.knowex.research.cancel(id).catch(() => {})
  }
  useEffect(() => { setResult(undefined); return cancel }, [context])
  const search = async (): Promise<void> => {
    if (active.current || !ai.connection || query.trim().length < 2) return
    const from = fromYear ? Number(fromYear) : undefined, to = toYear ? Number(toYear) : undefined
    if ([from, to].some(year => year !== undefined && (!Number.isInteger(year) || year < 1900 || year > new Date().getFullYear() + 1)) || (from && to && from > to)) return setError(en ? 'Check publication years.' : '请检查发表年份范围。')
    const id = crypto.randomUUID(); active.current = id; setBusy(true); setError(''); setResult(undefined)
    try {
      const response = await window.knowex.research.search({ requestId: id, query: query.trim(), context: context?.slice(0, 6000), inference: ai.snapshot(), numResults: count, fromYear: from, toYear: to })
      if (active.current === id) setResult(response)
    } catch (error) { if (active.current === id) setError(error instanceof Error ? error.message : String(error)) }
    finally { if (active.current === id) { active.current = undefined; setBusy(false) } }
  }
  return <section className="ai-research-panel">
    <AIModelControls connections={ai.connections} value={ai.value} onChange={ai.setValue} disabled={busy} />
    {!ai.connection && <button className="button" onClick={onConfigure}>{en ? 'Configure AI connection' : '配置 AI 连接'}</button>}
    <p className="settings-help">{en ? 'The selected API or CLI plans the query; Crossref provides publication records and available abstracts. No Exa key required. Metadata is not full-text verification.' : '所选 API 或 CLI 生成检索词，Crossref 提供文献题录和可用摘要，无需 Exa 密钥。题录不代表已核验全文。'}</p>
    <fieldset className="skills-task-fields" disabled={busy}>
      <label className="field"><span>{en ? 'Research question' : '文献检索问题'}</span><textarea rows={3} maxLength={2000} value={query} onChange={event => setQuery(event.target.value)} /></label>
      <details className="exa-inline-filters"><summary>{en ? 'Publication filters' : '发表筛选'}</summary><div>
        <label><span>{en ? 'From year' : '起始年份'}</span><input type="number" value={fromYear} min={1900} max={new Date().getFullYear() + 1} onChange={event => setFromYear(event.target.value)} /></label>
        <label><span>{en ? 'To year' : '截止年份'}</span><input type="number" value={toYear} min={1900} max={new Date().getFullYear() + 1} onChange={event => setToYear(event.target.value)} /></label>
        <label><span>{en ? 'Results' : '结果数量'}</span><select value={count} onChange={event => setCount(Number(event.target.value))}>{[5, 8, 10].map(value => <option key={value} value={value}>{value}</option>)}</select></label>
      </div></details>
    </fieldset>
    {busy ? <button className="button" onClick={cancel}>{en ? 'Stop search' : '停止检索'}</button> : <button className="button primary" disabled={!ai.connection || query.trim().length < 2} onClick={() => void search()}>{en ? 'Search literature' : '检索文献'}</button>}
    {busy && <p role="status">{en ? 'Planning query and retrieving records…' : '正在生成检索词并查询文献…'}</p>}
    {(error || ai.error) && <p className="inline-error" role="alert">{error || ai.error}</p>}
    {result && <div className="exa-inline-results">
      <p role="status">Crossref · {result.sources.length} · {result.query}</p>
      {!result.sources.length && <p>{en ? 'No records found. Try broader keywords.' : '未找到题录，请放宽检索关键词。'}</p>}
      {result.sources.map(source => <article key={source.doi}>
        <strong>{source.title}</strong><p>{source.authors} · {source.year ?? '—'} · {source.publisher}</p>
        <p>DOI: {source.doi}</p>
        {source.abstract && <details><summary>{en ? 'Indexed abstract' : '索引摘要'}</summary><p>{source.abstract}</p></details>}
        <button className="button" onClick={() => void window.knowex.exa.openSource(source.url).catch(reason => setError(String(reason)))}>{en ? 'Open publication' : '打开文献来源'}</button>
      </article>)}
    </div>}
  </section>
}
