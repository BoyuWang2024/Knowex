/** Registers one trusted handler group per domain against the long-lived app services. */
import type { AppLanguage, AppSettingsPublic } from '../../shared/domain/models'
import { createAppServices } from '../app-services'
import type { ConfigStore } from '../storage/config-store'
import { registerAgentHandlers } from './register-agent-handlers'
import { registerDocumentHandlers } from './register-document-handlers'
import { registerExaHandlers } from './register-exa-handlers'
import { registerHelpHandlers } from './register-help-handlers'
import { registerMemoryHandlers } from './register-memory-handlers'
import { registerMenuHandlers } from './register-menu-handlers'
import { registerRegionHandlers } from './register-region-handlers'
import { registerSettingsHandlers } from './register-settings-handlers'
import { registerVideoHandlers } from './register-video-handlers'
import { registerWorkspaceHandlers } from './register-workspace-handlers'
import { registerZoteroHandlers } from './register-zotero-handlers'
import { registerSkillsHandlers } from './register-skills-handlers'
import { registerResearchHandlers } from './register-research-handlers'

interface HandlerOptions {
  config: ConfigStore
  onLanguageChanged(language: AppLanguage): Promise<void>
  onAppSettingsChanged(settings: AppSettingsPublic): Promise<void>
}

export function registerIpcHandlers({ config, onLanguageChanged, onAppSettingsChanged }: HandlerOptions): ReturnType<typeof createAppServices> {
  const services = createAppServices(config)
  registerWorkspaceHandlers(services)
  registerDocumentHandlers(services)
  registerExaHandlers(services)
  registerResearchHandlers(services)
  registerHelpHandlers()
  registerMemoryHandlers(services)
  registerMenuHandlers()
  registerRegionHandlers(services)
  registerVideoHandlers(services)
  registerAgentHandlers(services)
  registerSettingsHandlers(services, onLanguageChanged, onAppSettingsChanged)
  registerZoteroHandlers(services)
  registerSkillsHandlers(services)
  return services
}
