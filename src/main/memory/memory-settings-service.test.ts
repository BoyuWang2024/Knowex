/** The Memory facade delegates atomic validation to ConfigStore, then publishes
 * successful saves. Real connection/write races live in config-store.test.ts. */
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_MEMORY_SETTINGS, type MemorySettings } from '../../shared/domain/memory'
import { MemorySettingsService } from './memory-settings-service'

describe('MemorySettingsService', () => {
  it.each(['disabled', 'extraction-off', 'paused'] as const)('passes %s settings and retained source choices to the transaction unchanged', async mode => {
    const config = makeConfig()
    const settings = extractionSettings('deleted-connection')
    if (mode === 'disabled') settings.enabled = false
    if (mode === 'extraction-off') settings.backgroundExtraction.enabled = false
    if (mode === 'paused') settings.backgroundExtraction.paused = true
    await expect(new MemorySettingsService(config as never).saveSettings(settings)).resolves.toEqual(settings)
    expect(config.saveMemorySettings).toHaveBeenCalledWith(settings)
  })

  it('loads disabled defaults and saves explicit settings', async () => {
    const config = {
      getMemorySettings: vi.fn(async () => DEFAULT_MEMORY_SETTINGS),
      saveMemorySettings: vi.fn(async (settings) => settings)
    }
    const service = new MemorySettingsService(config as never)
    await expect(service.getSettings()).resolves.toMatchObject({ enabled: false, injectIntoAI: false })
    const saved = await service.saveSettings({ ...DEFAULT_MEMORY_SETTINGS, enabled: true })
    expect(saved.enabled).toBe(true)
    expect(config.saveMemorySettings).toHaveBeenCalledOnce()
  })

  it('propagates a transactional validation failure without publishing a save', async () => {
    const config = makeConfig()
    config.saveMemorySettings.mockRejectedValueOnce(new Error('Automatic extraction requires a configured extraction connection.'))
    const changes = { publish: vi.fn() }
    const service = new MemorySettingsService(config, changes as never)

    await expect(service.saveSettings(extractionSettings('conn-1'))).rejects.toThrow('configured extraction connection')
    expect(changes.publish).not.toHaveBeenCalled()
  })

  it('returns the committed opt-in settings receipt', async () => {
    const config = makeConfig()
    const service = new MemorySettingsService(config as never)

    await expect(service.saveSettings(extractionSettings('conn-1'))).resolves.toMatchObject({
      extractionConnectionId: 'conn-1',
      backgroundExtraction: { enabled: true, paused: false, annotations: true }
    })
  })

})

function extractionSettings(connectionId: string): MemorySettings {
  return {
    ...DEFAULT_MEMORY_SETTINGS,
    enabled: true,
    extractionConnectionId: connectionId,
    backgroundExtraction: {
      enabled: true,
      paused: false,
      annotations: true,
      savedConversations: false,
      zoteroImports: false
    }
  }
}

function makeConfig() {
  return {
    getMemorySettings: vi.fn(async () => DEFAULT_MEMORY_SETTINGS),
    saveMemorySettings: vi.fn(async (settings: MemorySettings) => settings)
  }
}
