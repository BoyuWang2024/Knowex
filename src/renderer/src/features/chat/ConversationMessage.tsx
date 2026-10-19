/** A readable turn with original text, immutable evidence snapshot, and visible
 * follow-up/branch actions. No answer content is inserted as executable HTML. */
import { useState } from 'react'
import type { ChatMessage } from '@shared/domain/models'
import { useI18n } from '../../i18n/I18nProvider'
import { useNotice } from '../../app/hooks/useNotice'
import { NoticeToast } from '../../components/NoticeToast'
import { ReadingAnswer } from './ReadingAnswer'

export function ConversationMessage({ message, onQuote, onBranch, onExcerpt, onPolish }: { message: ChatMessage; onQuote?(text: string): void; onBranch?(message: ChatMessage): void; onExcerpt?(message: ChatMessage): Promise<void>; onPolish?(message: ChatMessage): void }): React.JSX.Element {
  const { language } = useI18n()
  const en = language === 'en-US'
  const [raw, setRaw] = useState(false)
  const { notice, flash, showError } = useNotice()
  const [savingExcerpt, setSavingExcerpt] = useState(false)
  return <article className={`chat-message ${message.role}`}>
    <header className="message-meta"><strong>{message.role === 'user' ? (en ? 'You' : '你') : 'AI'}</strong><time>{new Date(message.createdAt).toLocaleString(language)}</time>{message.status && message.status !== 'complete' && <strong>{message.status === 'failed' ? (en ? 'Failed' : '未完成') : message.status === 'cancelled' ? (en ? 'Stopped' : '已停止') : (en ? 'Pending' : '处理中')}</strong>}</header>
    {!raw ? <ReadingAnswer content={message.role === 'assistant' ? message.readingContent ?? message.content : message.content} /> : <p className="message-raw">{message.content}</p>}
    <div className="message-actions">
      <button type="button" className="button" onClick={() => { void navigator.clipboard.writeText(message.content).then(() => flash('success', en ? 'Markdown copied' : '已复制 Markdown')).catch(showError) }}>{en ? 'Copy Markdown' : '复制 Markdown'}</button>
      <NoticeToast notice={notice} />
      {onQuote && <button className="button" onClick={(event) => { const selection = event.currentTarget.ownerDocument.getSelection(); const article = event.currentTarget.closest('article'); onQuote(selection?.anchorNode && selection.focusNode && article?.contains(selection.anchorNode) && article.contains(selection.focusNode) && selection.toString() ? selection.toString() : message.content) }}>{en ? 'Quote and ask' : '引用追问'}</button>}
      {onExcerpt && message.role === 'assistant' && <button className="button" disabled={savingExcerpt} onClick={() => { setSavingExcerpt(true); void onExcerpt(message).then(() => flash('success', en ? 'Saved to note' : '已摘录到笔记')).catch(showError).finally(() => setSavingExcerpt(false)) }}>{en ? 'Save to note' : '摘录到笔记'}</button>}
      <details className="message-more"><summary>{en ? 'More' : '更多'}</summary><div className="message-more-actions">
      {<button className="button" onClick={() => setRaw(!raw)}>{raw ? (en ? 'Reading version' : '阅读版') : (en ? 'Original Markdown' : 'Markdown 原文')}</button>}
      {onPolish && message.role === 'assistant' && <button className="button" onClick={() => onPolish(message)}>{en ? 'AI organize (extra call)' : 'AI 整理（额外调用）'}</button>}
      {onBranch && <button className="button" onClick={() => onBranch(message)}>{message.role === 'user' ? (en ? 'Edit as branch' : '编辑并分支') : (en ? 'Regenerate as branch' : '重新生成分支')}</button>}
      </div></details>
    </div>
    {message.trace?.inference && <p className="message-meta">{en ? 'Model' : '模型'}: {message.trace.inference.model || (en ? 'CLI default' : 'CLI 默认')} · {en ? 'Effort' : '强度'}: {message.trace.inference.reasoningEffort ?? 'default'}</p>}
    <details className="message-trace"><summary>{en ? 'Evidence and history' : '本轮依据与历史'}</summary>{message.trace ? <><p>{message.trace.sourceId} · {en ? 'Page' : '第'} {message.trace.page} · {message.trace.transport ?? (en ? 'Unknown connection' : '未知连接')}</p><blockquote>{message.trace.evidence || (en ? 'No text evidence' : '无文字证据')}</blockquote><p className="message-raw">{message.trace.annotation}</p><p>{en ? 'Note snapshot' : '笔记快照'} · {message.trace.noteUpdatedAt} · {en ? 'Images' : '图片'} {message.trace.imageCount}</p><p>{en ? 'History IDs' : '历史消息 ID'}：{message.trace.historyIds.join(', ') || '—'}</p></> : <p>{en ? 'This older message has no evidence snapshot.' : '此旧记录没有保存依据快照。'}</p>}<p>ID: {message.id}<br />{en ? 'Parent' : '上一轮'}: {message.parentId ?? '—'}</p></details>
  </article>
}
