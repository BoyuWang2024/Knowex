/** YouTube URL normalization is the single allowlist boundary before Video records or embeds are created. */
import type { NormalizedYouTubeUrl } from '../domain/models'

const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/
const SUPPORTED_HOSTS = new Set(['youtu.be', 'youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com'])

export function normalizeYouTubeUrl(input: string | undefined | null): NormalizedYouTubeUrl | null {
  if (!input?.trim()) return null
  const trimmed = input.trim().replace(/^[<>"']+|[<>"']+$/g, '')
  if (VIDEO_ID_PATTERN.test(trimmed)) return build(trimmed, trimmed, undefined, undefined, 0)

  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return null
  }
  if (url.protocol !== 'https:') return null
  const host = url.hostname.toLowerCase()
  if (!SUPPORTED_HOSTS.has(host)) return null

  const videoId = host === 'youtu.be' ? url.pathname.split('/').filter(Boolean)[0] : parseYouTubePath(url)
  if (!videoId || !VIDEO_ID_PATTERN.test(videoId)) return null

  const playlistId = cleanParam(url.searchParams.get('list'))
  const playlistIndex = parsePlaylistIndex(url.searchParams.get('index'))
  const startTimeSeconds = parseStartTime(url.searchParams.get('t') ?? url.searchParams.get('start') ?? url.searchParams.get('time_continue') ?? '')
  return build(videoId, trimmed, playlistId, playlistIndex, startTimeSeconds)
}

export function extractYouTubeVideoId(input: string | undefined | null): string | null {
  return normalizeYouTubeUrl(input)?.videoId ?? null
}

function parseYouTubePath(url: URL): string | null {
  const path = url.pathname.replace(/^\/+|\/+$/g, '')
  if (path.toLowerCase() === 'watch') return url.searchParams.get('v')
  const [kind, id] = path.split('/').filter(Boolean)
  return kind === 'embed' || kind === 'shorts' || kind === 'live' ? id : null
}

function parsePlaylistIndex(value: string | null): number | undefined {
  if (!value) return undefined
  const parsed = Number.parseInt(value, 10)
  return Number.isFinite(parsed) ? Math.max(1, parsed) : undefined
}

function parseStartTime(value: string): number {
  const trimmed = value.trim()
  if (!trimmed) return 0
  if (/^\d+s?$/.test(trimmed)) return Math.max(0, Number.parseInt(trimmed, 10))
  const match = /^(?:(?<h>\d+)h)?(?:(?<m>\d+)m)?(?:(?<s>\d+)s?)?$/.exec(trimmed)
  if (!match?.groups) return 0
  const hours = Number.parseInt(match.groups.h ?? '0', 10)
  const minutes = Number.parseInt(match.groups.m ?? '0', 10)
  const seconds = Number.parseInt(match.groups.s ?? '0', 10)
  return Math.max(0, hours * 3600 + minutes * 60 + seconds)
}

function build(videoId: string, originalUrl: string, playlistId: string | undefined, playlistIndex: number | undefined, startTimeSeconds: number): NormalizedYouTubeUrl {
  const canonicalParams = new URLSearchParams({ v: videoId })
  const embedParams = new URLSearchParams({ autoplay: '0', rel: '0', modestbranding: '1', enablejsapi: '1', playsinline: '1', start: String(startTimeSeconds) })
  if (playlistId) {
    canonicalParams.set('list', playlistId)
    embedParams.set('list', playlistId)
  }
  if (playlistIndex) {
    canonicalParams.set('index', String(playlistIndex))
    embedParams.set('index', String(playlistIndex))
  }
  return {
    platform: 'youtube',
    videoId,
    originalUrl,
    canonicalUrl: `https://www.youtube.com/watch?${canonicalParams.toString()}`,
    embedUrl: `https://www.youtube.com/embed/${videoId}?${embedParams.toString()}`,
    playlistId,
    playlistIndex,
    startTimeSeconds
  }
}

function cleanParam(value: string | null): string | undefined {
  const trimmed = value?.trim()
  return trimmed ? trimmed : undefined
}
