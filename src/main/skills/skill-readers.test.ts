/** Malicious ZIP regression fixtures use stored ZIP records, never a filesystem extraction. */
import { crc32 } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { readSkillZip } from './skill-readers'
import { parseGitHubSkillUrl } from './skill-github'
import { fetchBounded } from './bounded-download'
function zip(entries: Array<{ name: string; text?: string; mode?: number; size?: number }>): Buffer {
  const local: Buffer[] = [], central: Buffer[] = []; let offset = 0
  for (const entry of entries) {
    const name = Buffer.from(entry.name), data = Buffer.from(entry.text ?? 'test'), crc = crc32(data)
    const header = Buffer.alloc(30); header.writeUInt32LE(0x04034b50); header.writeUInt16LE(20, 4); header.writeUInt32LE(crc, 14); header.writeUInt32LE(data.length, 18); header.writeUInt32LE(entry.size ?? data.length, 22); header.writeUInt16LE(name.length, 26)
    const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50); cd.writeUInt16LE(0x0314, 4); cd.writeUInt16LE(20, 6); cd.writeUInt32LE(crc, 16); cd.writeUInt32LE(data.length, 20); cd.writeUInt32LE(entry.size ?? data.length, 24); cd.writeUInt16LE(name.length, 28); cd.writeUInt32LE(((entry.mode ?? 0o100644) << 16) >>> 0, 38); cd.writeUInt32LE(offset, 42)
    local.push(header, name, data); central.push(cd, name); offset += header.length + name.length + data.length
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16)
  return Buffer.concat([...local, directory, end])
}
describe('Skill ZIP and network boundaries', () => {
  it('reads normal files', async () => expect((await readSkillZip(zip([{ name: 'repo/SKILL.md', text: 'body' }]))).get('repo/SKILL.md')?.toString()).toBe('body'))
  it.each([
    [{ name: '../escape' }], [{ name: 'link', mode: 0o120777 }], [{ name: 'huge', size: 100000000 }], [{ name: 'same' }, { name: 'SAME' }], [{ name: 'file:ads' }]
  ].map(entries => ({ entries })))('rejects unsafe archives %#', async ({ entries }) => { await expect(readSkillZip(zip(entries))).rejects.toThrow() })
  it('pins acceptable GitHub URLs and refuses credentials, query, arbitrary hosts', () => {
    expect(parseGitHubSkillUrl('https://github.com/owner/repo/tree/main/skills/paper')).toMatchObject({ owner: 'owner', repository: 'repo', ref: 'main', subpath: 'skills/paper' })
    for (const value of ['http://github.com/a/b', 'https://evil.test/a/b', 'https://token@github.com/a/b', 'https://github.com/a/b?token=x', 'https://github.com/a/b/tree/main/x%2fy']) expect(() => parseGitHubSkillUrl(value)).toThrow()
  })
  it('limits streaming downloads without trusting content-length', async () => {
    await expect(fetchBounded('https://github.com', 4, async () => new Response('12345'))).rejects.toThrow(/size/)
  })
  it('explains GitHub rate limits without exposing response contents', async () => {
    await expect(fetchBounded('https://api.github.com/repos/a/b', 100, async () => new Response('private upstream details', { status: 403, headers: { 'x-ratelimit-remaining': '0' } }))).rejects.toThrow(/GitHub.*ZIP/)
  })
})
