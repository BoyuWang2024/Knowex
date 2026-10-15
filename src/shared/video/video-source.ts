/** Shared online source identity and timestamp links; local paths never enter URL parsing. */
import type { NormalizedYouTubeUrl, VideoRecord } from '../domain/video'
import { normalizeYouTubeUrl } from './youtube-url'

export interface NormalizedVideoUrl extends Omit<NormalizedYouTubeUrl, 'platform'> {
  platform: 'youtube' | 'bilibili'
  hasStartTime: boolean
}
const BILIBILI_HOSTS = new Set(['bilibili.com', 'www.bilibili.com', 'm.bilibili.com'])

export function normalizeVideoUrl(input: string): NormalizedVideoUrl | null {
  const value = input.trim().replace(/^[<>"']+|[<>"']+$/g, '')
  let url: URL | undefined
  try { url = new URL(value) } catch { /* A bare legacy YouTube id is also valid. */ }
  if (url && (url.protocol !== 'https:' || url.username || url.password || url.port)) return null
  const youtube = normalizeYouTubeUrl(value)
  if (youtube) return { ...youtube, startTimeSeconds: Math.min(86400, youtube.startTimeSeconds), hasStartTime: Boolean(url && ['t', 'start', 'time_continue'].some(key => url.searchParams.has(key))) }
  if (!url || !BILIBILI_HOSTS.has(url.hostname)) return null
  const match = /^\/video\/(BV[0-9A-Za-z]{10}|av[1-9]\d{0,14})\/?$/.exec(url.pathname)
  if (!match) return null
  const part = url.searchParams.get('p') ?? '1'
  if (!/^[1-9]\d{0,3}$/.test(part)) return null
  const id = match[1]
  const rawTime = url.searchParams.get('t') ?? '0'
  if (!/^\d{1,5}(?:\.\d+)?$/.test(rawTime)) return null
  const startTimeSeconds = Math.min(86400, Math.floor(Number(rawTime)))
  const params = new URLSearchParams({ [id.startsWith('BV') ? 'bvid' : 'aid']: id.startsWith('BV') ? id : id.slice(2), p: part, autoplay: '0', danmaku: '0', t: String(startTimeSeconds) })
  return { platform: 'bilibili', videoId: `bili-${id}-p${part}`, originalUrl: value, canonicalUrl: `https://www.bilibili.com/video/${id}?p=${part}`, embedUrl: `https://player.bilibili.com/player.html?${params}`, startTimeSeconds, hasStartTime: url.searchParams.has('t') }
}

export function videoTimestampUrl(video: Pick<VideoRecord, 'platform' | 'canonicalUrl'>, seconds: number): string {
  const url = new URL(video.canonicalUrl)
  if (video.platform === 'local') url.hash = `t=${Math.max(0, Math.floor(seconds))}`
  else url.searchParams.set('t', String(Math.max(0, Math.floor(seconds))))
  return url.toString()
}

export function videoPlaybackUrl(video: VideoRecord): string | undefined {
  return video.platform === 'local' ? `knowex-media://video/${video.videoId}` : normalizeVideoUrl(video.canonicalUrl)?.embedUrl
}
