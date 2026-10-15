/** Verifies that Exa save/test receipts persist while plaintext credentials never enter public DTOs. */
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const electronMock = vi.hoisted(() => ({
  userData: '',
  safeStorage: {
    isEncryptionAvailable: vi.fn(() => true),
    encryptString: vi.fn((value: string) => Buffer.from(`encrypted:${value}`)),
    decryptString: vi.fn((value: Buffer) => value.toString('utf8').replace(/^encrypted:/, '')),
    getSelectedStorageBackend: vi.fn(() => 'dpapi')
  }
}))

vi.mock('electron', () => ({
  app: { getPath: () => electronMock.userData },
  safeStorage: electronMock.safeStorage
}))

const { ExaSettingsStore } = await import('./exa-settings-store')
const { ExaService } = await import('./exa-service')
const tempDirs: string[] = []

async function makeStore(): Promise<{ store: InstanceType<typeof ExaSettingsStore>; settingsPath: string }> {
  const dir = await mkdtemp(join(tmpdir(), 'knowex-exa-settings-'))
  tempDirs.push(dir)
  electronMock.userData = dir
  return { store: new ExaSettingsStore(), settingsPath: join(dir, 'exa.json') }
}

beforeEach(() => {
  electronMock.safeStorage.encryptString.mockClear()
  electronMock.safeStorage.decryptString.mockClear()
})

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('ExaSettingsStore audit metadata', () => {
  it.each([{ apiKey: 'replacement-fixture-key' }, { clearApiKey: true }, { apiKey: 'original-fixture-key' }])('rejects a late connection receipt after credentials change: %j', async change => {
    const { store } = await makeStore()
    await store.save({ apiKey: 'original-fixture-key' })
    let release!: () => void, enter!: () => void
    const waiting = new Promise<void>(resolve => { release = resolve }), entered = new Promise<void>(resolve => { enter = resolve })
    const search = vi.fn(async () => { enter(); await waiting; return { results: [] } })
    const service = new ExaService(store, { search } as never)
    const testing = service.testConnection()
    await entered
    await store.save(change)
    release()
    await expect(testing).rejects.toThrow(/settings changed/i)
    const settings = await store.getPublicSettings()
    expect(settings.lastTest).toBeUndefined()
    expect(settings.configured).toBe(!change.clearApiKey)
    if (!change.clearApiKey) expect(await store.getApiKey()).toBe(change.apiKey)
  })

  it('serializes key replacement and removal across store instances without sharing a temporary write', async () => {
    const { store } = await makeStore()
    await store.save({ apiKey: 'original-fixture-key' })
    const outcomes = await Promise.allSettled([store.save({ apiKey: 'replacement-fixture-key' }), new ExaSettingsStore().save({ clearApiKey: true })])
    expect(outcomes.map(result => result.status)).toEqual(['fulfilled', 'fulfilled'])
    expect((await store.getPublicSettings()).configured).toBe(false)
    await expect(store.getApiKey()).rejects.toThrow('Configure an Exa API key')
  })

  it('preserves an unsupported settings file instead of replacing it with empty defaults', async () => {
    const { store, settingsPath } = await makeStore()
    const original = JSON.stringify({ version: 99, encryptedApiKey: 'opaque-future-format', futureField: { preserve: true } })
    await writeFile(settingsPath, original)
    await expect(store.getPublicSettings()).rejects.toThrow(/unsupported/i)
    await expect(store.save({ apiKey: 'replacement-fixture-key' })).rejects.toThrow(/unsupported/i)
    expect(await readFile(settingsPath, 'utf8')).toBe(original)
  })

  it('reads legacy credentials and retains unrelated version-one fields when saving test metadata', async () => {
    const { store, settingsPath } = await makeStore()
    await store.save({ apiKey: 'legacy-fixture-key' })
    const stored = JSON.parse(await readFile(settingsPath, 'utf8'))
    delete stored.credentialRevision
    stored.additiveMetadata = { preserve: true }
    await writeFile(settingsPath, JSON.stringify(stored))
    const credential = await new ExaSettingsStore().getCredential()
    expect(credential.apiKey).toBe('legacy-fixture-key')
    await store.saveTestResult({ success: true, message: 'Synthetic success', checkedAt: new Date().toISOString() }, credential.revision)
    expect((await new ExaSettingsStore().getPublicSettings()).lastTest?.success).toBe(true)
    expect(JSON.parse(await readFile(settingsPath, 'utf8')).additiveMetadata).toEqual({ preserve: true })
    expect(JSON.stringify(await store.getPublicSettings())).not.toContain(credential.revision)
  })

  it('retains the newer connection result when tests finish in reverse order', async () => {
    const { store } = await makeStore()
    await store.save({ apiKey: 'synthetic-fixture-key' })
    let release!: () => void, enter!: () => void
    const entered = new Promise<void>(resolve => { enter = resolve }), waiting = new Promise<void>(resolve => { release = resolve })
    const search = vi.fn().mockImplementationOnce(async () => { enter(); await waiting; return { results: [{}] } }).mockResolvedValue({ results: [] })
    const service = new ExaService(store, { search } as never)
    const older = service.testConnection()
    await entered
    const newer = await service.testConnection()
    release()
    await expect(older).rejects.toThrow(/newer connection test/i)
    expect((await store.getPublicSettings()).lastTest).toEqual(newer)
  })

  it('returns a durable save timestamp without exposing the plaintext key', async () => {
    const { store, settingsPath } = await makeStore()

    const settings = await store.save({ apiKey: 'test-key-not-real' })

    expect(settings).toMatchObject({ configured: true })
    expect(settings.updatedAt).toBeTruthy()
    expect(JSON.stringify(settings)).not.toContain('test-key-not-real')
    expect(await readFile(settingsPath, 'utf8')).not.toContain('test-key-not-real')
  })

  it('persists the latest sanitized test result and clears it after key replacement', async () => {
    const { store } = await makeStore()
    await store.save({ apiKey: 'first-test-key' })
    await store.saveTestResult({ success: true, message: 'Exa is ready.', latencyMs: 42, checkedAt: '2026-08-18T09:00:00.000Z' }, (await store.getCredential()).revision)

    expect((await store.getPublicSettings()).lastTest).toMatchObject({ success: true, latencyMs: 42 })

    const replaced = await store.save({ apiKey: 'second-test-key' })
    expect(replaced.lastTest).toBeUndefined()
  })
})
