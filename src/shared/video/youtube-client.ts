/** Desktop embed identity comes from the same app id as packaging, never from
 * a document path or user profile. YouTube requires Referer for file-based apps. */
import manifest from '../../../package.json'
export const YOUTUBE_CLIENT_REFERER = `https://${manifest.build.appId}/`
export function isYouTubeEmbed(url: string): boolean {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' && !parsed.port && ['www.youtube.com', 'www.youtube-nocookie.com'].includes(parsed.hostname) && /^\/embed\/[\w-]{11}$/.test(parsed.pathname)
  } catch { return false }
}
