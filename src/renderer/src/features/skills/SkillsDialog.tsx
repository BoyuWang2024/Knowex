/** Research Skills workspace keeps task drafts across dialog closes. Closing an
 * active task cancels it; only explicit Save writes a reviewed Markdown result. */
import { useEffect, useRef, useState } from 'react'
import type { LiteratureSearchResult, SkillRunResult, SkillSummary } from '@shared/domain/skills'
import { useModalFocus } from '../../components/useModalFocus'
import { useI18n } from '../../i18n/I18nProvider'
import { AIModelControls } from '../ai/AIModelControls'
import { useAIInference } from '../ai/useAIInference'
import { MarkdownPreview } from '../settings/MarkdownPreview'
import { SkillManager } from './SkillManager'
import { skillLabel } from './skill-labels'
export function SkillsDialog({ open, onClose, material }: { open: boolean; onClose(): void; material?: string }): React.JSX.Element | null {
  const { language } = useI18n(); const en = language === 'en-US'
  const [visited, setVisited] = useState(false), [tab, setTab] = useState<'run' | 'manage' | 'saved'>('run')
  const [skills, setSkills] = useState<SkillSummary[]>([]), [skillId, setSkillId] = useState('builtin:paper-translation')
  const [question, setQuestion] = useState(''), [evidence, setEvidence] = useState(''), [query, setQuery] = useState('')
  const [search, setSearch] = useState<(LiteratureSearchResult & { token: string })>(), [searching, setSearching] = useState(false)
  const [result, setResult] = useState<SkillRunResult>(), [output, setOutput] = useState(''), [savedPath, setSavedPath] = useState('')
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [saving, setSaving] = useState(false)
  const [history, setHistory] = useState<Array<{ id: string; title: string }>>([]), [savedText, setSavedText] = useState('')
  const active = useRef<string | undefined>(undefined), ai = useAIInference(`skills:${skillId}`)
  const close = (): void => { if (active.current) void window.knowex.skills.cancel(active.current).catch(() => {}); onClose() }
  const ref = useModalFocus(open, close, !saving)
  const refresh = (): void => { void window.knowex.skills.list().then(setSkills).catch(error => setError(String(error))) }
  useEffect(() => { if (open) { setVisited(true); refresh() } }, [open])
  useEffect(() => () => { if (active.current) void window.knowex.skills.cancel(active.current).catch(() => {}) }, [])
  const skill = skills.find(item => item.id === skillId)
  const run = async (): Promise<void> => {
    if (active.current) return
    const requestId = crypto.randomUUID(); active.current = requestId; setBusy(true); setError('')
    try { const next = await window.knowex.skills.run({ skillId, requestId, question, material: evidence, searchToken: search?.token, inference: ai.snapshot() }); setResult(next); setOutput(next.answer); setSavedPath('') }
    catch (error) { setError(String(error)) }
    finally { active.current = undefined; setBusy(false) }
  }
  const showSaved = (): void => { setTab('saved'); setError(''); void window.knowex.skills.history().then(setHistory).catch(error => setError(String(error))) }
  if (!open && !visited) return null
  return <div className="dialog-backdrop" hidden={!open} style={!open ? { display: 'none' } : undefined}>
    <section className="dialog skills-dialog" ref={ref} role="dialog" aria-modal="true" aria-label={en ? 'Research Skills' : '科研 Skills'}>
      <header className="dialog-header"><h2>{en ? 'Research Skills' : '科研 Skills'}</h2><button className="button" disabled={saving} onClick={close}>{en ? 'Close' : '关闭'}</button></header>
      <nav className="skill-actions" aria-label={en ? 'Skills views' : '技能视图'}><button className="button" aria-pressed={tab === 'run'} disabled={busy} onClick={() => setTab('run')}>{en ? 'Use Skills' : '使用技能'}</button><button className="button" aria-pressed={tab === 'manage'} disabled={busy} onClick={() => setTab('manage')}>{en ? 'Manage Skills' : '管理技能'}</button><button className="button" aria-pressed={tab === 'saved'} disabled={busy} onClick={showSaved}>{en ? 'Saved notes' : '已保存笔记'}</button></nav>
      {error && <p className="inline-error" role="alert">{error}</p>}
      <div hidden={tab !== 'run'} className="skills-task">
        <fieldset disabled={busy || saving} className="skills-task-fields">
          <label className="field"><span>{en ? 'Research workflow' : '科研流程'}</span><select value={skillId} onChange={event => { setSkillId(event.target.value); setError('') }}>{skills.map(item => <option key={item.id} value={item.id} disabled={!item.enabled || !item.runnable}>{skillLabel(item.name, en)}{!item.enabled ? (en ? ' · disabled' : ' · 已停用') : !item.runnable ? (en ? ' · adapt first' : ' · 待适配') : ''}</option>)}</select></label>
          <p className="settings-help">{skill?.description}</p>
          <AIModelControls connections={ai.connections} value={ai.value} onChange={ai.setValue} />
          {!ai.connection && <p className="settings-help">{en ? 'Configure an AI connection in Settings first.' : '请先在设置中配置 AI 连接。'}</p>}
          <label className="field"><span>{en ? 'Task' : '任务要求'}</span><textarea rows={2} maxLength={5000} value={question} onChange={event => setQuestion(event.target.value)} placeholder={en ? 'Translate into Chinese; preserve numbers and terminology.' : '例如：翻译为中文，保留数字和术语。'} /></label>
          <label className="field"><span>{en ? 'Source material' : '原文材料'}</span><textarea rows={5} maxLength={60000} value={evidence} onChange={event => setEvidence(event.target.value)} /></label>
          {material && <button className="button" onClick={() => setEvidence(current => [current, material].filter(Boolean).join('\n\n').slice(0, 60000))}>{en ? 'Append selected note evidence' : '追加当前笔记依据'}</button>}
          <details className="skill-search"><summary>{en ? 'Find literature (Crossref)' : '检索文献（Crossref）'}</summary><p className="settings-help">{en ? 'Only the query is sent to Crossref. Results are metadata, not verified full text.' : '仅把检索词发送至 Crossref。返回题录元数据，不代表已核实全文。'}</p><label className="field"><span>{en ? 'Literature query' : '文献检索词'}</span><input value={query} maxLength={300} onChange={event => setQuery(event.target.value)} /></label><button className="button" disabled={searching || query.trim().length < 2} onClick={() => { setSearching(true); setError(''); void window.knowex.skills.search(query.trim()).then(setSearch).catch(error => setError(String(error))).finally(() => setSearching(false)) }}>{searching ? (en ? 'Searching…' : '检索中…') : (en ? 'Search literature' : '检索文献')}</button></details>
          {search && <section className="skill-sources"><p>{search.provider} · {search.query} · {search.retrievedAt} · {search.sources.length}</p>{search.sources.map(source => <p key={source.doi}><a href={source.url} target="_blank" rel="noreferrer">{source.title}</a> · {source.year ?? '—'}</p>)}<button className="button" onClick={() => setSearch(undefined)}>{en ? 'Remove search evidence' : '移除检索依据'}</button></section>}
        </fieldset>
        <div className="skill-actions">{busy ? <button className="button" onClick={() => { if (active.current) void window.knowex.skills.cancel(active.current).catch(error => setError(String(error))) }}>{en ? 'Stop' : '停止'}</button> : <button className="button primary" disabled={saving || searching || !question.trim() || !ai.connection || !skill?.enabled || !skill.runnable} onClick={() => void run()}>{en ? 'Run Skill' : '运行技能'}</button>}{busy && <span role="status">{en ? 'Running…' : '正在运行…'}</span>}</div>
        {result && <section className="skill-result"><h3>{en ? 'Review result' : '检查结果'} · {skillLabel(result.skill.name, en)}</h3><label className="field"><span>{en ? 'Editable result' : '可编辑结果'}</span><textarea rows={10} value={output} maxLength={100000} disabled={busy || saving || Boolean(savedPath)} onChange={event => setOutput(event.target.value)} /></label><details><summary>{en ? 'Reading preview' : '阅读预览'}</summary><MarkdownPreview markdown={output} /></details><button className="button primary" disabled={busy || saving || !output.trim() || Boolean(savedPath)} onClick={() => { setSaving(true); setError(''); void window.knowex.skills.save({ runId: result.runId, content: output }).then(setSavedPath).catch(error => setError(String(error))).finally(() => setSaving(false)) }}>{saving ? (en ? 'Saving…' : '保存中…') : (en ? 'Save as note' : '保存为笔记')}</button>{savedPath && <p role="status" className="skill-source">{en ? 'Saved' : '已保存'}: {savedPath}</p>}</section>}
      </div>
      <div hidden={tab !== 'manage'}><SkillManager onChanged={refresh} /></div>
      {tab === 'saved' && <section className="skill-history"><p className="settings-help">{en ? 'Notes in the current workspace' : '当前工作区的技能笔记'}</p>{history.length ? history.map(item => <button key={item.id} className="button" onClick={() => void window.knowex.skills.readSaved(item.id).then(setSavedText).catch(error => setError(String(error)))}>{skillLabel(item.title, en)} · {item.id.slice(0, 8)}</button>) : <p>{en ? 'No saved Skill notes yet.' : '暂无已保存的技能笔记。'}</p>}{savedText && <MarkdownPreview markdown={savedText} />}</section>}
    </section>
  </div>
}
