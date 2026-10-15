/** Display-only Markdown adaptation. Stored/copied text is authoritative; code
 * spans and fenced examples must never be interpreted as mathematical notation. */
export function normalizeMathDelimiters(content: string): string {
  const convertPlain = (text: string): string => text.split(/(`+[^`]*`+)/g).map(part => part.startsWith('`') ? part : part
    .replace(/(?<!\\)\\\[([\s\S]*?)(?<!\\)\\\]/g, (_, math: string) => `\n$$\n${math.trim()}\n$$\n`)
    .replace(/(?<!\\)\\\(([^\n]*?)(?<!\\)\\\)/g, (_, math: string) => `$${math.trim()}$`)).join('')
  // Normalize quoted blocks independently so display-math line breaks keep their quote prefix.
  const convert = (text: string): string => text.split(/(^> ?[^\n]*(?:\n> ?[^\n]*)*)/gm).map(part => part.startsWith('>') ? normalizeMathDelimiters(part.replace(/^> ?/gm, '')).split('\n').map(line => `> ${line}`).join('\n') : convertPlain(part)).join('')
  const output: string[] = []
  let pending = ''
  let fence: string | undefined
  for (const line of content.split('\n')) {
    const marker = line.match(/^\s{0,3}(`{3,}|~{3,})/ )?.[1]
    if (fence) {
      output.push(line)
      if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = undefined
    } else if (marker) {
      output.push(convert(pending)); pending = ''; output.push(line); fence = marker
    } else pending += `${line}\n`
  }
  if (pending) output.push(convert(pending).replace(/\n$/, ''))
  return output.join('\n')
}

/** Quote every line so multiline citations remain a single Markdown quote on export. */
export function composeQuotedQuestion(question: string, quote?: string): string {
  return quote ? `${quote.trim().split(/\r?\n/).map(line => `> ${line}`).join('\n')}\n\n${question.trim()}` : question.trim()
}
