import { access } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: {
    getVersion: () => '0.7.0',
    isPackaged: false
  },
  BrowserWindow: {
    fromWebContents: vi.fn()
  },
  dialog: {
    showMessageBox: vi.fn()
  }
}))

const { UserGuideService, userGuideResourceCandidates } = await import('./user-guide-service')

describe('UserGuideService', () => {
  it('loads bundled guides for supported languages without a workspace', async () => {
    const service = new UserGuideService()

    await expect(service.getUserGuide('zh-CN')).resolves.toContain('# Knowex 用户指南')
    await expect(service.getUserGuide('en-US')).resolves.toContain('# Knowex User Guide')
  })

  it('ships both language resources in the repository resources directory', async () => {
    await expect(access(join(process.cwd(), 'resources', 'user-guide', 'zh-CN.md'))).resolves.toBeUndefined()
    await expect(access(join(process.cwd(), 'resources', 'user-guide', 'en-US.md'))).resolves.toBeUndefined()
  })

  it('resolves dev and packaged resource candidates without renderer-controlled paths', () => {
    expect(userGuideResourceCandidates('zh-CN', {
      cwd: 'D:\\Knowex',
      moduleDir: 'D:\\Knowex\\out\\main\\help',
      resourcesPath: 'C:\\Program Files\\Knowex\\resources',
      isPackaged: false
    })).toEqual([
      'D:\\Knowex\\resources\\user-guide\\zh-CN.md',
      'D:\\Knowex\\out\\resources\\user-guide\\zh-CN.md',
      'D:\\Knowex\\resources\\user-guide\\zh-CN.md'
    ])

    expect(userGuideResourceCandidates('en-US', {
      cwd: 'D:\\Knowex',
      moduleDir: 'C:\\Program Files\\Knowex\\resources\\app.asar\\out\\main\\help',
      resourcesPath: 'C:\\Program Files\\Knowex\\resources',
      isPackaged: true
    })).toEqual([
      'C:\\Program Files\\Knowex\\resources\\resources\\user-guide\\en-US.md',
      'C:\\Program Files\\Knowex\\resources\\app.asar\\resources\\user-guide\\en-US.md'
    ])
  })
})
