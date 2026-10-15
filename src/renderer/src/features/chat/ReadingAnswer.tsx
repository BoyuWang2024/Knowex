/** Safe local reading pass shared by document/video answers and help previews.
 * Raw output remains authoritative. HTML is ignored and math cannot invoke trusted commands. */
import { normalizeMathDelimiters } from './message-markdown'
import { useI18n } from '../../i18n/I18nProvider'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import 'katex/dist/katex.min.css'

export function ReadingAnswer({ content }: { content: string }): React.JSX.Element {
  const { language } = useI18n()
  return <div className="reading-answer"><Markdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[[rehypeKatex, { trust: false, strict: 'ignore' }]]} skipHtml components={{ blockquote: ({ children }) => <details className="message-quote"><summary>{language === 'en-US' ? 'Quoted text' : '引用内容'}</summary><blockquote>{children}</blockquote></details>, a: ({ href, children }) => <a href={href} target="_blank" rel="noreferrer noopener">{children}</a>, img: ({ alt }) => <span>{alt}</span> }}>{normalizeMathDelimiters(content)}</Markdown></div>
}
