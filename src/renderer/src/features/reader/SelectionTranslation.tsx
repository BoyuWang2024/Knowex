/** Page-local transient translator. Calls the typed AI bridge directly, never note APIs.
 * Request identity prevents late results after close, language changes or retries. */
import { useEffect, useRef, useState } from 'react'
import { useFloatingPanelDrag } from '../../components/useFloatingPanelDrag'
import { createPortal } from 'react-dom'
import { Languages, X } from 'lucide-react'
import { translationLanguages, type TranslateSelectionInput } from '@shared/contracts/schemas/translation'
import { useI18n } from '../../i18n/I18nProvider'
import type { NormalizedRect } from '@shared/domain/models'
import { AIModelControls } from '../ai/AIModelControls'
import { useAIInference } from '../ai/useAIInference'
import { ReadingAnswer } from '../chat/ReadingAnswer'

export interface TranslationSelection {
  /** Page-relative geometry survives browser selection loss; never persisted. */
  rects: NormalizedRect[]
  text?: string
  imageDataUrl?: string
  x: number
  y: number
}

export function SelectionTranslation({ source, onClose }: { source: TranslationSelection; onClose(): void }): React.JSX.Element {
  const { language } = useI18n()
  const en = language === 'en-US'
  const [target, setTarget] = useState<TranslateSelectionInput['targetLanguage']>('zh-CN')
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const inference = useAIInference('selection-translation')
  const floating = useFloatingPanelDrag(source.x, source.y)
  const { panel, position } = floating
  const active = useRef<string | undefined>(undefined)
  const languageSelect = useRef<HTMLSelectElement>(null)
  const cancel = (): void => {
    const id = active.current
    active.current = undefined
    if (id) void window.knowex.ai.cancel(id).catch(() => {})
  }
  useEffect(() => {
    languageSelect.current?.focus()
    return cancel
  }, [])
  useEffect(() => {
    // Native PDF focus and the language picker can move focus outside React's
    // dialog subtree. Escape must still dismiss the temporary selection.
    const dismiss = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault(); event.stopPropagation(); onClose()
    }
    const outside = (event: PointerEvent): void => {
      if (!panel.current?.contains(event.target as Node)) onClose()
    }
    window.addEventListener('keydown', dismiss, true)
    window.addEventListener('pointerdown', outside)
    return () => { window.removeEventListener('keydown', dismiss, true); window.removeEventListener('pointerdown', outside) }
  }, [onClose])
  const translate = async (nextTarget = target): Promise<void> => {
    cancel()
    const requestId = crypto.randomUUID()
    active.current = requestId
    setBusy(true); setError(''); setAnswer(''); setCopied(false)
    try {
      const result = await window.knowex.ai.translate({ requestId, targetLanguage: nextTarget, text: source.text, imageDataUrl: source.imageDataUrl, inference: inference.snapshot() })
      if (active.current !== requestId) return
      if (!result.answer.trim()) throw new Error(en ? 'Empty translation. Please retry.' : '未收到译文，请重试。')
      setAnswer(result.answer)
    } catch (failure) {
      if (active.current === requestId) setError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      if (active.current === requestId) { active.current = undefined; setBusy(false) }
    }
  }
  return createPortal(<div ref={panel} className="selection-translation" role="dialog" aria-label={en ? 'Translate selection' : '翻译选区'} style={position} onPointerDown={floating.onPointerDown} onPointerMove={floating.onPointerMove} onPointerUp={floating.onPointerUp} onPointerCancel={floating.onPointerUp} onLostPointerCapture={floating.onLostPointerCapture} onClick={event => event.stopPropagation()}
    onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onClose() } }}>
    <header data-drag-handle><strong data-drag-handle tabIndex={0} role="button" aria-label={en ? 'Move translation (arrow keys)' : '移动翻译浮窗（方向键）'} onKeyDown={floating.onHandleKeyDown}><Languages size={18} />{en ? 'Translate selection' : '翻译选区'}</strong><button type="button" className="icon-button" aria-label={en ? 'Close translation' : '关闭翻译'} onClick={onClose}><X size={18} /></button></header>
    <div className="translation-controls"><label><span>{en ? 'Translate to' : '译为'}</span><select ref={languageSelect} value={target} onChange={event => {
      const next = event.target.value as typeof target
      setTarget(next)
      if (busy || answer || error) void translate(next)
    }}>{Object.entries(translationLanguages).map(([code, name]) => <option value={code} key={code}>{name}</option>)}</select></label>
    <button type="button" className="button primary" disabled={busy} onClick={() => void translate()}>{error ? (en ? 'Retry' : '重试') : (en ? 'Translate' : '翻译')}</button></div>
    <details className="translation-source"><summary>{inference.connection?.name ?? (en ? 'AI connection' : 'AI 连接')}</summary><AIModelControls connections={inference.connections} value={inference.value} onChange={inference.setValue} disabled={busy} />{inference.error && <p role="alert">{inference.error}</p>}</details>
    <div className="translation-result" aria-busy={busy}>
      {busy && <p role="status">{en ? `Translating to ${translationLanguages[target]}…` : `正在翻译为${translationLanguages[target]}…`}</p>}
      {error && <div role="alert"><p>{error}</p><p>{en ? 'Retry, or check the active connection in Settings → AI connections.' : '可重试，或前往“设置 → AI 连接”检查当前连接。'}</p></div>}
      {answer && <ReadingAnswer content={answer} />}
    </div>
    {answer && <button type="button" className="button" onClick={() => { void navigator.clipboard.writeText(answer).then(() => setCopied(true)).catch(() => setError(en ? 'Copy failed. Please retry.' : '复制失败，请重试。')) }}>{copied ? (en ? 'Copied' : '已复制') : (en ? 'Copy translation' : '复制译文')}</button>}
    <details className="translation-source"><summary>{en ? 'Original' : '原文'}</summary>{source.text ? <p>{source.text}</p> : <img src={source.imageDataUrl} alt={en ? 'Selected region' : '框选区域'} />}</details>
  </div>, document.querySelector('.app-shell') ?? document.body)
}
