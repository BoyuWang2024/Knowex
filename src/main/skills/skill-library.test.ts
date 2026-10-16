/** Installation commits the reviewed snapshot, protects builtin IDs and survives restart. */
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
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

it('keeps installed content and disabled state when a new app ships its bundled library', async () => {
  const root = await mkdtemp(join(tmpdir(), 'knowex-skills-upgrade-'))
  try {
    const oldBundle = join(root, 'old-bundle'), source = join(root, 'import'), user = join(root, 'profile-skills')
    await mkdir(oldBundle); await mkdir(source)
    await writeFile(join(source, 'SKILL.md'), '---\nname: upgrade-fixture\ndescription: Keep installed research workflow\n---\nPreserve this custom instruction.')
    const oldApp = new SkillLibrary(oldBundle, user)
    const preview = await oldApp.previewFolder(source)
    await oldApp.install(preview.token, ['upgrade-fixture'])
    await oldApp.setEnabled('user:upgrade-fixture', false)
    const before = await readFile(join(user, 'library.json'))
    const updatedApp = new SkillLibrary(resolve('resources/skills'), user)
    expect((await updatedApp.list()).filter(item => item.builtin)).toHaveLength(7)
    expect(await updatedApp.detail('user:upgrade-fixture')).toMatchObject({ enabled: false, body: 'Preserve this custom instruction.' })
    expect(await readFile(join(user, 'library.json'))).toEqual(before)
  } finally { await rm(root, { recursive: true, force: true }) }
})
