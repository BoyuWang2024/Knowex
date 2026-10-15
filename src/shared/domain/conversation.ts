/** Append-only conversation branches. Legacy messages form a linear chain;
 * explicit null starts a new branch. Missing parents/cycles never leak other branches into context. */
import type { ChatMessage } from './annotation'

export function conversationPath(messages: ChatMessage[], head: string | null | undefined = messages.at(-1)?.id): ChatMessage[] {
  const result: ChatMessage[] = []
  const seen = new Set<string>()
  let id = head
  while (id && !seen.has(id)) {
    const index = messages.findIndex((message) => message.id === id)
    if (index < 0) break
    const message = messages[index]
    seen.add(id)
    result.unshift(message)
    id = message.parentId === undefined ? messages[index - 1]?.id : message.parentId
  }
  return result
}

export function conversationHeads(messages: ChatMessage[]): ChatMessage[] {
  const parents = new Set(messages.map((message, index) => message.parentId === undefined ? messages[index - 1]?.id : message.parentId))
  return messages.filter((message) => !parents.has(message.id))
}

/** Only completed pairs enter model context; all turns remain in the durable log.
 * Current IPC bounds context to 40 messages (20 rounds), never the stored history. */
export function conversationHistory(path: ChatMessage[]): ChatMessage[] {
  const complete: ChatMessage[] = []
  for (let i = 0; i < path.length - 1; i++) {
    const question = path[i], answer = path[i + 1]
    if (question.role === 'user' && answer.role === 'assistant' && (!answer.status || answer.status === 'complete')) complete.push(question, answer)
  }
  return complete.slice(-40)
}
