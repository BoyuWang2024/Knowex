/** Image boundary tests use tiny synthetic PNGs, never user evidence. */
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { codexImageArgs } from './codex-image-input'

const png = { mimeType: 'image/png' as const, dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=' }

it('keeps multiple PNGs separate and rejects malformed, oversized-count and pre-cancelled input before writing', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'knowex-image-test-'))
  try {
    await expect(codexImageArgs('--image', [{ ...png, dataUrl: 'data:image/png;base64,AAAA' }], dir)).rejects.toMatchObject({ code: 'REQUEST_BUDGET_EXCEEDED' })
    await expect(codexImageArgs('--image', Array(4).fill(png), dir)).rejects.toMatchObject({ code: 'REQUEST_BUDGET_EXCEEDED' })
    await expect(codexImageArgs('--image', [png], dir, AbortSignal.abort())).rejects.toThrow()
    expect(await readdir(dir)).toEqual([])
    const args = await codexImageArgs('--image', [png, png], dir)
    expect(args).toEqual(['--image', join(dir, 'attachment-1.png'), '--image', join(dir, 'attachment-2.png'), '--', '-'])
    expect(await readFile(args[1])).toEqual(await readFile(args[3]))
  } finally { await rm(dir, { recursive: true, force: true }) }
})
