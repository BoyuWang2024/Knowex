import { ipcMain } from 'electron'
import { askAIInputSchema, languageSchema, saveAISettingsInputSchema, saveAppSettingsInputSchema } from '../../shared/contracts/ipc'
import { IPC_CHANNELS } from '../../shared/contracts/channels'
import type { AppLanguage } from '../../shared/domain/models'
import type { AppSettingsPublic } from '../../shared/domain/models'
import type { AppServices } from '../app-services'

export function registerSettingsHandlers(services: AppServices, onLanguageChanged: (language: AppLanguage) => Promise<void>, onAppSettingsChanged: (settings: AppSettingsPublic) => Promise<void>): void {
  const { ai, config } = services
  ipcMain.handle(IPC_CHANNELS.aiGetSettings, () => config.getAISettings())
  ipcMain.handle(IPC_CHANNELS.aiSaveSettings, (_, input: unknown) => config.saveAISettings(saveAISettingsInputSchema.parse(input)))
  ipcMain.handle(IPC_CHANNELS.aiAsk, (_, input: unknown) => ai.ask(askAIInputSchema.parse(input)))
  ipcMain.handle(IPC_CHANNELS.preferencesGet, () => config.getAppSettings())
  ipcMain.handle(IPC_CHANNELS.preferencesSave, async (_, input: unknown) => {
    const settings = saveAppSettingsInputSchema.parse(input)
    await onAppSettingsChanged(settings)
    return config.saveAppSettings(settings)
  })
  ipcMain.handle(IPC_CHANNELS.onboardingGet, () => config.getOnboardingStatus())
  ipcMain.handle(IPC_CHANNELS.onboardingComplete, () => config.completeOnboarding())
  ipcMain.handle(IPC_CHANNELS.languageGet, () => config.getLanguage())
  ipcMain.handle(IPC_CHANNELS.languageSet, async (_, value: unknown) => {
    const language = languageSchema.parse(value)
    await onLanguageChanged(language)
    return language
  })
}
