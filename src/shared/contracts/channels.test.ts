import { describe, expect, it } from 'vitest'
import { IPC_CHANNELS } from './channels'

describe('AI IPC channels', () => {
  it('does not expose a renderer channel for reading keys, secrets, or raw config', () => {
    const aiChannels = Object.values(IPC_CHANNELS).filter((channel) => channel.startsWith('ai:'))

    expect(aiChannels).toContain('ai:get-settings')
    expect(aiChannels.join(' ')).not.toMatch(/key|secret|credential|config/i)
  })
})

describe('Video IPC channels', () => {
  it('exposes only use-case channels without raw config or credential access', () => {
    const videoChannels = Object.values(IPC_CHANNELS).filter((channel) => channel.startsWith('video:'))

    expect(videoChannels).toEqual([
      'video:open',
      'video:list',
      'video:update-position',
      'video:capture-frame',
      'video:ask',
      'video:cancel-ask',
      'video:knowledge-list',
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
