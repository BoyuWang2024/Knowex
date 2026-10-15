/** Regression coverage for note discovery: multilingual matching, ranking and untrusted AI output. */
import { describe, expect, it } from 'vitest'
import type { RegionRecord } from '@shared/domain/models'
import { findNotes, frequentTags, parseSuggestedTags, parseTags } from './note-discovery'
const region = (title: string, annotation: string, tags: string[], selectedText = '') => ({ note: { title, annotation, tags }, asset: { selectedText } }) as RegionRecord

describe('note discovery', () => {
  const notes = [region('Attention', '实验数据分析', ['模型', 'Method', 'method'], 'Transformer'), region('Baseline', '比较实验', ['模型', '结果'])]
  it('matches terms across title, annotation, tags and original evidence', () => {
    expect(findNotes(notes, 'attention 数据')).toEqual([notes[0]])
    expect(findNotes(notes, 'TRANSFORMER method')).toEqual([notes[0]])
    expect(findNotes(notes, '不存在')).toEqual([])
    expect(findNotes(notes, ' ')).toEqual(notes)
  })
  it('counts each keyword once per note and ranks frequent keywords first', () => {
    expect(frequentTags(notes)[0]).toEqual({ tag: '模型', count: 2 })
    expect(frequentTags(notes).find(value => value.tag === 'Method')?.count).toBe(1)
  })
  it('preserves manually entered labels while deduplicating Chinese and English separators', () => {
    expect(parseTags('模型，实验方法;模型\nMethod,method')).toEqual(['模型', '实验方法', 'Method'])
  })
  it('rejects prose and malformed model responses, accepts bounded JSON suggestions', () => {
    expect(parseSuggestedTags('```json\n["实验方法", "实验方法", "模型"]\n```')).toEqual(['实验方法', '模型'])
    expect(() => parseSuggestedTags('以下是标签：实验方法')).toThrow()
    expect(() => parseSuggestedTags('{"tags":[]}')).toThrow()
    expect(() => parseSuggestedTags('[1]')).toThrow()
    expect(parseSuggestedTags(JSON.stringify(['x'.repeat(31)]))).toEqual([])
  })
})
