/** Covers backend Memory settings validation without adding renderer or IPC privileges. */
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_MEMORY_SETTINGS, type MemorySettings } from '../../shared/domain/memory'
import { MemorySettingsService } from './memory-settings-service'

describe('MemorySettingsService', () => {
  it.each(['disabled', 'extraction-off', 'paused'] as const)('allows %s settings to be saved after the extraction connection disappeared', async mode => {
    const config = makeConfig({ connections: [] })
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

  it('rejects automatic extraction sources without a configured extraction connection', async () => {
    const config = makeConfig({ connections: [{ id: 'conn-1', configured: false }] })
    const service = new MemorySettingsService(config as never)

    await expect(service.saveSettings(extractionSettings('conn-1'))).rejects.toThrow('configured extraction connection')
    expect(config.saveMemorySettings).not.toHaveBeenCalled()
  })

  it('accepts opt-in extraction only for an existing configured connection id', async () => {
    const config = makeConfig({ connections: [{ id: 'conn-1', configured: true }] })
    const service = new MemorySettingsService(config as never)

    await expect(service.saveSettings(extractionSettings('conn-1'))).resolves.toMatchObject({
      extractionConnectionId: 'conn-1',
      backgroundExtraction: { enabled: true, paused: false, annotations: true }
    })
  })

  it('pauses extraction when the selected connection is deleted', async () => {
    const current = extractionSettings('conn-1')
    const config = {
      getMemorySettings: vi.fn(async () => current),
      saveMemorySettings: vi.fn(async (settings: MemorySettings) => settings)
    }
    const service = new MemorySettingsService(config as never)

    const next = await service.onConnectionDeleted('conn-1')

    expect(next).toMatchObject({
      extractionConnectionId: undefined,
      backgroundExtraction: { enabled: true, paused: true, annotations: true }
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

function makeConfig(options: { connections: Array<{ id: string; configured: boolean }> }) {
  return {
    getMemorySettings: vi.fn(async () => DEFAULT_MEMORY_SETTINGS),
    getAISettings: vi.fn(async () => ({
      connections: options.connections,
      activeConnectionId: options.connections[0]?.id
    })),
    saveMemorySettings: vi.fn(async (settings: MemorySettings) => settings)
  }
}
