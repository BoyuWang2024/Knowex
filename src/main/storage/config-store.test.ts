/** Exercises configuration migrations, encrypted credential metadata, and renderer-safe projections. */
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const electronMock = vi.hoisted(() => ({
  userData: '',
  safeStorage: {
    isEncryptionAvailable: vi.fn(() => true),
    encryptString: vi.fn((value: string) => Buffer.from(`encrypted:${value}`)),
    decryptString: vi.fn((value: Buffer) => value.toString('utf8').replace(/^encrypted:/, ''))
  }
}))

vi.mock('electron', () => ({
  app: {
    getPath: () => electronMock.userData
  },
  safeStorage: electronMock.safeStorage
}))

const { ConfigStore } = await import('./config-store')
const { DEFAULT_APPEARANCE } = await import('../../shared/domain/appearance')
const { CredentialStore } = await import('./credential-store')
const { AIConnectionService } = await import('../ai/ai-connection-service')
const { ProviderRegistry } = await import('../ai/provider-registry')
const { MemorySettingsService } = await import('../memory/memory-settings-service')

const tempDirs: string[] = []

it('upgrades the old fixed Codex text-only flag once without replacing user settings or secrets', async () => {
  const { store, configPath } = await makeStore()
  await store.setWorkspacePath('D:\\Keep workspace')
  const raw = JSON.parse(await readFile(configPath, 'utf8'))
  const codex = { id: 'existing-codex', name: 'My CLI', provider: 'codex', transport: 'codex-cli', executablePath: 'C:\\Keep\\codex.exe', model: 'user-model', reasoningEffort: 'high', capabilities: { text: true, vision: false, streaming: false }, timeoutMs: 90000, createdAt: '2026-01-01', updatedAt: '2026-01-02' }
  raw.ai.connections.push(codex)
  raw.ai.activeConnectionId = codex.id
  raw.ai.encryptedSecrets = { 'legacy-openai': 'keep-cipher' }
  await writeFile(configPath, JSON.stringify(raw))
  const migrated = await store.getAIConfig()
  expect(migrated.connections.find(item => item.id === codex.id)).toMatchObject({ ...codex, capabilities: { ...codex.capabilities, vision: true } })
  const disk = JSON.parse(await readFile(configPath, 'utf8'))
  expect({ ...disk, ai: raw.ai }).toEqual({ ...raw, onboardingCompleted: false })
  expect(disk.ai.encryptedSecrets).toEqual(raw.ai.encryptedSecrets)
  expect(disk.ai.activeConnectionId).toBe(codex.id)
  expect(disk.ai.connections[0]).toEqual(raw.ai.connections[0])
  // A later explicit capability choice must not be reset every time the app reads settings.
  await store.updateAIConfig(ai => { ai.connections.find(item => item.id === codex.id)!.capabilities.vision = false })
  expect((await new ConfigStore().getAIConfig()).connections.find(item => item.id === codex.id)?.capabilities.vision).toBe(false)
  expect(JSON.stringify(await store.getAISettings())).not.toContain('keep-cipher')
})

describe('configuration transactions', () => {
  async function extractionFixture() {
    const { store, configPath } = await makeStore()
    const connections = new AIConnectionService(store, new CredentialStore(store))
    await connections.saveConnection({ id: 'extractor', name: 'Extraction fixture', provider: 'custom', transport: 'openai-chat-completions', baseUrl: 'https://example.com/v1', model: 'fixture', apiKey: 'synthetic-key' })
    const settings = { ...await store.getMemorySettings(), enabled: true, extractionConnectionId: 'extractor', backgroundExtraction: { enabled: true, paused: false, annotations: true, savedConversations: false, zoteroImports: true } }
    return { store, configPath, connections, settings, memory: new MemorySettingsService(store) }
  }

  it('does not let an earlier enable overwrite a later pause while connection validation is pending', async () => {
    const { store, settings, memory } = await extractionFixture()
    const paused = { ...settings, backgroundExtraction: { ...settings.backgroundExtraction, paused: true } }
    const results = await Promise.all([memory.saveSettings(settings), memory.saveSettings(paused)])
    expect(results[0]).toEqual(settings)
    expect(results[1]).toEqual(paused)
    expect(await new ConfigStore().getMemorySettings()).toEqual(paused)
    expect((await store.getAISettings()).connections.find(item => item.id === 'extractor')?.configured).toBe(true)
  })

  it('rejects extraction if its connection is deleted before the settings commit', async () => {
    const { store, connections, settings, memory, configPath } = await extractionFixture()
    const save = store.saveMemorySettings.bind(store)
    vi.spyOn(store, 'saveMemorySettings').mockImplementationOnce(async input => {
      await connections.deleteConnection('extractor')
      return save(input)
    })
    await expect(memory.saveSettings(settings)).rejects.toThrow('configured extraction connection')
    const current = await store.getMemorySettings()
    expect(current.enabled).toBe(false)
    expect(current.extractionConnectionId).toBeUndefined()
    const disk = JSON.parse(await readFile(configPath, 'utf8'))
    expect(disk.ai.connections.some((item: { id: string }) => item.id === 'extractor')).toBe(false)
    expect(disk.ai.connections.some((item: { id: string }) => item.id === 'legacy-openai')).toBe(true)
    expect(disk.ai.encryptedSecrets).toEqual({})
  })

  it.each(['missing', 'unconfigured'] as const)('validates a %s extraction connection in the store transaction', async kind => {
    const { store, settings, connections } = await extractionFixture()
    if (kind === 'missing') await connections.deleteConnection('extractor')
    else await new CredentialStore(store).deleteAIKey('extractor')
    await expect(store.saveMemorySettings(settings)).rejects.toThrow('configured extraction connection')
    expect((await store.getMemorySettings()).enabled).toBe(false)
  })

  it.each(['disabled', 'extraction-off', 'paused'] as const)('keeps %s settings and source choices when the configured provider was removed', async mode => {
    const { store, settings, connections } = await extractionFixture()
    await connections.deleteConnection('extractor')
    if (mode === 'disabled') settings.enabled = false
    if (mode === 'extraction-off') settings.backgroundExtraction.enabled = false
    if (mode === 'paused') settings.backgroundExtraction.paused = true
    await expect(store.saveMemorySettings(settings)).resolves.toEqual(settings)
    expect(await new ConfigStore().getMemorySettings()).toEqual(settings)
  })

  it('accepts a configured CLI extractor without requiring a cloud API key', async () => {
    const { store, settings, connections } = await extractionFixture()
    // Path validation only: Node is a harmless existing executable fixture;
    // this settings test does not run it or claim a live Codex connection.
    await connections.saveConnection({ id: 'local-extractor', name: 'Local fixture', provider: 'codex', transport: 'codex-cli', executablePath: process.execPath })
    const local = { ...settings, extractionConnectionId: 'local-extractor' }
    await expect(store.saveMemorySettings(local)).resolves.toEqual(local)
    expect((await store.getAISettings()).connections.find(item => item.id === 'local-extractor')).toMatchObject({ configured: true, hasSecret: false })
    expect(await new ConfigStore().getMemorySettings()).toEqual(local)
  })

  it('preserves concurrent connections and encrypted key updates', async () => {
    const { store } = await makeStore()
    const credentials = new CredentialStore(store)
    const service = new AIConnectionService(store, credentials)
    await store.getAIConfig()
    await Promise.all(['first', 'second'].map(id => service.saveConnection({ id, name: id, provider: 'custom', transport: 'openai-chat-completions', baseUrl: 'https://example.com/v1', model: 'fixture', apiKey: id + '-synthetic-key' })))
    expect((await store.getAIConfig()).connections.map(item => item.id)).toEqual(expect.arrayContaining(['first', 'second']))
    await Promise.all([credentials.saveAIKey('first', 'updated-first'), credentials.saveAIKey('second', 'updated-second')])
    expect(await credentials.getAIKey('first')).toBe('updated-first')
    expect(await credentials.getAIKey('second')).toBe('updated-second')
  })

  it('does not attach a delayed diagnostic to a changed connection', async () => {
    const { store } = await makeStore()
    let finish!: (value: { text: string }) => void
    let started!: () => void
    const ready = new Promise<void>(resolve => { started = resolve })
    const registry = new ProviderRegistry()
    registry.register({ transport: 'openai-chat-completions', ask: async () => { started(); return new Promise(resolve => { finish = resolve }) } })
    const service = new AIConnectionService(store, new CredentialStore(store), registry)
    const input = { id: 'delayed', name: 'Delayed', provider: 'custom' as const, transport: 'openai-chat-completions' as const, baseUrl: 'https://example.com/v1', model: 'before', apiKey: 'synthetic-key' }
    await service.saveConnection(input)
    const testing = service.testConnection(input)
    await ready
    await service.saveConnection({ ...input, model: 'after' })
    finish({ text: 'OK' }); await testing
    expect((await store.getAIConfig()).connections.find(item => item.id === input.id)).toMatchObject({ model: 'after', lastTest: undefined })
  })

  it('serializes first reads across store instances without changing Memory identity', async () => {
    await makeStore()
    const results = await Promise.allSettled(Array.from({ length: 12 }, () => new ConfigStore().getMemoryIdentity()))
    expect(results.every(result => result.status === 'fulfilled')).toBe(true)
    const values = results.flatMap(result => result.status === 'fulfilled' ? [result.value.brainId] : [])
    expect(new Set(values).size).toBe(1)
  })

  it('keeps all settings when independent panes save concurrently', async () => {
    const { store, configPath } = await makeStore()
    const memory = await store.getMemorySettings()
    const appSettings = await store.getAppSettings()
    const ai = await store.getAIConfig()
    ai.encryptedSecrets.fixture = 'keep-encrypted-fixture'
    const results = await Promise.allSettled([
      store.setWorkspacePath('D:\\Fixture'), new ConfigStore().setLanguage('en-US'),
      store.saveMemorySettings({ ...memory, enabled: true }), store.saveAIConfig(ai),
      store.saveAppSettings({ ...appSettings, cleanupTempOnExit: false }), store.completeOnboarding(),
      store.saveZoteroSyncPreference({ attachmentKey: 'fixture', scope: 'item', options: { importAnnotations: false, exportKnowex: false } })
    ])
    expect(results.every(result => result.status === 'fulfilled')).toBe(true)
    const saved = JSON.parse(await readFile(configPath, 'utf8'))
    expect(saved).toMatchObject({ workspacePath: 'D:\\Fixture', language: 'en-US', memory: { enabled: true }, app: { cleanupTempOnExit: false }, onboardingCompleted: true, ai: { encryptedSecrets: { fixture: 'keep-encrypted-fixture' } }, zotero: { syncItems: { fixture: { importAnnotations: false } } } })
  })

  it('persists connection deletion and pauses its Memory extraction together', async () => {
    const { store } = await makeStore()
    const service = new AIConnectionService(store, new CredentialStore(store))
    await service.saveConnection({ id: 'extractor', name: 'Extraction', provider: 'custom', transport: 'openai-chat-completions', baseUrl: 'https://example.com/v1', model: 'fixture', apiKey: 'synthetic-key' })
    await store.saveMemorySettings({ ...await store.getMemorySettings(), enabled: true, extractionConnectionId: 'extractor', backgroundExtraction: { enabled: true, paused: false, annotations: true, savedConversations: true, zoteroImports: false } })
    await service.deleteConnection('extractor')
    const memory = await new ConfigStore().getMemorySettings()
    expect(memory.extractionConnectionId).toBeUndefined()
    expect(memory.backgroundExtraction).toMatchObject({ enabled: true, paused: true, annotations: true, savedConversations: true })
    expect((await store.getAIConfig()).encryptedSecrets.extractor).toBeUndefined()
  })
})

describe('appearance preference compatibility', () => {
  it('reads old settings, reopens saved appearance, and preserves credentials and unrelated preferences', async () => {
    const { store, configPath } = await makeStore()
    const legacy = { captureShortcut: 'Alt+Shift+S', cleanupTempOnExit: false, zoteroAutoSync: false, confirmAnnotationDelete: false }
    await store.saveAppSettings(legacy)
    await store.setWorkspacePath('D:\\Research')
    await store.setLanguage('en-US')
    const raw = JSON.parse(await readFile(configPath, 'utf8'))
    raw.zotero = { userId: '123', encryptedApiKey: 'keep-cipher', updatedAt: '2026-01-01T00:00:00Z' }
    raw.ai.encryptedSecrets = { test: 'keep-ai-cipher' }
    // Reproduce a pre-appearance config, not just a fresh default object.
    raw.app = legacy
    await writeFile(configPath, JSON.stringify(raw))
    expect(await store.getAppSettings()).toMatchObject({ ...legacy, appearance: DEFAULT_APPEARANCE })
    const appearance = { ...DEFAULT_APPEARANCE, readingFont: 'noto-serif-sc' as const, accentColor: '#245c91' }
    const saved = await store.saveAppSettings({ ...legacy, appearance })
    expect(saved.appearanceUpdatedAt).toBeTruthy()
    const reopened = new ConfigStore()
    expect(await reopened.getAppSettings()).toEqual(saved)
    // A legacy caller changing behavior must not discard newer appearance fields.
    await reopened.saveAppSettings({ ...legacy, confirmAnnotationDelete: true })
    expect(await reopened.getAppSettings()).toMatchObject({ appearance, appearanceUpdatedAt: saved.appearanceUpdatedAt, confirmAnnotationDelete: true })
    const persisted = JSON.parse(await readFile(configPath, 'utf8'))
    expect(persisted.workspacePath).toBe('D:\\Research')
    expect(persisted.language).toBe('en-US')
    expect(persisted.zotero).toEqual(raw.zotero)
    expect(persisted.ai.encryptedSecrets).toEqual(raw.ai.encryptedSecrets)
    expect(persisted.memory).toEqual(raw.memory)
    expect(JSON.stringify(await reopened.getAppSettings())).not.toContain('cipher')
  })
})

async function makeStore(): Promise<{ dir: string; store: InstanceType<typeof ConfigStore>; configPath: string }> {
  const dir = await mkdtemp(join(tmpdir(), 'knowex-config-'))
  tempDirs.push(dir)
  electronMock.userData = dir
  return { dir, store: new ConfigStore(), configPath: join(dir, 'config.json') }
}

beforeEach(() => {
  electronMock.safeStorage.isEncryptionAvailable.mockReturnValue(true)
  electronMock.safeStorage.encryptString.mockClear()
  electronMock.safeStorage.decryptString.mockClear()
})

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('ConfigStore AI migration', () => {
  it('migrates legacy AI config once and moves the encrypted key without decrypting it', async () => {
    const { store, configPath } = await makeStore()
    await writeFile(configPath, JSON.stringify({
      language: 'en-US',
      ai: {
        baseUrl: 'https://api.openai.com/v1/responses/',
        model: 'gpt-test',
        encryptedApiKey: 'legacy-cipher'
      },
      zotero: { userId: '' }
    }), 'utf8')

    const migrated = await store.getAIConfig()

    expect(migrated.version).toBe(2)
    expect(migrated.activeConnectionId).toBe('legacy-openai')
    expect(migrated.connections).toHaveLength(1)
    expect(migrated.connections[0]).toMatchObject({
      id: 'legacy-openai',
      name: 'OpenAI',
      provider: 'openai',
      transport: 'openai-responses',
      baseUrl: 'https://api.openai.com/v1/responses/',
      model: 'gpt-test'
    })
    expect(migrated.encryptedSecrets).toEqual({ 'legacy-openai': 'legacy-cipher' })
    expect(electronMock.safeStorage.decryptString).not.toHaveBeenCalled()

    const persisted = JSON.parse(await readFile(configPath, 'utf8'))
    expect(persisted.ai.version).toBe(2)
    expect(persisted.ai.encryptedApiKey).toBeUndefined()
    expect(persisted.ai.encryptedSecrets).toEqual({ 'legacy-openai': 'legacy-cipher' })
  })

  it('keeps V2 config from being migrated repeatedly', async () => {
    const { store, configPath } = await makeStore()
    const v2 = {
      version: 2,
      activeConnectionId: 'conn-1',
      connections: [{
        id: 'conn-1',
        name: 'OpenAI',
        provider: 'openai',
        transport: 'openai-responses',
        baseUrl: 'https://api.openai.com/v1/responses',
        model: 'gpt-test',
        capabilities: { text: true, vision: true, streaming: false },
        timeoutMs: 90_000,
        createdAt: '2026-07-24T00:00:00.000Z',
        updatedAt: '2026-07-24T00:00:00.000Z'
      }],
      encryptedSecrets: { 'conn-1': 'cipher' }
    }
    await writeFile(configPath, JSON.stringify({ ai: v2, zotero: { userId: '' } }), 'utf8')

    expect((await store.getAIConfig()).connections).toHaveLength(1)
    expect((await store.getAIConfig()).connections).toHaveLength(1)
    const persisted = JSON.parse(await readFile(configPath, 'utf8'))
    expect(persisted.ai.connections.map((connection: { id: string }) => connection.id)).toEqual(['conn-1'])
  })

  it('migrates legacy config without an API key as an unconfigured public connection', async () => {
    const { store, configPath } = await makeStore()
    await writeFile(configPath, JSON.stringify({
      ai: {
        baseUrl: 'https://api.openai.com/v1/responses',
        model: 'gpt-no-key'
      },
      zotero: { userId: '' }
    }), 'utf8')

    const settings = await store.getAISettings()

    expect(settings.connections[0]).toMatchObject({ model: 'gpt-no-key', configured: false, active: true })
    expect(JSON.stringify(settings)).not.toContain('encrypted')
    expect(JSON.stringify(settings)).not.toContain('encryptedSecrets')
  })

  it('preserves an existing key when the compatibility save input leaves apiKey blank', async () => {
    const { store, configPath } = await makeStore()
    await writeFile(configPath, JSON.stringify({
      ai: {
        version: 2,
        activeConnectionId: 'conn-1',
        connections: [{
          id: 'conn-1',
          name: 'OpenAI',
          provider: 'openai',
          transport: 'openai-responses',
          baseUrl: 'https://api.openai.com/v1/responses',
          model: 'gpt-old',
          capabilities: { text: true, vision: true, streaming: false },
          timeoutMs: 90_000,
          createdAt: '2026-07-24T00:00:00.000Z',
          updatedAt: '2026-07-24T00:00:00.000Z'
        }],
        encryptedSecrets: { 'conn-1': 'old-cipher' }
      },
      zotero: { userId: '' }
    }), 'utf8')

    const credentials = new CredentialStore(store)
    const connections = new AIConnectionService(store, credentials)

    await connections.saveLegacyOpenAISettings({ baseUrl: 'https://api.openai.com/v1/responses', model: 'gpt-new', apiKey: '' })

    const ai = await store.getAIConfig()
    expect(ai.connections[0].model).toBe('gpt-new')
    expect(ai.encryptedSecrets).toEqual({ 'conn-1': 'old-cipher' })
  })

  it('does not overwrite damaged config data', async () => {
    const { store, configPath } = await makeStore()
    await writeFile(configPath, '{', 'utf8')

    await expect(store.getAIConfig()).rejects.toThrow('Knowex settings could not be read.')
    expect(await readFile(configPath, 'utf8')).toBe('{')
  })

  it('adds Memory defaults to existing 0.7 config without losing AI or Zotero metadata', async () => {
    const { store, configPath } = await makeStore()
    const ai = {
      version: 2,
      activeConnectionId: 'conn-1',
      connections: [{
        id: 'conn-1',
        name: 'OpenAI',
        provider: 'openai',
        transport: 'openai-responses',
        baseUrl: 'https://api.openai.com/v1/responses',
        model: 'gpt-test',
        capabilities: { text: true, vision: true, streaming: false },
        timeoutMs: 90_000,
        createdAt: '2026-07-24T00:00:00.000Z',
        updatedAt: '2026-07-24T00:00:00.000Z'
      }],
      encryptedSecrets: { 'conn-1': 'cipher' },
      credentialFingerprints: {
        'conn-1': {
          provider: 'openai',
          transport: 'openai-responses',
          authScheme: 'bearer',
          requestOrigin: 'https://api.openai.com',
          model: 'gpt-test'
        }
      }
    }
    await writeFile(configPath, JSON.stringify({
      workspacePath: 'D:\\KnowexWorkspace',
      language: 'en-US',
      app: { captureShortcut: 'CommandOrControl+Alt+K', cleanupTempOnExit: false, zoteroAutoSync: false, confirmAnnotationDelete: false },
      ai,
      zotero: {
        userId: '123456',
        encryptedApiKey: 'zotero-cipher',
        updatedAt: '2026-08-01T00:00:00.000Z',
        syncDefault: { importAnnotations: false, exportKnowex: true },
        syncItems: { A1: { importAnnotations: true, exportKnowex: false } }
      }
    }), 'utf8')

    const memory = await store.getMemorySettings()
    const identity = await store.getMemoryIdentity()
    const persisted = JSON.parse(await readFile(configPath, 'utf8'))

    expect(memory).toMatchObject({
      enabled: false,
      injectIntoAI: false,
      backgroundExtraction: { enabled: false, paused: true, annotations: false, savedConversations: false, zoteroImports: false }
    })
    expect(identity.brainId).toMatch(/^brain_[0-9a-f-]{36}$/i)
    expect(await store.getAIConfig()).toMatchObject(ai)
    expect(await store.getZoteroSettings()).toMatchObject({ configured: true, userId: '123456', updatedAt: '2026-08-01T00:00:00.000Z' })
    expect(persisted.ai.encryptedSecrets).toEqual({ 'conn-1': 'cipher' })
    expect(persisted.zotero.updatedAt).toBe('2026-08-01T00:00:00.000Z')
    expect(persisted.memoryIdentity.brainId).toBe(identity.brainId)
  })

  it('preserves donor-era Memory settings and keeps brainId stable across reads', async () => {
    const { store, configPath } = await makeStore()
    await writeFile(configPath, JSON.stringify({
      memory: {
        enabled: true,
        injectIntoAI: false,
        extractionConnectionId: 'conn-1',
        backgroundExtraction: { enabled: true, paused: true, annotations: true, savedConversations: false, zoteroImports: true },
        defaultTokenBudget: 1200,
        maxTokenBudget: 3000
      },
      memoryIdentity: { brainId: 'brain_123e4567-e89b-12d3-a456-426614174000' },
      ai: { baseUrl: 'https://api.openai.com/v1/responses', model: 'gpt-test' },
      zotero: { userId: '' }
    }), 'utf8')

    expect(await store.getMemorySettings()).toMatchObject({
      enabled: true,
      extractionConnectionId: 'conn-1',
      backgroundExtraction: { enabled: true, paused: true, annotations: true, zoteroImports: true },
      defaultTokenBudget: 1200,
      maxTokenBudget: 3000
    })
    expect((await store.getMemoryIdentity()).brainId).toBe('brain_123e4567-e89b-12d3-a456-426614174000')
    expect((await store.getMemoryIdentity()).brainId).toBe('brain_123e4567-e89b-12d3-a456-426614174000')
  })

  it('creates fresh config with a persisted stable brainId', async () => {
    const { store, configPath } = await makeStore()

    const first = await store.getMemoryIdentity()
    const second = await store.getMemoryIdentity()

    expect(first.brainId).toBe(second.brainId)
    const persisted = JSON.parse(await readFile(configPath, 'utf8'))
    expect(persisted.memoryIdentity.brainId).toBe(first.brainId)
    expect(persisted.memory.enabled).toBe(false)
  })

  it('pauses automatic extraction when its selected AI connection is deleted', async () => {
    const { store } = await makeStore()
    await new AIConnectionService(store, new CredentialStore(store)).saveConnection({ id: 'conn-1', name: 'Extraction fixture', provider: 'custom', transport: 'openai-chat-completions', baseUrl: 'https://example.com/v1', model: 'fixture', apiKey: 'synthetic-key' })
    await store.saveMemorySettings({
      enabled: true,
      injectIntoAI: false,
      extractionConnectionId: 'conn-1',
      backgroundExtraction: { enabled: true, paused: false, annotations: true, savedConversations: false, zoteroImports: false },
      defaultTokenBudget: 2000,
      maxTokenBudget: 4000
    })

    const settings = await store.onMemoryExtractionConnectionDeleted('conn-1')

    expect(settings.extractionConnectionId).toBeUndefined()
    expect(settings.backgroundExtraction).toMatchObject({ enabled: true, paused: true, annotations: true })
  })
})

describe('ConfigStore Zotero audit metadata', () => {
  it('persists an update timestamp while keeping the Web API key out of public settings', async () => {
    const { store } = await makeStore()

    const settings = await store.saveZoteroSettings({ userId: '1234567', apiKey: 'test-zotero-key-not-real' })

    expect(settings).toMatchObject({ configured: true, userId: '1234567' })
    expect(settings.updatedAt).toBeTruthy()
    expect(JSON.stringify(settings)).not.toContain('test-zotero-key-not-real')
    expect((await store.getZoteroSettings()).updatedAt).toBe(settings.updatedAt)
  })
})

describe('ConfigStore onboarding v3', () => {
  it('shows onboarding for fresh installs and old completed versions', async () => {
    const { store, configPath } = await makeStore()

    await expect(store.getOnboardingStatus()).resolves.toMatchObject({ completed: false, version: 0, isUpdate: false })

    await writeFile(configPath, JSON.stringify({
      onboardingCompleted: true,
      onboardingVersion: 2,
      ai: { baseUrl: 'https://api.openai.com/v1/responses', model: 'gpt-test' },
      zotero: { userId: '' }
    }), 'utf8')

    await expect(store.getOnboardingStatus()).resolves.toMatchObject({ completed: false, version: 2, isUpdate: true })
  })

  it('keeps v3 completed users from seeing onboarding again', async () => {
    const { store, configPath } = await makeStore()
    await writeFile(configPath, JSON.stringify({
      onboardingCompleted: true,
      onboardingVersion: 3,
      ai: { baseUrl: 'https://api.openai.com/v1/responses', model: 'gpt-test' },
      zotero: { userId: '' }
    }), 'utf8')

    await expect(store.getOnboardingStatus()).resolves.toMatchObject({ completed: true, version: 3, isUpdate: false })
  })

  it('complete stores v3 without resetting workspace or user preferences', async () => {
    const { store, configPath } = await makeStore()
    await writeFile(configPath, JSON.stringify({
      workspacePath: 'D:\\KnowexWorkspace',
      onboardingCompleted: true,
      onboardingVersion: 2,
      app: { captureShortcut: 'Alt+Shift+S', cleanupTempOnExit: false, zoteroAutoSync: false, confirmAnnotationDelete: false },
      ai: { baseUrl: 'https://api.openai.com/v1/responses', model: 'gpt-test' },
      zotero: { userId: '' }
    }), 'utf8')

    await expect(store.completeOnboarding()).resolves.toMatchObject({ completed: true, version: 3, isUpdate: false })

    const persisted = JSON.parse(await readFile(configPath, 'utf8'))
    expect(persisted.onboardingVersion).toBe(3)
    expect(persisted.workspacePath).toBe('D:\\KnowexWorkspace')
    expect(persisted.app.captureShortcut).toBe('Alt+Shift+S')
    await expect(store.getOnboardingStatus()).resolves.toMatchObject({ completed: true, version: 3 })
  })
})
