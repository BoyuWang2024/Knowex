/** Public GitHub imports resolve a ref to an immutable commit before downloading.
 * No user credentials are read, no git hooks run, and redirects are rejected. */
import { safeSkillPath, SKILL_LIMITS } from './skill-package'
import { fetchBounded } from './bounded-download'
export function parseGitHubSkillUrl(value: string): { owner: string; repository: string; ref: string; subpath: string } {
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.hostname !== 'github.com' || url.port || url.username || url.password || url.search || url.hash || url.pathname.includes('%')) throw new Error('请输入公开的 GitHub HTTPS 仓库地址 / Use a public GitHub HTTPS repository URL')
  const [owner, rawRepo, kind, ref, ...rest] = url.pathname.replace(/^\/|\/$/g, '').split('/')
  const repository = rawRepo?.replace(/\.git$/, '')
  if (!/^[\w-]+$/.test(owner ?? '') || !/^[\w.-]+$/.test(repository ?? '') || repository === '.' || repository === '..' || (kind && kind !== 'tree') || (kind && !ref)) throw new Error('Invalid GitHub repository URL')
  if (ref && !/^[\w.-]+$/.test(ref)) throw new Error('Use a commit SHA or a branch without slashes')
  const subpath = rest.join('/'); if (subpath) safeSkillPath(subpath)
  return { owner, repository, ref: ref ?? 'HEAD', subpath }
}
export async function readGitHubSkills(value: string, fetcher: typeof fetch = fetch): Promise<{ files: Map<string, Buffer>; source: string }> {
  const { owner, repository, ref, subpath } = parseGitHubSkillUrl(value)
  const base = `${owner}/${repository}`
  const commit = JSON.parse((await fetchBounded(`https://api.github.com/repos/${base}/commits/${encodeURIComponent(ref)}`, 2 * 1024 * 1024, fetcher)).toString('utf8'))
  if (typeof commit.sha !== 'string' || !/^[a-f0-9]{40}$/.test(commit.sha)) throw new Error('Invalid GitHub commit response')
  const tree = JSON.parse((await fetchBounded(`https://api.github.com/repos/${base}/git/trees/${commit.sha}?recursive=1`, 8 * 1024 * 1024, fetcher)).toString('utf8'))
  if (tree.truncated || !Array.isArray(tree.tree)) throw new Error('Repository tree too large; import a local folder / 仓库过大，请导入本地目录')
  type Entry = { path: string; type: string; mode: string; size?: number }
  const entries = (tree.tree as Entry[]).filter(item => item.type !== 'tree' && (!subpath || item.path.startsWith(subpath + '/') || /^licen[cs]e(?:\.md|\.txt)?$/i.test(item.path)))
  if (entries.length > SKILL_LIMITS.files) throw new Error('Choose a specific skill folder / 请指定技能子目录')
  const files = new Map<string, Buffer>(); let total = 0; let downloads = 0
  // Read text only at the pinned revision. Script names are retained as empty
  // markers so package validation reports them without downloading executable code.
  for (const entry of entries) {
    safeSkillPath(entry.path)
    if (entry.mode !== '100644' && entry.mode !== '100755') throw new Error('GitHub skill links/submodules are not supported')
    if (!/\.(md|txt|bib|csv)$/i.test(entry.path) && !/(^|\/)licen[cs]e$/i.test(entry.path)) { files.set(entry.path, Buffer.alloc(0)); continue }
    if ((entry.size ?? 0) > SKILL_LIMITS.text || ++downloads > 100) throw new Error('Choose a smaller skill folder / 请导入较小的技能目录')
    const encoded = entry.path.split('/').map(encodeURIComponent).join('/')
    const data = await fetchBounded(`https://raw.githubusercontent.com/${base}/${commit.sha}/${encoded}`, SKILL_LIMITS.text, fetcher)
    total += data.length; if (total > SKILL_LIMITS.retained) throw new Error('Skill download size limit')
    files.set(entry.path, data)
  }
  return { files, source: `https://github.com/${base}/tree/${commit.sha}${subpath ? '/' + subpath : ''}` }
}
