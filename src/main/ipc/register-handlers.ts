import type { AppLanguage } from '../../shared/domain/models'
import { createAppServices } from '../app-services'
import type { ConfigStore } from '../storage/config-store'
import { registerDocumentHandlers } from './register-document-handlers'
import { registerRegionHandlers } from './register-region-handlers'
import { registerSettingsHandlers } from './register-settings-handlers'
import { registerWorkspaceHandlers } from './register-workspace-handlers'
import { registerZoteroHandlers } from './register-zotero-handlers'

interface HandlerOptions {
  config: ConfigStore
  onLanguageChanged(language: AppLanguage): Promise<void>
}

export function registerIpcHandlers({ config, onLanguageChanged }: HandlerOptions): void {
  const services = createAppServices(config)
  registerWorkspaceHandlers(services)
  registerDocumentHandlers(services)
  registerRegionHandlers(services)
  registerSettingsHandlers(services, onLanguageChanged)
  registerZoteroHandlers(services)
}
