/** Settings composition guardrails: new categories must preserve existing
 * configuration panes and keep credentials out of Memory's public inputs. */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const settingsSource = readFileSync(resolve('src/renderer/src/features/settings/SettingsDialog.tsx'), 'utf8')

describe('SettingsDialog Memory integration', () => {
  it('adds Memory without removing AI, Exa, or Zotero panes', () => {
    const categories = settingsSource.match(/export type SettingsSection = (.*)/)?.[1].match(/'([^']+)'/g)?.map(value => value.slice(1, -1))
    expect(categories).toEqual(expect.arrayContaining(['general', 'appearance', 'ai', 'exa', 'memory', 'skills', 'zotero', 'help']))
    expect(settingsSource).toContain('AIConnectionsPanel')
    expect(settingsSource).toContain('ExaSettingsPanel')
    expect(settingsSource).toContain('MemorySettingsPanel')
    expect(settingsSource).toContain('ConnectionReceipt')
    expect(settingsSource).toContain('MarkdownPreview')
    expect(settingsSource).toContain('onShowGettingStarted')
  })

  it('passes configured AI connections to Memory extraction settings without exposing credentials', () => {
    const memoryPanelCall = settingsSource.match(/<MemorySettingsPanel[^>]+>/)?.[0] ?? ''
    expect(memoryPanelCall).toContain('connections={settings.connections}')
    expect(memoryPanelCall).not.toContain('apiKey')
    expect(memoryPanelCall).not.toContain('secret')
  })
})
