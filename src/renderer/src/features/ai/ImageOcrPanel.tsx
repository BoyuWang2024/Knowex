/** Explicit OCR workflow shared by document snapshots and video frames. Results
 * are editable drafts until Apply; cancellation/image changes discard late replies. */
import { AIModelControls } from './AIModelControls'
import type { AIInferenceOptions } from '@shared/domain/ai-inference'
import { useEffect, useRef, useState } from 'react'
import type { AIConnectionPublic } from '@shared/domain/models'
import { useI18n } from '../../i18n/I18nProvider'
interface Props {
  imageDataUrl: string
  applyLabel: string
  onApply(text: string): void
  onConfigure(): void
}
export function ImageOcrPanel({ imageDataUrl, applyLabel, onApply, onConfigure }: Props): React.JSX.Element {
  const { language } = useI18n(); const en = language === 'en-US'
  const [connections, setConnections] = useState<AIConnectionPublic[]>([])
  const [connectionId, setConnectionId] = useState('')
  const [inference, setInference] = useState<AIInferenceOptions>({})
  const [text, setText] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [applied, setApplied] = useState(false)
  const active = useRef<string | undefined>(undefined)
  const sequence = useRef(0)
  const refresh = async (): Promise<void> => {
    const settings = await window.knowex.ai.getSettings()
    const available = settings.connections.filter(c => c.configured && c.capabilities.vision && c.transport !== 'claude-code-cli')
    setConnections(available)
    setConnectionId(current => available.some(c => c.id === current) ? current : available.find(c => c.active)?.id ?? available[0]?.id ?? '')
  }
  useEffect(() => { let disposed = false; void refresh().catch(e => { if (!disposed) setError(String(e)) }); return () => { disposed = true } }, [])
  useEffect(() => {
    setText(undefined); setError(''); setApplied(false); setBusy(false)
    sequence.current += 1
    return () => { sequence.current += 1; if (active.current) void window.knowex.ai.cancel(active.current).catch(() => {}); active.current = undefined }
  }, [imageDataUrl])
  const recognize = async (): Promise<void> => {
    if (busy || !connectionId) return
    const requestId = crypto.randomUUID(); active.current = requestId
    const generation = sequence.current
    setBusy(true); setError(''); setApplied(false)
    try {
      const selected = connections.find(item => item.id === connectionId)
      const result = await window.knowex.ai.recognizeImage({ requestId, connectionId, imageDataUrl, inference: { ...inference, connectionId, model: inference.model?.trim() || selected?.model, reasoningEffort: inference.reasoningEffort ?? selected?.reasoningEffort ?? 'default' } })
      if (generation === sequence.current && active.current === requestId) setText(result.text)
    } catch (e) { if (generation === sequence.current && active.current === requestId) setError(e instanceof Error ? e.message : String(e)) }
    finally { if (active.current === requestId) { active.current = undefined; setBusy(false) } }
  }
  const cancel = (): void => {
    const id = active.current; active.current = undefined; sequence.current += 1; setBusy(false)
    if (id) void window.knowex.ai.cancel(id).catch(e => setError(String(e)))
  }
  return <details className="image-ocr-panel">
    <summary>{en ? 'Recognize image text (OCR)' : '识别图片文字（OCR）'}</summary>
    <div className="image-ocr-body">
      <label className="field"><span>{en ? 'Recognition connection' : '识别服务'}</span><select value={connectionId} disabled={busy} onChange={event => { setConnectionId(event.target.value); setInference({}) }}>
        {!connections.length && <option value="">{en ? 'No image-capable connection configured' : '尚未配置支持图片的连接'}</option>}
        {connections.map(c => <option key={c.id} value={c.id}>{c.name} · {c.model}</option>)}
      </select></label>
      <AIModelControls connections={connections} value={{ ...inference, connectionId }} onChange={setInference} disabled={busy} showConnection={false} />
      <p className="settings-help">{en ? 'Sends only this image through the selected connection. Review the text before applying.' : '仅通过所选连接发送这张图片，识别后请校对文字。'}</p>
      <div className="image-ocr-actions">
        {busy ? <button className="button" onClick={cancel}>{en ? 'Stop recognition' : '停止识别'}</button> : <button className="button" disabled={!connectionId} onClick={() => void recognize()}>{en ? 'Recognize text' : '识别文字'}</button>}
        <button className="button" disabled={busy} onClick={onConfigure}>{en ? 'Configure connection' : '配置连接'}</button>
        <button className="button" disabled={busy} onClick={() => void refresh().catch(e => setError(String(e)))}>{en ? 'Refresh connections' : '刷新服务'}</button>
      </div>
      {error && <p className="inline-error" role="alert">{error}</p>}
      {text !== undefined && <>
        <label className="field"><span>{en ? 'Recognized text' : '识别结果'}</span><textarea value={text} disabled={busy} maxLength={40000} rows={6} onChange={event => { setText(event.target.value); setApplied(false) }} /></label>
        <button className="button primary" disabled={busy || !text.trim() || applied} onClick={() => { onApply(text.trim()); setApplied(true) }}>{applyLabel}</button>
        {applied && <span role="status">{en ? 'Applied' : '已应用'}</span>}
      </>}
    </div>
  </details>
}
