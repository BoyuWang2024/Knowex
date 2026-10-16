/** GitHub imports pin every text download to one resolved commit and preserve
 * inherited licenses without acquiring script execution or link access. */
import { expect, it, vi } from 'vitest'
import { readGitHubSkills } from './skill-github'
const sha = 'a'.repeat(40)
it('resolves a branch once and includes the selected folder and repository license', async () => {
  const fetcher = vi.fn(async (url: string | URL | Request) => {
    const value = String(url)
    if (value.includes('/commits/')) return Response.json({ sha })
    if (value.includes('/git/trees/')) return Response.json({ tree: [
      { path: 'skills/paper/SKILL.md', type: 'blob', mode: '100644' },
      { path: 'skills/paper/references/help.md', type: 'blob', mode: '100644' },
      { path: 'skills/paper/scripts/run.py', type: 'blob', mode: '100755' },
      { path: 'skills/other/SKILL.md', type: 'blob', mode: '100644' },
      { path: 'LICENSE.md', type: 'blob', mode: '100644' }
    ] })
    expect(value).toContain('/' + sha + '/')
    return new Response('text')
  })
  const result = await readGitHubSkills('https://github.com/owner/repo/tree/main/skills/paper', fetcher as typeof fetch)
  expect(result.source).toBe(`https://github.com/owner/repo/tree/${sha}/skills/paper`)
  expect([...result.files.keys()]).toEqual(['skills/paper/SKILL.md', 'skills/paper/references/help.md', 'skills/paper/scripts/run.py', 'LICENSE.md'])
  expect(result.files.get('skills/paper/scripts/run.py')?.length).toBe(0)
  expect(fetcher.mock.calls.some(([url]) => String(url).endsWith('.py'))).toBe(false)
})
it('rejects a symbolic link before downloading its target', async () => {
  const fetcher = vi.fn(async (url: string | URL | Request) => String(url).includes('/commits/') ? Response.json({ sha }) : Response.json({ tree: [{ path: 'SKILL.md', type: 'blob', mode: '120000' }] }))
  await expect(readGitHubSkills('https://github.com/owner/repo', fetcher as typeof fetch)).rejects.toThrow(/links/)
  expect(fetcher).toHaveBeenCalledTimes(2)
})
