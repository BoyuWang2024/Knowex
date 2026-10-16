/** Bounded disk reads avoid allocating an entire untrusted ZIP or modified note.
 * Opening rejects final-component links; callers authorize the parent root. */
import { constants } from 'node:fs'
import { lstat, open } from 'node:fs/promises'
export async function readBoundedSkillFile(path: string, limit: number): Promise<Buffer> {
  if ((await lstat(path)).isSymbolicLink()) throw new Error('Skill file links are not supported')
  const file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
  try {
    const info = await file.stat()
    if (!info.isFile() || info.size > limit) throw new Error('Skill file size/type limit / 技能文件大小或类型不支持')
    const chunks: Buffer[] = []; let bytes = 0
    while (true) {
      const buffer = Buffer.alloc(Math.min(65536, limit + 1 - bytes)); const { bytesRead } = await file.read(buffer)
      if (!bytesRead) break
      bytes += bytesRead; if (bytes > limit) throw new Error('Skill file size limit')
      chunks.push(buffer.subarray(0, bytesRead))
    }
    return Buffer.concat(chunks)
  } finally { await file.close() }
}
