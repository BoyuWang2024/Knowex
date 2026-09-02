import { app, BrowserWindow, dialog, type WebContents } from 'electron'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { AppLanguage } from '../../shared/domain/models'

const USER_GUIDE_DIR = join('resources', 'user-guide')
const FALLBACK_LANGUAGE: AppLanguage = 'en-US'

export interface UserGuideResourceEnvironment {
  cwd: string
  moduleDir: string
  resourcesPath: string
  isPackaged: boolean
}

export function userGuideResourceCandidates(language: AppLanguage, environment: UserGuideResourceEnvironment): string[] {
  const fileName = `${language}.md`
  if (environment.isPackaged) {
    return [
      join(environment.resourcesPath, USER_GUIDE_DIR, fileName),
      join(environment.resourcesPath, 'app.asar', USER_GUIDE_DIR, fileName)
    ]
  }
  return [
    join(environment.cwd, USER_GUIDE_DIR, fileName),
    join(environment.moduleDir, '..', '..', USER_GUIDE_DIR, fileName),
    join(environment.moduleDir, '..', '..', '..', USER_GUIDE_DIR, fileName)
  ]
}

export class UserGuideService {
  async getUserGuide(language: AppLanguage): Promise<string> {
    return await this.readGuide(language).catch(async (error) => {
      if (language === FALLBACK_LANGUAGE) throw error
      return await this.readGuide(FALLBACK_LANGUAGE)
    })
  }

  private async readGuide(language: AppLanguage): Promise<string> {
    const candidates = userGuideResourceCandidates(language, currentResourceEnvironment())
    const failures: string[] = []
    for (const candidate of candidates) {
      try {
        return await readFile(candidate, 'utf8')
      } catch (error) {
        failures.push(error instanceof Error ? error.message : String(error))
      }
    }
    throw new Error(`Knowex User Guide resource is missing for ${language}. ${failures.join(' | ')}`)
  }
}

export async function showAboutDialog(sender: WebContents): Promise<void> {
  const window = BrowserWindow.fromWebContents(sender)
  if (!window) return
  await dialog.showMessageBox(window, {
    type: 'info',
    title: 'About Knowex',
    message: 'Knowex',
    detail: `Local-first research document reader\nVersion ${app.getVersion()}`
  })
}

function currentResourceEnvironment(): UserGuideResourceEnvironment {
  return {
    cwd: process.cwd(),
    moduleDir: dirname(fileURLToPath(import.meta.url)),
    resourcesPath: process.resourcesPath,
    isPackaged: app.isPackaged
  }
}
