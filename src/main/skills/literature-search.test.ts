/** Search receipts preserve source metadata and reject fabricated/expired IDs. */
import { expect, it } from 'vitest'
import { LiteratureSearch } from './literature-search'
it('normalizes bounded metadata, preserves the query and returns detached receipts', async () => {
  let requested = ''
  const service = new LiteratureSearch(async url => {
    requested = String(url)
    return Response.json({ message: { items: [{ DOI: '10.1234/example', title: ['<i>Real title</i>'], author: [{ given: 'A', family: 'B' }], published: { 'date-parts': [[2020]] }, publisher: 'Publisher' }, { DOI: 'javascript:bad', title: ['Bad URL'] }] } })
  })
  const result = await service.search('graph materials')
  expect(requested).toContain('query.bibliographic=graph+materials')
  expect(result.sources).toEqual([{ title: 'Real title', doi: '10.1234/example', authors: 'A B', year: 2020, publisher: 'Publisher', url: 'https://doi.org/10.1234/example' }])
  const copy = service.get(result.token); copy.sources[0].title = 'changed'
  expect(service.get(result.token).sources[0].title).toBe('Real title')
  expect(() => service.get('not-issued')).toThrow(/expired/)
})
