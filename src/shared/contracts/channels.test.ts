/** IPC exposure regressions: new video actions use registered ids or native pickers, never raw paths. */
import { describe, expect, it } from 'vitest'
import { IPC_CHANNELS } from './channels'

describe('IPC channel registry', () => {
  it('does not contain duplicate channel strings', () => {
    const channels = Object.values(IPC_CHANNELS)

    expect(new Set(channels).size).toBe(channels.length)
  })
})

describe('AI IPC channels', () => {
  it('does not expose a renderer channel for reading keys, secrets, or raw config', () => {
    const aiChannels = Object.values(IPC_CHANNELS).filter((channel) => channel.startsWith('ai:'))

    expect(aiChannels).toContain('ai:get-settings')
    expect(aiChannels).toEqual(expect.arrayContaining(['ai:agent-start', 'ai:agent-cancel', 'ai:agent-event']))
    expect(aiChannels).not.toContain('agent:raw-message')
    expect(aiChannels).not.toContain('process:event')
    expect(aiChannels.join(' ')).not.toMatch(/key|secret|credential|config/i)
  })
})

describe('Video IPC channels', () => {
  it('exposes only use-case channels without raw config or credential access', () => {
    const videoChannels = Object.values(IPC_CHANNELS).filter((channel) => channel.startsWith('video:'))

    expect(videoChannels).toEqual([
      'video:open',
      'video:open-local',
      'video:open-recent',
      'video:list',
      'video:update-position',
      'video:capture-frame',
      'video:ask',
      'video:agent-ask-start',
      'video:agent-ask-complete',
      'video:cancel-ask',
      'video:knowledge-list',
      'video:conversation-save',
      'video:knowledge-update',
      'video:transcript-import',
      'video:transcript-window'
    ])
    expect(videoChannels.join(' ')).not.toMatch(/key|secret|credential|config/i)
  })
})

describe('Memory IPC channels', () => {
  it('does not expose raw config, credentials, DB, or filesystem channels', () => {
    const memoryChannels = Object.values(IPC_CHANNELS).filter((channel) => channel.startsWith('memory:'))

    expect(memoryChannels).toContain('memory:get-settings')
    expect(memoryChannels).toContain('memory:remember')
    expect(memoryChannels).toContain('memory:diagnostics')
    expect(memoryChannels.join(' ')).not.toMatch(/key|secret|credential|raw-config|db-query|file-read|file-write|absolute-path/i)
  })
})

describe('Help IPC channels', () => {
  it('exposes bundled help actions without filesystem path channels', () => {
    const helpChannels = Object.values(IPC_CHANNELS).filter((channel) => channel.startsWith('help:'))

    expect(helpChannels).toEqual(['help:get-user-guide', 'help:show-about'])
    expect(helpChannels.join(' ')).not.toMatch(/path|file|read|write|workspace/i)
  })
})
