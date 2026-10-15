/** Branch compatibility: old linear notes remain readable and branching never
 * submits sibling answers, failed turns, or cyclic ancestors implicitly. */
import { describe, expect, it } from 'vitest'
import { conversationHeads, conversationPath, conversationHistory } from './conversation'
import type { ChatMessage } from './annotation'
import { updateRegionInputSchema } from '../contracts/schemas/annotation'
const msg = (id: string, parentId?: string | null): ChatMessage => ({ id, parentId, role: 'user', content: id, createdAt: '2026-10-13T00:00:00Z' })
describe('conversation branches', () => {
  it('reads legacy chains and isolates sibling branches after reopening', () => {
    const messages = [msg('a'), msg('b'), msg('c', 'a'), msg('d', 'c')]
    expect(conversationPath(messages, 'b').map(m => m.id)).toEqual(['a', 'b'])
    expect(conversationPath(JSON.parse(JSON.stringify(messages)), 'd').map(m => m.id)).toEqual(['a', 'c', 'd'])
    expect(conversationHeads(messages).map(m => m.id)).toEqual(['b', 'd'])
    expect(conversationPath(messages, null)).toEqual([])
  })
  it('terminates malformed cycles and missing references', () => {
    expect(conversationPath([msg('a', 'b'), msg('b', 'a')])).toHaveLength(2)
    expect(conversationPath([msg('a', 'missing')]).map(m => m.id)).toEqual(['a'])
  })
  it('retains evidence snapshots across the IPC boundary', () => {
    const trace = { sourceId: 'E1', page: 4, evidence: 'source', annotation: 'original note', noteUpdatedAt: '2026-10-13', transport: 'connection/model', imageCount: 0, historyIds: ['prior'] }
    const input = updateRegionInputSchema.parse({ regionId: 'r', title: '', annotation: '', tags: [], conversation: [{ ...msg('a', null), status: 'failed', trace }] })
    expect(input.conversation[0]).toMatchObject({ parentId: null, status: 'failed', trace })
  })
})

it('keeps failed turns visible but excludes them from bounded model history', () => {
  const messages = Array.from({ length: 30 }, (_, i) => [{ ...msg('q' + i), role: 'user' as const }, { ...msg('a' + i), role: 'assistant' as const }]).flat()
  messages.push({ ...msg('failed'), role: 'user' }, { ...msg('error'), role: 'assistant', status: 'failed' })
  expect(conversationHistory(messages)).toHaveLength(40)
  expect(conversationHistory(messages).at(-1)?.id).toBe('a29')
})
