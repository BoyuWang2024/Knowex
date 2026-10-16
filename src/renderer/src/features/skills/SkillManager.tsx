/** Skill import previews disclose provenance, licenses and runtime limits before
 * installation. State changes go through the typed main-process library only. */
import { useEffect, useState } from 'react'
import type { SkillSummary, SkillDetail, SkillImportPreview } from '@shared/domain/skills'
import type { SkillImportInput } from '@shared/contracts/schemas/skills'
import { useI18n } from '../../i18n/I18nProvider'
import { MarkdownPreview } from '../settings/MarkdownPreview'
import { skillLabel } from './skill-labels'
export function SkillManager({ onChanged }: { onChanged?(): void }): React.JSX.Element {
  const { language } = useI18n(); const en = language === 'en-US'
  const [skills, setSkills] = useState<SkillSummary[]>([]), [preview, setPreview] = useState<SkillImportPreview | null>(null)
  const [selected, setSelected] = useState<string[]>([]), [url, setUrl] = useState(''), [error, setError] = useState(''), [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false), [detail, setDetail] = useState<SkillDetail>(), [removing, setRemoving] = useState<string>()
  useEffect(() => { void window.knowex.skills.list().then(setSkills).catch(error => setError(String(error))) }, [])
  const action = async (run: () => Promise<void>): Promise<void> => { setBusy(true); setError(''); setStatus(''); try { await run() } catch (error) { setError(String(error)) } finally { setBusy(false) } }
  const imported = async (input: SkillImportInput): Promise<void> => action(async () => { const value = await window.knowex.skills.preview(input); setPreview(value); setSelected(value?.candidates.filter(item => item.runnable).map(item => item.name) ?? []) })
  const update = (value: SkillSummary[]): void => { setSkills(value); onChanged?.(); setStatus(en ? 'Library updated' : '技能库已更新') }
  const toggle = (item: SkillSummary, enabled: boolean): void => {
    // Reflect the click immediately, then reconcile with the atomic save receipt.
    setSkills(current => current.map(value => value.id === item.id ? { ...value, enabled } : value))
    void action(async () => { try { update(await window.knowex.skills.setEnabled({ id: item.id, enabled })) } catch (error) { setSkills(current => current.map(value => value.id === item.id ? item : value)); throw error } })
  }
  return <div className="skill-manager">
    <p className="settings-help">{en ? 'Bundled workflows work offline until you run AI. User Skills survive app upgrades. Only instruction documents run; scripts and external tool dependencies require adaptation.' : '内置流程随安装包提供；用户安装的技能在升级时保留。支持指令文档，脚本和外部工具依赖需要适配。运行 AI 时使用所选连接。'}</p>
    <fieldset disabled={busy} className="skill-import">
      <legend>{en ? 'Install Skills' : '安装 Skills'}</legend>
      <div className="skill-actions"><button className="button" onClick={() => void imported({ kind: 'folder' })}>{en ? 'Import folder' : '导入文件夹'}</button><button className="button" onClick={() => void imported({ kind: 'zip' })}>{en ? 'Import ZIP' : '导入 ZIP'}</button></div>
      <label className="field"><span>{en ? 'Public GitHub repository or skill folder URL' : '公开 GitHub 仓库或技能目录地址'}</span><input value={url} maxLength={500} placeholder="https://github.com/owner/repo/tree/main/skills/example" onChange={event => setUrl(event.target.value)} /></label>
      <button className="button" disabled={!url.trim()} onClick={() => void imported({ kind: 'github', url: url.trim() })}>{en ? 'Preview GitHub import' : '预览 GitHub 导入'}</button>
    </fieldset>
    {preview && <section className="settings-card skill-preview" aria-label={en ? 'Import preview' : '导入预览'}>
      <h3>{en ? 'Review before installing' : '检查后安装'}</h3><p className="skill-source">{preview.source}</p>
      {preview.candidates.map(item => <div key={item.name} className="skill-candidate"><label className="checkbox-field"><input type="checkbox" disabled={busy} checked={selected.includes(item.name)} onChange={event => setSelected(event.target.checked ? [...selected, item.name] : selected.filter(name => name !== item.name))} /><strong>{item.name}</strong></label><p>{item.description}</p><p>{en ? 'License' : '许可'}: {item.license}</p>{item.limitations.map(value => <p key={value} className="settings-help">{value}</p>)}</div>)}
      <div className="skill-actions"><button className="button primary" disabled={busy || !selected.length} onClick={() => void action(async () => { update(await window.knowex.skills.install({ token: preview.token, names: selected })); setPreview(null) })}>{en ? 'Install selected' : '安装所选技能'}</button><button className="button" disabled={busy} onClick={() => setPreview(null)}>{en ? 'Cancel import' : '取消导入'}</button></div>
    </section>}
    {error && <p className="inline-error" role="alert">{error}</p>}<p role="status">{busy ? (en ? 'Working…' : '正在处理…') : status}</p>
    <div className="skill-catalog">{skills.map(item => <article className="settings-card skill-card" key={item.id}>
      <h3>{skillLabel(item.name, en)} <span className="settings-help">{item.builtin ? (en ? 'Bundled' : '内置') : (en ? 'Installed' : '用户安装')}</span></h3><p>{item.description}</p>
      <div className="skill-actions"><label className="checkbox-field"><input type="checkbox" checked={item.enabled} disabled={busy} onChange={event => toggle(item, event.target.checked)} />{en ? 'Enabled' : '启用'}</label><button className="button" disabled={busy} onClick={() => void action(async () => setDetail(await window.knowex.skills.detail(item.id)))}>{en ? 'Instructions and source' : '指令与来源'}</button>{!item.builtin && <button className="button" disabled={busy} onClick={() => setRemoving(item.id)}>{en ? 'Uninstall' : '卸载'}</button>}</div>
      {!item.runnable && <p className="settings-help">{en ? 'Needs adaptation before running' : '需要适配后才能运行'}: {item.limitations.join('；')}</p>}
      {removing === item.id && <div className="skill-actions"><span>{en ? 'Remove this installed copy? Saved notes remain.' : '卸载该技能副本？已保存的笔记会保留。'}</span><button className="button danger" disabled={busy} onClick={() => void action(async () => { update(await window.knowex.skills.remove(item.id)); setRemoving(undefined); if (detail?.id === item.id) setDetail(undefined) })}>{en ? 'Confirm uninstall' : '确认卸载'}</button><button className="button" onClick={() => setRemoving(undefined)}>{en ? 'Keep' : '保留'}</button></div>}
    </article>)}</div>
    {detail && <section className="settings-card skill-detail"><div className="skill-actions"><h3>{detail.name}</h3><button className="button" onClick={() => setDetail(undefined)}>{en ? 'Close details' : '收起详情'}</button></div><p className="skill-source">{detail.source} · {detail.license}<br />SHA-256: {detail.digest}</p><MarkdownPreview markdown={detail.body} />{Object.entries(detail.references).map(([name, text]) => <details key={name}><summary>{name}</summary><pre>{text}</pre></details>)}</section>}
  </div>
}
