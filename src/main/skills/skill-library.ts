/** Read-only bundled Skills plus an atomic user library. Preview tokens bind to
 * frozen content; installs never overwrite existing IDs or execute package code. */
import { randomUUID } from 'node:crypto'
import { mkdir, rename, unlink, writeFile } from 'node:fs/promises'
import { readBoundedSkillFile } from './bounded-file'
import { basename, join } from 'node:path'
import type { SkillDetail, SkillImportPreview, SkillSummary } from '../../shared/domain/skills'
import { collectSkillPackages, type SkillPackage, SKILL_LIMITS } from './skill-package'
import { readSkillFolder, readSkillZip } from './skill-readers'
import { readGitHubSkills } from './skill-github'
interface Installed { package: SkillPackage; installedAt: string }
interface LibraryState { version: 1; installed: Installed[]; disabled: string[] }
export class SkillLibrary {
  private previews = new Map<string, { packages: SkillPackage[]; expires: number }>()
  private pending: Promise<unknown> = Promise.resolve()
  constructor(private readonly builtinRoot: string, private readonly userRoot: string) {}
  private async state(): Promise<LibraryState> {
    try {
      const data = await readBoundedSkillFile(join(this.userRoot, 'library.json'), 2 * SKILL_LIMITS.retained)
      if (data.length > 2 * SKILL_LIMITS.retained) throw new Error('Skill library exceeds size limit')
      const state = JSON.parse(data.toString('utf8')) as LibraryState
      if (state.version !== 1 || !Array.isArray(state.installed) || !Array.isArray(state.disabled)) throw new Error('Unsupported skill library format')
      return state
    } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { version: 1, installed: [], disabled: [] }; throw error }
  }
  private async builtin(): Promise<SkillPackage[]> {
    const files = await readSkillFolder(this.builtinRoot)
    return files.size ? collectSkillPackages(files, 'Knowex bundled / 内置') : []
  }
  private summary(pkg: SkillPackage, builtin: boolean, state: LibraryState, installedAt?: string): SkillSummary {
    const id = `${builtin ? 'builtin' : 'user'}:${pkg.name}`
    return { id, name: pkg.name, description: pkg.description, license: pkg.license, source: pkg.source, digest: pkg.digest, builtin, enabled: !state.disabled.includes(id), runnable: pkg.runnable, limitations: pkg.limitations, installedAt }
  }
  async list(): Promise<SkillSummary[]> {
    await this.pending
    const state = await this.state()
    return [...(await this.builtin()).map(pkg => this.summary(pkg, true, state)), ...state.installed.map(item => this.summary(item.package, false, state, item.installedAt))]
  }
  async detail(id: string): Promise<SkillDetail> {
    await this.pending
    const state = await this.state(); const builtin = id.startsWith('builtin:')
    const pkg = builtin ? (await this.builtin()).find(pkg => id === `builtin:${pkg.name}`) : state.installed.find(item => id === `user:${item.package.name}`)?.package
    if (!pkg) throw new Error('Skill not found / 找不到技能')
    const installedAt = state.installed.find(item => item.package === pkg)?.installedAt
    return { ...this.summary(pkg, builtin, state, installedAt), body: pkg.body, references: Object.fromEntries(Object.entries(pkg.files).filter(([path]) => path !== 'SKILL.md')) }
  }
  async previewFolder(path: string): Promise<SkillImportPreview> { return this.preview(await readSkillFolder(path), `Local folder / 本地目录: ${basename(path)}`) }
  async previewZip(path: string): Promise<SkillImportPreview> { return this.preview(await readSkillZip(await readBoundedSkillFile(path, SKILL_LIMITS.archive)), `ZIP: ${basename(path)}`) }
  async previewGitHub(url: string): Promise<SkillImportPreview> { const { files, source } = await readGitHubSkills(url); return this.preview(files, source) }
  private preview(files: Map<string, Buffer>, source: string): SkillImportPreview {
    const packages = collectSkillPackages(files, source); const token = randomUUID(); const expires = Date.now() + 10 * 60 * 1000
    for (const [key, value] of this.previews) if (value.expires < Date.now()) this.previews.delete(key)
    while (this.previews.size >= 3) this.previews.delete(this.previews.keys().next().value!)
    this.previews.set(token, { packages, expires })
    return { token, source, candidates: packages.map(pkg => this.summary(pkg, false, { version: 1, installed: [], disabled: [] })), expiresAt: new Date(expires).toISOString() }
  }
  async install(token: string, names: string[]): Promise<SkillSummary[]> {
    const preview = this.previews.get(token)
    if (!preview || preview.expires < Date.now()) throw new Error('Preview expired; import again / 预览已过期，请重新导入')
    if (!names.length || new Set(names).size !== names.length) throw new Error('Select distinct skills')
    const packages = names.map(name => { const pkg = preview.packages.find(pkg => pkg.name === name); if (!pkg) throw new Error('Skill was not previewed'); return pkg })
    await this.mutate(async state => {
      const existing = new Set([...(await this.builtin()).map(pkg => pkg.name), ...state.installed.map(item => item.package.name)])
      if (packages.some(pkg => existing.has(pkg.name))) throw new Error('Skill already installed; remove the user copy before replacing / 存在同名技能，请先卸载用户版本')
      state.installed.push(...packages.map(pkg => ({ package: pkg, installedAt: new Date().toISOString() })))
    })
    this.previews.delete(token); return this.list()
  }
  async setEnabled(id: string, enabled: boolean): Promise<SkillSummary[]> {
    await this.detail(id)
    await this.mutate(state => { state.disabled = state.disabled.filter(value => value !== id); if (!enabled) state.disabled.push(id) })
    return this.list()
  }
  async remove(id: string): Promise<SkillSummary[]> {
    if (!id.startsWith('user:')) throw new Error('Bundled skills cannot be removed / 内置技能可停用，不能卸载')
    await this.mutate(state => { state.installed = state.installed.filter(item => `user:${item.package.name}` !== id); state.disabled = state.disabled.filter(value => value !== id) })
    return this.list()
  }
  private async mutate(update: (state: LibraryState) => Promise<void> | void): Promise<void> {
    const operation = this.pending.then(async () => {
      const state = await this.state(); await update(state)
      const content = JSON.stringify(state, null, 2); if (Buffer.byteLength(content) > 2 * SKILL_LIMITS.retained) throw new Error('Skill library size limit')
      await mkdir(this.userRoot, { recursive: true })
      const temporary = join(this.userRoot, `library-${randomUUID()}.tmp`)
      try { await writeFile(temporary, content, { flag: 'wx' }); await rename(temporary, join(this.userRoot, 'library.json')) }
      finally { await unlink(temporary).catch(() => {}) }
    })
    this.pending = operation.catch(() => {}); return operation
  }
}
