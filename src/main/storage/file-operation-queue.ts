/** Process-wide ownership for read/modify/write sequences on a file or workspace
 * root. Config, Exa and index stores share normalization and failure recovery;
 * callers must not recursively acquire the same key while holding it. */
import { resolve } from 'node:path'

const pending = new Map<string, Promise<unknown>>()

export function serializeFileOperation<T>(path: string, operation: () => Promise<T>): Promise<T> {
  const absolute = resolve(path)
  const key = process.platform === 'win32' ? absolute.toLowerCase() : absolute
  const next = (pending.get(key) ?? Promise.resolve()).catch(() => undefined).then(operation)
  pending.set(key, next)
  const release = (): void => { if (pending.get(key) === next) pending.delete(key) }
  void next.then(release, release)
  return next
}
