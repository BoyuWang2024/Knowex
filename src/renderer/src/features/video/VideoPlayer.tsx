/** Player adapters isolate platform control protocols from evidence and persistence.
 * Local media uses only registered ids; remote messages require exact frame/origin.
 * YouTube errors remain failures until retry or confirmed playback; retries keep
 * the last valid position instead of trusting failed-player time resets. Explicit
 * YouTube reopen replaces its adapter; ordinary record edits must not reload it. */
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import type { VideoRecord } from '@shared/domain/video'
import { videoPlaybackUrl } from '@shared/video/video-source'
import { getYouTubePlayerTargetOrigin, isTrustedYouTubePlayerMessage, YOUTUBE_IFRAME_ALLOW, YOUTUBE_IFRAME_SANDBOX } from '@shared/video/youtube-security'
import { useI18n } from '../../i18n/I18nProvider'

export interface VideoPlayerHandle { play(): void; pause(): void; seek(seconds: number): void }
interface Props {
  video: VideoRecord
  playbackSessionId: number
  capturing: boolean
  initialSeconds: number
  onTimestamp(seconds: number): void
  onReady(ready: boolean): void
  ref?: Ref<VideoPlayerHandle>
}

export function VideoPlayer(props: Props): React.JSX.Element {
  if (props.video.platform === 'local') return <LocalVideoPlayer {...props} />
  // The renderer session owns explicit opens. openedAt cannot be used here:
  // saving playback position updates recency too and must not restart playback.
  const key = props.video.platform === 'youtube' ? `${props.video.videoId}:${props.playbackSessionId}` : undefined
  return <EmbeddedVideoPlayer key={key} {...props} />
}

function LocalVideoPlayer({ video, ref, capturing, initialSeconds, onTimestamp, onReady }: Props): React.JSX.Element {
  const media = useRef<HTMLVideoElement>(null)
  const { language } = useI18n()
  const [error, setError] = useState('')
  useImperativeHandle(ref, () => ({
    play: () => { void media.current?.play().catch(e => setError(String(e))) },
    pause: () => media.current?.pause(),
    seek: seconds => { if (media.current && media.current.readyState > 0) media.current.currentTime = Math.min(seconds, Number.isFinite(media.current.duration) ? media.current.duration : seconds) }
  }), [])
  return <>
    <video ref={media} src={videoPlaybackUrl(video)} controls={!capturing} preload="metadata" playsInline
      onLoadedMetadata={() => { if (media.current) media.current.currentTime = Math.min(initialSeconds, media.current.duration || initialSeconds) }}
      onLoadedData={() => onReady(true)}
      onTimeUpdate={() => { if (media.current) onTimestamp(Math.floor(media.current.currentTime)) }}
      onError={() => { onReady(false); setError(language === 'en-US' ? 'Cannot play this file. Check that it still exists and uses a supported codec (MP4/H.264 or WebM recommended).' : '无法播放。请检查文件是否仍在原位置及视频编码是否受支持（建议 MP4/H.264 或 WebM）。') }} />
    {error && <p className="video-player-state error" role="alert">{error}</p>}
  </>
}

function EmbeddedVideoPlayer({ video, ref, initialSeconds, onTimestamp, onReady }: Props): React.JSX.Element {
  const iframe = useRef<HTMLIFrameElement>(null)
  const { language } = useI18n()
  const [seconds, setSeconds] = useState(initialSeconds)
  const [version, setVersion] = useState(0)
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)
  const initialPosition = useRef(initialSeconds)
  const lastPosition = useRef(initialSeconds)
  const latestTimestamp = useRef(onTimestamp); latestTimestamp.current = onTimestamp
  const latestReady = useRef(onReady); latestReady.current = onReady
  const embedUrl = videoPlaybackUrl(video)!
  const playerOrigin = video.platform === 'youtube' ? getYouTubePlayerTargetOrigin(embedUrl) : 'https://player.bilibili.com'
  const playerId = `knowex-${video.videoId}`
  const post = useCallback((message: unknown) => {
    iframe.current?.contentWindow?.postMessage(JSON.stringify(message), playerOrigin)
  }, [playerOrigin])
  const command = useCallback((func: string, args: unknown[] = []) => post({ event: 'command', func, args, id: playerId }), [post, playerId])
  useImperativeHandle(ref, () => ({
    play: () => command('playVideo'), pause: () => command('pauseVideo'),
    seek: value => {
      if (video.platform === 'youtube') { lastPosition.current = value; command('seekTo', [value, true]) }
      else { setSeconds(value); setVersion(v => v + 1) }
    }
  }), [command, video.platform])
  const retry = (): void => {
    if (video.platform === 'youtube') {
      initialPosition.current = lastPosition.current
      setSeconds(lastPosition.current)
    }
    setVersion(value => value + 1)
  }
  useEffect(() => {
    setError(''); setReady(false); latestReady.current(false)
    if (video.platform !== 'youtube') return
    let playbackFailed = false
    const markReady = (): void => {
      window.clearTimeout(timeout)
      setError(''); setReady(true); latestReady.current(true)
    }
    const onMessage = (event: MessageEvent): void => {
      if (!isTrustedYouTubePlayerMessage(event, iframe.current?.contentWindow)) return
      let data: { event?: string; info?: unknown }
      try { data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data } catch { return }
      if (!data || typeof data !== 'object') return
      if (data.event === 'onReady') {
        if (playbackFailed) return
        markReady()
        if (initialPosition.current > 0) command('seekTo', [initialPosition.current, true])
        initialPosition.current = 0
      }
      if (data.event === 'onError') {
        playbackFailed = true
        window.clearTimeout(timeout)
        setError(youtubeError(Number(data.info), language)); setReady(false); latestReady.current(false)
      }
      if (data.event === 'infoDelivery' && data.info && typeof data.info === 'object') {
        const info = data.info as { currentTime?: number; playerState?: number }
        // YouTube can emit unstarted/cued messages after onError. Those do not
        // prove recovery; actual playback (state 1) does, without a reload.
        if (info.playerState === 1) playbackFailed = false
        if (!playbackFailed && Number.isFinite(info.currentTime)) {
          lastPosition.current = Math.max(0, Math.floor(info.currentTime!))
          latestTimestamp.current(lastPosition.current)
        }
        if (!playbackFailed && [0, 1, 2, 3, 5].includes(info.playerState!)) markReady()
      }
    }
    window.addEventListener('message', onMessage)
    const poll = window.setInterval(() => { post({ event: 'listening', id: playerId }); command('addEventListener', ['onReady']); command('addEventListener', ['onError']); command('getCurrentTime') }, 1000)
    const timeout = window.setTimeout(() => setError(current => current || (language === 'en-US' ? 'Player is taking too long. Check your network or open the source website.' : '播放器加载较慢，请检查网络或打开源网站。')), 20000)
    return () => { window.removeEventListener('message', onMessage); window.clearInterval(poll); window.clearTimeout(timeout) }
  }, [command, post, playerId, video.platform, version, language])
  const url = new URL(embedUrl)
  url.searchParams.set(video.platform === 'bilibili' ? 't' : 'start', String(seconds))
  return <>
    <iframe ref={iframe} key={version} title={video.title ?? video.videoId} src={url.toString()}
      sandbox={YOUTUBE_IFRAME_SANDBOX} allow={YOUTUBE_IFRAME_ALLOW} referrerPolicy="strict-origin-when-cross-origin" allowFullScreen
      onLoad={() => { if (video.platform === 'bilibili') { setReady(true); latestReady.current(true) } }} />
    {(!ready || error) && <div className={`video-player-state ${error ? 'error' : ''}`} role="status">
      <span>{error || (language === 'en-US' ? 'Loading video…' : '正在加载视频…')}</span>
      {error && <button className="button" onClick={retry}>{language === 'en-US' ? 'Retry' : '重试'}</button>}
    </div>}
  </>
}

function youtubeError(code: number, language: string): string {
  const en = language === 'en-US'
  if (code === 101 || code === 150) return en ? 'This video does not allow embedded playback.' : '此视频不允许嵌入播放。'
  if (code === 100) return en ? 'This video is private, deleted or unavailable.' : '此视频为私有、已删除或不可用。'
  if (code === 153) return en ? 'YouTube could not identify this app. Try reopening the video.' : 'YouTube 未能识别应用，请尝试重新打开视频。'
  return en ? `YouTube playback failed (${code}).` : `YouTube 播放失败（${code}）。`
}
