/** Trusted Skills IPC: native pickers authorize local imports and strict schemas
 * reject renderer paths, arbitrary destinations, commands and provider secrets. */
import { dialog } from 'electron'
import { z } from 'zod'
import { IPC_CHANNELS } from '../../shared/contracts/channels'
import { skillEnabledSchema, skillIdSchema, skillImportSchema, skillInstallSchema, skillRunSchema, skillSaveSchema, skillSearchSchema } from '../../shared/contracts/schemas/skills'
import type { AppServices } from '../app-services'
import { registerTrustedHandler } from './trusted-ipc-sender'
export function registerSkillsHandlers({ skills, skillRuns, literatureSearch }: AppServices): void {
  registerTrustedHandler(IPC_CHANNELS.skillsList, () => skills.list())
  registerTrustedHandler(IPC_CHANNELS.skillsDetail, (_, id: unknown) => skills.detail(skillIdSchema.parse(id)))
  registerTrustedHandler(IPC_CHANNELS.skillsPreview, async (_, input: unknown) => {
    const parsed = skillImportSchema.parse(input)
    if (parsed.kind === 'github') return skills.previewGitHub(parsed.url)
    const selection = await dialog.showOpenDialog({ properties: [parsed.kind === 'folder' ? 'openDirectory' : 'openFile'], filters: parsed.kind === 'zip' ? [{ name: 'Skill ZIP', extensions: ['zip'] }] : undefined })
    if (selection.canceled || !selection.filePaths[0]) return null
    return parsed.kind === 'folder' ? skills.previewFolder(selection.filePaths[0]) : skills.previewZip(selection.filePaths[0])
  })
  registerTrustedHandler(IPC_CHANNELS.skillsInstall, (_, input: unknown) => { const value = skillInstallSchema.parse(input); return skills.install(value.token, value.names) })
  registerTrustedHandler(IPC_CHANNELS.skillsSetEnabled, (_, input: unknown) => { const value = skillEnabledSchema.parse(input); return skills.setEnabled(value.id, value.enabled) })
  registerTrustedHandler(IPC_CHANNELS.skillsRemove, (_, id: unknown) => skills.remove(skillIdSchema.parse(id)))
  registerTrustedHandler(IPC_CHANNELS.skillsRun, (_, input: unknown) => skillRuns.run(skillRunSchema.parse(input)))
  registerTrustedHandler(IPC_CHANNELS.skillsCancel, (_, id: unknown) => skillRuns.cancel(z.string().uuid().parse(id)))
  registerTrustedHandler(IPC_CHANNELS.skillsSearch, (_, input: unknown) => literatureSearch.search(skillSearchSchema.parse(input).query))
  registerTrustedHandler(IPC_CHANNELS.skillsSave, (_, input: unknown) => { const value = skillSaveSchema.parse(input); return skillRuns.save(value.runId, value.content) })
  registerTrustedHandler(IPC_CHANNELS.skillsHistory, () => skillRuns.history())
  registerTrustedHandler(IPC_CHANNELS.skillsReadSaved, (_, id: unknown) => skillRuns.readSaved(z.string().uuid().parse(id)))
}
