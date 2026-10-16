/** Bounded local/ZIP readers. Files are collected in memory, never extracted;
 * links, special files, duplicate names and decompression bombs are rejected. */
import { lstat, readdir } from 'node:fs/promises'
import { readBoundedSkillFile } from './bounded-file'
import { join } from 'node:path'
import yauzl, { type Entry, type ZipFile } from 'yauzl'
import { safeSkillPath, SKILL_LIMITS } from './skill-package'
export async function readSkillFolder(root: string): Promise<Map<string, Buffer>> {
  const result = new Map<string, Buffer>(); let bytes = 0; let count = 0
  async function visit(directory: string, prefix = ''): Promise<void> {
    const info = await lstat(directory)
    if (info.isSymbolicLink() || !info.isDirectory()) throw new Error('Skill directory cannot be a link / 技能目录不能是链接')
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (['.git', 'node_modules'].includes(entry.name)) continue
      if (++count > SKILL_LIMITS.files) throw new Error('Skill file count limit')
      const path = safeSkillPath(prefix + entry.name); const full = join(directory, entry.name)
      const stat = await lstat(full)
      if (stat.isSymbolicLink()) throw new Error('Skill links are not supported / 不支持技能文件链接')
      if (stat.isDirectory()) await visit(full, path + '/')
      else if (stat.isFile()) {
        bytes += stat.size; if (bytes > SKILL_LIMITS.expanded) throw new Error('Skill size limit')
        const data = await readBoundedSkillFile(full, SKILL_LIMITS.expanded - bytes + stat.size); if (data.length !== stat.size) throw new Error('Skill changed during preview; retry')
        result.set(path, data)
      } else throw new Error('Skill special file is not supported')
    }
  }
  await visit(root); return result
}
export async function readSkillZip(buffer: Buffer): Promise<Map<string, Buffer>> {
  if (buffer.length > SKILL_LIMITS.archive) throw new Error('ZIP size limit / ZIP 超过32MB')
  const zip = await new Promise<ZipFile>((resolve, reject) => yauzl.fromBuffer(buffer, { lazyEntries: true, strictFileNames: true, validateEntrySizes: true }, (error, value) => error ? reject(error) : resolve(value!)))
  return new Promise((resolve, reject) => {
    const files = new Map<string, Buffer>(); const seen = new Set<string>(); let total = 0; let count = 0; let done = false
    const fail = (error: unknown): void => { if (done) return; done = true; zip.close(); reject(error) }
    zip.on('error', fail)
    zip.on('end', () => { if (!done) { done = true; resolve(files) } })
    zip.on('entry', (entry: Entry) => { void (async () => {
      if (++count > SKILL_LIMITS.files) throw new Error('ZIP entry count limit')
      const directory = entry.fileName.endsWith('/'); const path = safeSkillPath(directory ? entry.fileName.slice(0, -1) : entry.fileName)
      const type = (entry.externalFileAttributes >>> 16) & 0xf000
      if (type && type !== 0x8000 && type !== 0x4000) throw new Error('ZIP link or special file is forbidden')
      if (seen.has(path.toLowerCase())) throw new Error('Duplicate ZIP path'); seen.add(path.toLowerCase())
      if (directory) { zip.readEntry(); return }
      total += entry.uncompressedSize
      if (total > SKILL_LIMITS.expanded || entry.generalPurposeBitFlag & 1) throw new Error('ZIP size limit or encrypted entry')
      const stream = await new Promise<NodeJS.ReadableStream>((resolve, reject) => zip.openReadStream(entry, (error, stream) => error ? reject(error) : resolve(stream!)))
      const chunks: Buffer[] = []; let size = 0
      for await (const chunk of stream) { size += chunk.length; if (size > entry.uncompressedSize || size > SKILL_LIMITS.expanded) throw new Error('ZIP expanded size limit'); chunks.push(Buffer.from(chunk)) }
      files.set(path, Buffer.concat(chunks)); zip.readEntry()
    })().catch(fail) })
    zip.readEntry()
  })
}
