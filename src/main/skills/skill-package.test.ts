/** Untrusted Skill packages are parsed as bounded data, never code. */
import { describe, expect, it } from 'vitest'
import { collectSkillPackages, safeSkillPath } from './skill-package'
const skill = (name = 'paper-test', extra = '') => Buffer.from(`---\nname: ${name}\ndescription: Test paper workflow\n${extra}---\nRead supplied evidence only.`)
describe('skill package validation', () => {
  it('finds nested repository skills and inherits the repository license', () => {
    const result = collectSkillPackages(new Map([['repo/LICENSE', Buffer.from('MIT License')], ['repo/skills/paper-test/SKILL.md', skill()], ['repo/skills/paper-test/references/guide.md', Buffer.from('Evidence checks')]]), 'test')
    expect(result).toHaveLength(1); expect(result[0]).toMatchObject({ name: 'paper-test', license: 'MIT License', runnable: true })
    expect(result[0].files['references/guide.md']).toBe('Evidence checks')
  })
  it.each(['../escape', '/absolute', 'C:/escape', 'foo\\..\\escape', 'foo:stream', 'foo/CON.txt', 'foo./bar', 'x//y'])('rejects unsafe path %s', path => expect(() => safeSkillPath(path)).toThrow())
  it('rejects duplicate names, aliases and excessive body size', () => {
    expect(() => collectSkillPackages(new Map([['a/SKILL.md', skill()], ['b/SKILL.md', skill()]]), 'test')).toThrow(/duplicate/i)
    expect(() => collectSkillPackages(new Map([['SKILL.md', skill('paper-test', 'metadata: &a [*a]\n')]]), 'test')).toThrow()
    expect(() => collectSkillPackages(new Map([['SKILL.md', Buffer.concat([skill(), Buffer.alloc(140000)])]]), 'test')).toThrow(/size/i)
  })
  it('reports unsupported scripts and tool permissions without retaining executable files', () => {
    const [result] = collectSkillPackages(new Map([['SKILL.md', skill('paper-test', 'allowed-tools: Bash WebSearch\n')], ['scripts/run.py', Buffer.from('raise Exception()')]]), 'test')
    expect(result.runnable).toBe(false); expect(result.limitations.join(' ')).toMatch(/Bash/); expect(result.files['scripts/run.py']).toBeUndefined()
  })
})
