/** Real file/range tests prevent full buffering, path injection and broken seeks. */
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { serveLocalVideo } from './local-video-stream'
const roots: string[] = []
afterEach(async () => { await Promise.all(roots.splice(0).map(path => rm(path, { recursive: true, force: true }))) })
describe('local video streaming', () => {
  it('serves bounded byte ranges, suffix ranges and HEAD from the registered file only', async () => {
    const root = await mkdtemp(join(tmpdir(), 'knowex-media-')); roots.push(root)
    const path = join(root, '测试 file.webm'); await writeFile(path, '0123456789')
    const lookup = vi.fn(async () => path)
    const request = (range?: string, method = 'GET') => new Request('knowex-media://video/local-' + 'a'.repeat(32), { method, headers: range ? { range } : undefined })
    const range = await serveLocalVideo(request('bytes=2-5'), lookup)
    expect(range.status).toBe(206); expect(range.headers.get('content-range')).toBe('bytes 2-5/10'); expect(await range.text()).toBe('2345')
    expect(await (await serveLocalVideo(request('bytes=-3'), lookup)).text()).toBe('789')
    expect((await serveLocalVideo(request('bytes=20-'), lookup)).status).toBe(416)
    expect((await serveLocalVideo(request('bytes=1-2,4-5'), lookup)).status).toBe(416)
    const head = await serveLocalVideo(request(undefined, 'HEAD'), lookup)
    expect(head.headers.get('content-length')).toBe('10'); expect(await head.text()).toBe('')
    expect(await (await serveLocalVideo(request(), lookup)).text()).toBe('0123456789')
  })
  it('rejects paths, remote initiators, writes and missing registrations before file access', async () => {
    const lookup = vi.fn(async () => { throw new Error('not registered') })
    expect((await serveLocalVideo(new Request('knowex-media://video/secret/path'), lookup)).status).toBe(400)
    const request = new Request('knowex-media://video/local-' + 'a'.repeat(32))
    Object.assign(request, { initiatorOrigin: 'https://www.youtube.com' })
    expect((await serveLocalVideo(request, lookup)).status).toBe(403)
    expect((await serveLocalVideo(new Request(request.url, { method: 'POST' }), lookup)).status).toBe(405)
    expect(lookup).not.toHaveBeenCalled()
    expect((await serveLocalVideo(new Request(request.url), lookup)).status).toBe(404)
  })
})
