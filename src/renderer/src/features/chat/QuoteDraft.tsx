/** Local quote draft shared by document and video composers. Removing it only
 * changes the unsent question; saved messages remain untouched. */
import { ReadingAnswer } from './ReadingAnswer'
import { useI18n } from '../../i18n/I18nProvider'
export function QuoteDraft({ text, onRemove }: { text: string; onRemove(): void }): React.JSX.Element {
  const { language } = useI18n()
  const en = language === 'en-US'
  return <div className="quote-draft"><details className="message-quote"><summary>{en ? 'Quoted text' : '引用内容'} · {text.replace(/\s+/g, ' ').slice(0, 72)}</summary><ReadingAnswer content={text} /></details><button type="button" className="button" onClick={onRemove}>{en ? 'Remove quote' : '取消引用'}</button></div>
}
