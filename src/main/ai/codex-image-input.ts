/** Materializes bounded PNG attachments only inside a request-owned directory.
 * Callers retain that directory until process exit and remove it in finally. */
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { AIImageInput } from './ai-types'
import { AIError } from './ai-errors'
import { assertAIRequestBudget } from './request-budget'

export async function codexImageArgs(help: string, images: readonly AIImageInput[], workdir: string, signal?: AbortSignal): Promise<string[]> {
  if (!images.length) return []
  if (!/--image\b/.test(help)) throw new AIError('LOCAL_TOOL_VERSION_UNSUPPORTED', '此 Codex CLI 不支持图片输入，请更新 CLI。 / This Codex CLI does not support image input; update it.')
  assertAIRequestBudget({ systemPrompt: '', evidenceText: '', messages: [], images: [...images] })
  signal?.throwIfAborted()
  await mkdir(workdir, { recursive: true })
  const args: string[] = []
  for (const [index, image] of images.entries()) {
    signal?.throwIfAborted()
    const path = join(workdir, `attachment-${index + 1}.png`)
    await writeFile(path, Buffer.from(image.dataUrl.slice(image.dataUrl.indexOf(',') + 1), 'base64'), { flag: 'wx', mode: 0o600 })
    args.push('--image', path)
  }
  // --image is variadic in some CLI versions. End option parsing explicitly
  // so the stdin prompt marker can never become another image filename.
  return [...args, '--', '-']
}
