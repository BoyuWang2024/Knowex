/** Read-only media transport. Resolves registered ids through VideoService and streams
 * byte ranges without exposing an arbitrary file URL/path API to embedded pages. */
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { extname } from 'node:path'
import { Readable } from 'node:stream'

export const LOCAL_VIDEO_TYPES: Record<string, string> = { '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.ogv': 'video/ogg', '.mov': 'video/quicktime', '.mkv': 'video/x-matroska' }

export async function serveLocalVideo(request: Request & { initiatorOrigin?: string }, lookup: (id: string) => Promise<string>): Promise<Response> {
  const initiator = request.initiatorOrigin
  if (initiator && initiator !== 'null' && initiator !== 'file://' && initiator !== devOrigin()) return new Response(null, { status: 403 })
  if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405 })
  const url = new URL(request.url)
  const match = /^\/(local-[a-f0-9]{32})$/.exec(url.pathname)
  if (url.protocol !== 'knowex-media:' || url.host !== 'video' || !match || url.username || url.password || url.search) return new Response(null, { status: 400 })
  try {
    const path = await lookup(match[1])
    const mime = LOCAL_VIDEO_TYPES[extname(path).toLowerCase()]
    const info = await stat(path)
    if (!mime || !info.isFile()) return new Response(null, { status: 404 })
    const headers = new Headers({ 'Content-Type': mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
    let start = 0; let end = info.size - 1
    const range = request.headers.get('range')
    if (range) {
      const parts = /^bytes=(\d*)-(\d*)$/.exec(range)
      if (!parts || (!parts[1] && !parts[2])) return unsatisfiable(info.size)
      start = parts[1] ? Number(parts[1]) : Math.max(0, info.size - Number(parts[2]))
      end = parts[1] && parts[2] ? Math.min(Number(parts[2]), end) : end
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= info.size) return unsatisfiable(info.size)
      headers.set('Content-Range', `bytes ${start}-${end}/${info.size}`)
    }
    headers.set('Content-Length', String(Math.max(0, end - start + 1)))
    if (request.method === 'HEAD' || !info.size) return new Response(null, { status: range ? 206 : 200, headers })
    const stream = createReadStream(path, { start, end, signal: request.signal })
    return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, { status: range ? 206 : 200, headers })
  } catch { return new Response(null, { status: 404 }) }
}
function unsatisfiable(size: number): Response { return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } }) }
function devOrigin(): string | undefined {
  try { return process.env.ELECTRON_RENDERER_URL ? new URL(process.env.ELECTRON_RENDERER_URL).origin : undefined } catch { return undefined }
}
