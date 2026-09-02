/** Memory Foundation module ported from the donor line; keep it independent from renderer, IPC, and AI wiring while Markdown remains canonical and PGLite remains derived. */
import { access, realpath } from 'node:fs/promises'
import { dirname, relative, resolve, sep } from 'node:path'

export interface ResolvePathInsideRootInput {
  root: string
  targetPath: string
}

export interface ResolvedMemoryPath {
  rootRealPath: string
  targetPath: string
  targetRealPath: string
  relativePath: string
}

export async function resolvePathInsideRoot(input: ResolvePathInsideRootInput): Promise<ResolvedMemoryPath> {
  const rootRealPath = await realpath(input.root)
  const targetPath = resolve(input.targetPath)
  const lexicalRelative = relative(rootRealPath, targetPath)
  if (isOutsideRelativePath(lexicalRelative)) {
    throw new Error('Memory path is outside the allowed workspace root.')
  }
  const targetRealPath = await resolveRealOrProspectivePath(targetPath)
  assertPathInsideRoot({ rootRealPath, targetRealPath })
  return {
    rootRealPath,
    targetPath,
    targetRealPath,
    relativePath: relative(rootRealPath, targetRealPath).split(sep).join('/')
  }
}

export function assertPathInsideRoot(input: { rootRealPath: string; targetRealPath: string }): void {
  const relativePath = relative(resolve(input.rootRealPath), resolve(input.targetRealPath))
  if (relativePath === '' || !isOutsideRelativePath(relativePath)) return
  throw new Error('Memory path is outside the allowed workspace root.')
}

async function resolveRealOrProspectivePath(targetPath: string): Promise<string> {
  try {
    await access(targetPath)
    return await realpath(targetPath)
  } catch {
    const parentRealPath = await resolveExistingParent(dirname(targetPath))
    return resolve(parentRealPath, targetPath.split(/[\\/]/).at(-1) ?? '')
  }
}

async function resolveExistingParent(path: string): Promise<string> {
  try {
    await access(path)
    return await realpath(path)
  } catch {
    const parent = dirname(path)
    if (parent === path) throw new Error('No existing parent directory for Memory path.')
    const parentRealPath = await resolveExistingParent(parent)
    return resolve(parentRealPath, path.split(/[\\/]/).at(-1) ?? '')
  }
}

function isOutsideRelativePath(relativePath: string): boolean {
  return relativePath === '..' || relativePath.startsWith(`..${sep}`) || relativePath.startsWith('../') || resolve(relativePath) === relativePath
}
