/** Real synthetic PNG files prove that preview and cleanup honor the original
 * workspace even when another project contains the same relative filename. */
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { expect, it } from 'vitest'
import { LocalAssetStore } from './local-asset-store'
import { WorkspaceRepository } from '../storage/workspace-repository'

it('keeps preview and deletion pinned to their originating workspace', async () => {
  const root = await mkdtemp(join(tmpdir(), 'knowex-pinned-assets-'))
  const a = join(root, 'a'), b = join(root, 'b')
  let selected = a
  const repository = new WorkspaceRepository({ getWorkspacePath: async () => selected } as never)
  const store = new LocalAssetStore(repository)
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
  try {
    const saved = await store.save(png, { documentId: 'fixture', pageOrSlide: 1, zoomAtCapture: 1, rect: { x: 0, y: 0, width: 1, height: 1 } }, a)
    const original = join(a, saved.relativePath!), other = join(b, saved.relativePath!)
    await mkdir(dirname(other), { recursive: true }); await writeFile(other, 'other workspace file')
    selected = b
    expect((await store.withPreview(saved, a)).previewDataUrl).toBe(png)
    await store.delete(saved, a)
    await expect(readFile(original)).rejects.toMatchObject({ code: 'ENOENT' })
    expect(await readFile(other, 'utf8')).toBe('other workspace file')
    expect(await store.withPreview(saved, a)).toMatchObject({ previewUnavailable: true, previewDataUrl: undefined })
    await expect(store.readDataUrl(saved, a)).rejects.toThrow(/missing|缺失/)
  } finally { await rm(root, { recursive: true, force: true }) }
})
