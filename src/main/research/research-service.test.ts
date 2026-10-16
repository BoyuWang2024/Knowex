/** AI research must use indexed records, forward task choices and cancel both phases. */
import { expect, it, vi } from 'vitest'
import { ResearchService } from './research-service'

it.each(['codex-cli', 'openai-responses'])('uses the selected %s connection only to plan a query', async transport => {
  const ai = { askTask: vi.fn(async () => ({ answer: 'graph neural networks' })), cancel: vi.fn() }
  const search = { search: vi.fn(async () => ({ query: 'graph neural networks', provider: 'Crossref', sources: [{ title: 'Indexed paper', doi: '10.1234/real', url: 'https://doi.org/10.1234/real' }] })) }
  const service = new ResearchService(ai as never, search as never)
  const inference = { connectionId: transport, model: 'chosen', reasoningEffort: 'low' as const }
  const result = await service.search({ requestId: 'one', query: '图神经网络', numResults: 5, inference, fromYear: 2020 })
  expect(ai.askTask).toHaveBeenCalledWith('one', expect.objectContaining({ instructionOnly: true, images: [] }), inference)
  expect(search.search).toHaveBeenCalledWith('graph neural networks', expect.objectContaining({ rows: 5, fromYear: 2020 }))
  expect(result.sources[0].title).toBe('Indexed paper')
  expect(result.originalQuery).toBe('图神经网络')
})

it('cancels before retrieval even if a late AI response ignores cancellation', async () => {
  let resolve!: (value: { answer: string }) => void
  const ai = { askTask: vi.fn(() => new Promise(r => { resolve = r })), cancel: vi.fn() }
  const search = { search: vi.fn() }
  const service = new ResearchService(ai as never, search as never)
  const pending = service.search({ requestId: 'one', query: 'test', numResults: 5 })
  expect(service.cancel('one')).toEqual({ cancelled: true })
  resolve({ answer: 'cancelled query' })
  await expect(pending).rejects.toThrow(/cancelled/)
  expect(search.search).not.toHaveBeenCalled()
  expect(ai.cancel).toHaveBeenCalledWith('one')
})

it('rejects generated citations instead of treating them as an indexed source list', async () => {
  const ai = { askTask: async () => ({ answer: 'https://invented.test/paper' }), cancel: vi.fn() }
  const search = { search: vi.fn() }
  await expect(new ResearchService(ai as never, search as never).search({ requestId: 'bad', query: 'test', numResults: 5 })).rejects.toThrow(/query|检索词/)
  expect(search.search).not.toHaveBeenCalled()
})
