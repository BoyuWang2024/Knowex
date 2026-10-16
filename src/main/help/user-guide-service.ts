/** Bundled guides and the shared localized About dialog used by both Help entry points. */
import { app, BrowserWindow, dialog, type WebContents } from 'electron'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { AppLanguage } from '../../shared/domain/models'
import { ConfigStore } from '../storage/config-store'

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

export async function showAboutDialog(sender: WebContents, language?: AppLanguage): Promise<void> {
  const window = BrowserWindow.fromWebContents(sender)
  if (!window) return
  const locale = language ?? await new ConfigStore().getLanguage()
  await dialog.showMessageBox(window, {
    type: 'info',
    title: locale === 'en-US' ? 'About Knowex' : '关于 Knowex',
    message: `Knowex ${app.getVersion()}`,
    detail: locale === 'en-US'
      ? 'A local research workspace for documents, video evidence and notes.\n\nOpen multiple document tabs and source folders; save text, captures and questions as notes. AI APIs or an existing Codex CLI can support optional questions and Memory extraction. OCR supports image-capable APIs and Codex models. Literature search can use Exa or AI-assisted Crossref retrieval. Video supports Bilibili, YouTube and local files.\n\nLocal reading does not require an AI account. Configured online services and enabled background extraction send selected content to their providers.\n\nUse Help → User Guide or Getting Started for setup and data backup instructions.'
      : '用于文献阅读、视频取证和笔记整理的本地研究工作区。\n\n支持多文献标签与资料文件夹，将文字、截图和问答保存为笔记。可选 AI API 或已有 Codex CLI 用于问答与记忆提取；OCR 可使用支持图片的 API 或 Codex 模型；文献检索可选择 Exa 或 AI 辅助 Crossref 检索。视频支持 Bilibili、YouTube 和本地文件。\n\n本地阅读不需要 AI 账号。已配置的在线服务和已启用的后台提取会将选定内容发送给对应服务。\n\n通过“帮助 → 用户指南”或“新手使用指南”了解配置和数据备份。'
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
