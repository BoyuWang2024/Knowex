/** Validates untrusted SKILL.md packages and retains instruction documents only.
 * All readers share these path/size rules; declarations never become permissions. */
import { createHash } from 'node:crypto'
import { posix } from 'node:path'
import { parseDocument } from 'yaml'
export const SKILL_LIMITS = { files: 4000, archive: 32 * 1024 * 1024, expanded: 64 * 1024 * 1024, text: 128 * 1024, packages: 200, retained: 8 * 1024 * 1024 }
export interface SkillPackage {
  name: string; description: string; license: string; source: string; digest: string
  body: string; files: Record<string, string>; runnable: boolean; limitations: string[]
}
export function safeSkillPath(path: string): string {
  if (path.length > 240 || !path || /[\\:\x00-\x1f]/.test(path) || path.startsWith('/') || path.split('/').some(part => !part || part === '.' || part === '..' || /[. ]$/.test(part) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) throw new Error('Unsafe skill path / 技能路径不安全')
  return path
}
export function collectSkillPackages(input: Map<string, Buffer>, source: string): SkillPackage[] {
  if (input.size > SKILL_LIMITS.files) throw new Error('Skill file count limit / 技能文件过多')
  const folded = new Set<string>(); let bytes = 0
  for (const [path, data] of input) {
    safeSkillPath(path); const key = path.toLowerCase()
    if (folded.has(key)) throw new Error('Duplicate skill path / 技能路径重复')
    folded.add(key); bytes += data.length
  }
  if (bytes > SKILL_LIMITS.expanded) throw new Error('Skill size limit / 技能体积过大')
  const roots = [...input.keys()].filter(path => posix.basename(path) === 'SKILL.md').sort()
  if (!roots.length || roots.length > SKILL_LIMITS.packages) throw new Error('Choose a folder containing 1–200 SKILL.md files / 请选择包含 1–200 个技能的目录')
  const names = new Set<string>(); let retained = 0
  return roots.map(path => {
    const content = input.get(path)!
    if (content.length > SKILL_LIMITS.text) throw new Error('SKILL.md size limit / 技能正文过长')
    const raw = new TextDecoder('utf-8', { fatal: true }).decode(content).replace(/^\uFEFF/, '')
    const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)([\s\S]*)$/.exec(raw)
    if (!match || match[1].length > 16384) throw new Error(`Invalid SKILL.md frontmatter: ${path}`)
    const document = parseDocument(match[1], { uniqueKeys: true, schema: 'core' })
    if (document.errors.length) throw new Error(`Invalid skill YAML: ${path}`)
    const metadata = document.toJS({ maxAliasCount: 0 }) as Record<string, unknown>
    if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) throw new Error('Invalid skill metadata')
    const name = metadata.name
    if (typeof name !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || name.length > 64) throw new Error('Skill name must use lowercase letters, numbers and hyphens')
    if (names.has(name)) throw new Error(`Duplicate skill name: ${name}`)
    names.add(name)
    if (typeof metadata.description !== 'string' || !metadata.description.trim() || metadata.description.length > 2048) throw new Error(`Invalid skill description: ${name}`)
    const body = match[2].trim(); if (!body) throw new Error(`Empty skill: ${name}`)
    const directory = posix.dirname(path); const prefix = directory === '.' ? '' : directory + '/'
    const files: Record<string, string> = Object.create(null); const limitations: string[] = []
    const tools = metadata['allowed-tools']
    if (tools && String(tools).split(/[ ,]+/).some(value => !['', 'Read'].includes(value))) limitations.push(`需要 Knowex 未提供的工具 / Unsupported tools: ${String(tools).slice(0, 300)}`)
    if (metadata.compatibility && typeof metadata.compatibility === 'string' && /requires?|需要|依赖/i.test(metadata.compatibility)) limitations.push(`兼容性要求需适配 / Requires adaptation: ${metadata.compatibility.slice(0, 400)}`)
    for (const [file, buffer] of input) {
      if (!file.startsWith(prefix) || roots.some(other => other !== path && file.startsWith(posix.dirname(other) + '/'))) continue
      const relative = file.slice(prefix.length)
      if (/\.(py|js|mjs|cjs|ts|sh|bat|cmd|ps1|exe|dll)$/i.test(relative)) { limitations.push('包含脚本，Knowex 不执行 / Package scripts cannot run'); continue }
      if (!/\.(md|txt|bib|csv)$/i.test(relative) && !/^licen[cs]e(?:\.[^/]+)?$/i.test(relative)) continue
      if (buffer.length > SKILL_LIMITS.text) throw new Error(`Skill text size limit: ${file}`)
      retained += buffer.length; if (retained > SKILL_LIMITS.retained) throw new Error('Skill retained size limit')
      files[relative] = new TextDecoder('utf-8', { fatal: true }).decode(buffer)
    }
    // Preserve the nearest inherited repository license even for a nested skill.
    let ancestor = directory; let licenseText = ''
    while (true) {
      const license = [...input.keys()].find(file => posix.dirname(file) === ancestor && /^licen[cs]e(?:\.md|\.txt)?$/i.test(posix.basename(file)))
      if (license) { if (input.get(license)!.length > SKILL_LIMITS.text) throw new Error('License size limit'); licenseText = input.get(license)!.toString('utf8'); break }
      if (ancestor === '.') break
      ancestor = posix.dirname(ancestor)
    }
    if (licenseText) files['UPSTREAM-LICENSE.txt'] = licenseText
    const license = typeof metadata.license === 'string' ? metadata.license.slice(0, 300) : licenseText.slice(0, 100).split('\n')[0] || '未声明 / Not declared'
    const digest = createHash('sha256').update(JSON.stringify(Object.entries(files).sort())).digest('hex')
    return { name, description: metadata.description, license, source, digest, body, files, runnable: !limitations.length, limitations: [...new Set(limitations)] }
  })
}
