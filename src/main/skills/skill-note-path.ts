/** Skill notes use only fixed workspace subdirectories; reject junctions and
 * symlinks so an imported/local package cannot redirect writes outside them. */
import { lstat, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
export async function skillNotesDirectory(root: string, create = false): Promise<string> {
  let directory = root
  for (const part of ['notes', 'skills']) {
    directory = join(directory, part)
    if (create) await mkdir(directory).catch(error => { if (error.code !== 'EEXIST') throw error })
    const info = await lstat(directory)
    if (info.isSymbolicLink() || !info.isDirectory()) throw new Error('Skill note directory must not be a link / 技能笔记目录不能是链接')
  }
  return directory
}
