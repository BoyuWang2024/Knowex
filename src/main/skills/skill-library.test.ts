/** Installation commits the reviewed snapshot, protects builtin IDs and survives restart. */
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { expect, it } from 'vitest'
import { SkillLibrary } from './skill-library'
it('previews, installs immutable content, toggles, restarts and removes only user skills', async () => {
  const root = await mkdtemp(join(tmpdir(), 'knowex-skills-'))
  try {
    const builtin = join(root, 'builtin'); const user = join(root, 'user'); const source = join(root, 'import')
    await mkdir(builtin); await mkdir(source)
    await writeFile(join(source, 'SKILL.md'), '---\nname: custom-paper\ndescription: Paper reading\n---\nOriginal reviewed text')
    const service = new SkillLibrary(builtin, user)
    const preview = await service.previewFolder(source)
    await writeFile(join(source, 'SKILL.md'), 'CHANGED AFTER PREVIEW')
    const [installed] = await service.install(preview.token, [preview.candidates[0].name])
    expect((await service.detail(installed.id)).body).toBe('Original reviewed text')
    await expect(service.install(preview.token, ['custom-paper'])).rejects.toThrow(/expired/i)
    await service.setEnabled(installed.id, false)
    const reopened = new SkillLibrary(builtin, user)
    expect((await reopened.list())[0].enabled).toBe(false)
    await writeFile(join(source, 'SKILL.md'), '---\nname: custom-paper\ndescription: Replacement\n---\nDo not overwrite the installed copy')
    const duplicate = await reopened.previewFolder(source)
    await expect(reopened.install(duplicate.token, ['custom-paper'])).rejects.toThrow(/already installed/)
    expect((await reopened.detail(installed.id)).body).toBe('Original reviewed text')
    await expect(reopened.remove('builtin:paper')).rejects.toThrow(/Bundled/)
    await reopened.remove(installed.id); expect(await reopened.list()).toEqual([])
    expect(await readFile(join(source, 'SKILL.md'), 'utf8')).toContain('Do not overwrite')
  } finally { await rm(root, { recursive: true, force: true }) }
})
