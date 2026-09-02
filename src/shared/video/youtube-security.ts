/** Shared YouTube embed security constants for future renderer players and their tests. */
export const YOUTUBE_PLAYER_ORIGINS = new Set(['https://www.youtube.com', 'https://www.youtube-nocookie.com'])

export const YOUTUBE_IFRAME_SANDBOX = 'allow-scripts allow-same-origin allow-presentation'
export const YOUTUBE_IFRAME_ALLOW = 'accelerometer; autoplay; encrypted-media; fullscreen; gyroscope; picture-in-picture'

export function getYouTubePlayerTargetOrigin(embedUrl: string): string {
  const origin = new URL(embedUrl).origin
  if (!YOUTUBE_PLAYER_ORIGINS.has(origin)) throw new Error('Unsupported YouTube player origin.')
  return origin
}

export function isTrustedYouTubePlayerMessage(event: { origin: string; source: unknown }, expectedSource: unknown): boolean {
  return YOUTUBE_PLAYER_ORIGINS.has(event.origin) && event.source === expectedSource
}
