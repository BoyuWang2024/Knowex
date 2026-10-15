/** Formatting regressions: both math syntaxes render, code stays literal, exports stay Markdown. */
import { describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { normalizeMathDelimiters, composeQuotedQuestion } from './message-markdown'
import { ReadingAnswer } from './ReadingAnswer'
vi.mock('../../i18n/I18nProvider', () => ({ useI18n: () => ({ language: 'zh-CN' }) }))
describe('message reading', () => {
  it('renders inline and display LaTeX alongside ordinary Markdown', () => {
    const source = String.raw`**Attention** uses \(QK^\top\).
\[
\frac{QK^\top}{\sqrt{d_k}}
\]`
    const html = renderToStaticMarkup(createElement(ReadingAnswer, { content: source }))
    expect(html).toContain('<strong>Attention</strong>')
    expect(html).toContain('katex-display')
    expect(html).toContain('class="katex"')
    expect(source).toContain('\\[')
  })
  it('leaves code samples and existing dollar math untouched', () => {
    const source = '```tex\n\\(x\\)\n```\n`\\[x\\]` and $y$'
    expect(normalizeMathDelimiters(source).trim()).toBe(source)
    expect(normalizeMathDelimiters('```tex\n\\(x\\)')).toContain('\\(x\\)')
  })
  it('keeps multiline quoted Markdown intact for saving and copying', () => {
    const prompt = composeQuotedQuestion('为什么？', '第一行\n\n**第二行**')
    expect(prompt).toBe('> 第一行\n> \n> **第二行**\n\n为什么？')
    const html = renderToStaticMarkup(createElement(ReadingAnswer, { content: prompt }))
    expect(html).toContain('class="message-quote"')
    expect(html).toContain('<strong>第二行</strong>')
    expect(html).toContain('为什么？')
    const quotedMath = renderToStaticMarkup(createElement(ReadingAnswer, { content: composeQuotedQuestion('解释', String.raw`\[x^2\]`) }))
    expect(quotedMath).toContain('katex-display')
    expect(quotedMath).not.toContain('katex-error')
  })
})
