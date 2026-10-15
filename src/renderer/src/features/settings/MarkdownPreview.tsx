/** Help documents share the same safe Markdown renderer as AI answers; source text is never executed. */
import { ReadingAnswer } from '../chat/ReadingAnswer'
export function MarkdownPreview({ markdown }: { markdown: string }): React.JSX.Element {
  return <div className="markdown-preview"><ReadingAnswer content={markdown} /></div>
}
