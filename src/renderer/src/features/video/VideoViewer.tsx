/** Video center viewer; embeds YouTube with exact origin/source checks and explicit postMessage target origins. */
import { AlertTriangle, Camera, Crosshair, Pause, Play, RefreshCcw, RotateCcw, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CapturedFrame, NormalizedRect, VideoRecord } from '@shared/domain/models'
import { formatTimestamp } from '@shared/video/transcript'
import { getYouTubePlayerTargetOrigin, isTrustedYouTubePlayerMessage, YOUTUBE_IFRAME_ALLOW, YOUTUBE_IFRAME_SANDBOX } from '@shared/video/youtube-security'
import { useI18n } from '../../i18n/I18nProvider'
import { VideoRoiOverlay } from './VideoRoiOverlay'

interface Props {
  video: VideoRecord | null
  embedUrl?: string
  timestampSeconds: number
  roi?: NormalizedRect
  capturedFrame?: CapturedFrame
  busy: boolean
  onTimestampChange(seconds: number): void
  onPersistTimestamp(seconds: number): Promise<void>
  onRoiChange(roi: NormalizedRect | undefined): void
  onCapture(bounds: DOMRect): Promise<void>
}

export function VideoViewer({ video, embedUrl, timestampSeconds, roi, capturedFrame, busy, onTimestampChange, onPersistTimestamp, onRoiChange, onCapture }: Props): React.JSX.Element {
  const { language } = useI18n()
  const text = VIDEO_VIEWER_TEXT[language]
  const surface = useRef<HTMLDivElement>(null)
  const iframe = useRef<HTMLIFrameElement>(null)
  const timeouts = useRef<number[]>([])
  const [picking, setPicking] = useState(false)
  const [playerStatus, setPlayerStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [playerError, setPlayerError] = useState<string>()
  const [reloadVersion, setReloadVersion] = useState(0)
  const playerOrigin = useMemo(() => {
    if (!embedUrl) return undefined
    try { return getYouTubePlayerTargetOrigin(embedUrl) } catch { return undefined }
  }, [embedUrl])
  const playerId = video ? `knowex-youtube-${video.videoId}` : 'knowex-youtube'

  const postPlayerMessage = useCallback((message: unknown): void => {
    if (!playerOrigin) return
    iframe.current?.contentWindow?.postMessage(JSON.stringify(message), playerOrigin)
  }, [playerOrigin])

  const clearScheduledCommands = useCallback((): void => {
    for (const timer of timeouts.current.splice(0)) window.clearTimeout(timer)
  }, [])

  const scheduleCommand = useCallback((callback: () => void, delayMs: number): void => {
    const timer = window.setTimeout(() => {
      timeouts.current = timeouts.current.filter((item) => item !== timer)
      callback()
    }, delayMs)
    timeouts.current.push(timer)
  }, [])

  const command = useCallback((func: string, args: unknown[] = []): void => {
    postPlayerMessage({ event: 'command', func, args, id: playerId })
  }, [playerId, postPlayerMessage])

  const listenToPlayer = useCallback((): void => {
    postPlayerMessage({ event: 'listening', id: playerId })
    command('addEventListener', ['onReady'])
    command('addEventListener', ['onStateChange'])
    command('addEventListener', ['onError'])
    command('getCurrentTime')
  }, [command, playerId, postPlayerMessage])

  useEffect(() => {
    if (!video) return
    clearScheduledCommands()
    setPlayerStatus('loading')
    setPlayerError(undefined)
    setReloadVersion(0)
  }, [clearScheduledCommands, video?.videoId, embedUrl])

  useEffect(() => clearScheduledCommands, [clearScheduledCommands])

  useEffect(() => {
    if (!playerOrigin) return
    const onMessage = (event: MessageEvent): void => {
      if (!isTrustedYouTubePlayerMessage(event, iframe.current?.contentWindow)) return
      const payload = parsePlayerMessage(event.data)
      if (!payload) return
      if (payload.event === 'onReady') {
        setPlayerStatus('ready')
        if (timestampSeconds > 0) command('seekTo', [Math.floor(timestampSeconds), true])
        return
      }
      if (payload.event === 'onError') {
        setPlayerStatus('error')
        setPlayerError(playerErrorText(Number(payload.info ?? payload.data), language))
        return
      }
      if (payload.event !== 'infoDelivery' || !payload.info || typeof payload.info !== 'object') return
      const info = payload.info as { currentTime?: unknown; playerState?: unknown; playerError?: unknown }
      if (typeof info.currentTime === 'number' && Number.isFinite(info.currentTime)) {
        const next = Math.max(0, Math.floor(info.currentTime))
        if (Math.abs(next - Math.floor(timestampSeconds)) >= 1) onTimestampChange(next)
      }
      if (typeof info.playerError === 'number') {
        setPlayerStatus('error')
        setPlayerError(playerErrorText(info.playerError, language))
      } else if (typeof info.playerState === 'number') {
        setPlayerStatus('ready')
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [command, language, onTimestampChange, playerOrigin, timestampSeconds])

  useEffect(() => {
    if (!playerOrigin || !video) return
    const timer = window.setInterval(() => {
      listenToPlayer()
      command('getPlayerState')
      command('getCurrentTime')
    }, 1000)
    return () => window.clearInterval(timer)
  }, [command, listenToPlayer, playerOrigin, video])

  if (!video || !embedUrl) {
    return <div className="video-empty"><h1>{text.emptyTitle}</h1><p>{text.emptyBody}</p></div>
  }

  return (
    <div className="video-viewer">
      <div className="video-controls">
        <div className="video-time-control">
          <span>{formatTimestamp(timestampSeconds)}</span>
          <input type="number" min={0} value={Math.floor(timestampSeconds)} onChange={(event) => onTimestampChange(Number(event.target.value) || 0)} onBlur={() => { command('seekTo', [Math.floor(timestampSeconds), true]); void onPersistTimestamp(timestampSeconds) }} />
          <button type="button" className="icon-button" title={text.saveTimestamp} onClick={() => { command('seekTo', [Math.floor(timestampSeconds), true]); void onPersistTimestamp(timestampSeconds) }}><RotateCcw size={14} /></button>
        </div>
        <button type="button" className="icon-button" title={text.playVideo} data-video-command="play" onClick={() => command('playVideo')}><Play size={14} /></button>
        <button type="button" className="icon-button" title={text.pauseVideo} data-video-command="pause" onClick={() => command('pauseVideo')}><Pause size={14} /></button>
        <button type="button" className={`button ${picking ? 'active' : ''}`} onClick={() => setPicking((value) => !value)}><Crosshair size={15} />{text.roi}</button>
        {roi && <button type="button" className="icon-button" title={text.clearRoi} onClick={() => onRoiChange(undefined)}><X size={14} /></button>}
        <button type="button" className="button" disabled={busy} onClick={() => { const box = surface.current?.getBoundingClientRect(); if (box) void onCapture(box) }}><Camera size={15} />{text.captureFrame}</button>
      </div>
      <div className="video-stage-wrap">
        <div className="video-stage" ref={surface} data-player-status={playerStatus}>
          <iframe
            ref={iframe}
            id={playerId}
            key={`${video.videoId}-${reloadVersion}`}
            title={video.title ?? video.videoId}
            src={embedUrl}
            sandbox={YOUTUBE_IFRAME_SANDBOX}
            allow={YOUTUBE_IFRAME_ALLOW}
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
            onLoad={() => {
              setPlayerStatus('ready')
              scheduleCommand(listenToPlayer, 300)
              if (timestampSeconds > 0) scheduleCommand(() => command('seekTo', [Math.floor(timestampSeconds), true]), 500)
            }}
          />
          {playerStatus === 'loading' && <div className="video-player-state">{text.loadingVideo}</div>}
          {playerStatus === 'error' && <div className="video-player-state error"><AlertTriangle size={16} /><span>{playerError ?? text.unableToLoad}</span><button type="button" className="button" onClick={() => { setPlayerStatus('loading'); setPlayerError(undefined); setReloadVersion((value) => value + 1) }}><RefreshCcw size={13} />{text.retry}</button></div>}
          <VideoRoiOverlay roi={roi} picking={picking} onChange={(next) => { onRoiChange(next); setPicking(false) }} />
        </div>
      </div>
      {capturedFrame && <div className="video-capture-preview"><img src={capturedFrame.dataUrl} alt={text.capturedEvidenceAlt} /><span>{capturedFrame.width}x{capturedFrame.height} - {text.captureUploadHint}</span></div>}
    </div>
  )
}

interface PlayerMessage {
  event?: string
  info?: unknown
  data?: unknown
}

const VIDEO_VIEWER_TEXT = {
  'zh-CN': {
    emptyTitle: '视频模式',
    emptyBody: '从左侧粘贴 YouTube 链接开始。',
    saveTimestamp: '保存时间点',
    playVideo: '播放视频',
    pauseVideo: '暂停视频',
    roi: '区域',
    clearRoi: '清除区域',
    captureFrame: '截取画面',
    loadingVideo: '正在加载视频...',
    unableToLoad: '无法加载此视频。',
    retry: '重试',
    capturedEvidenceAlt: '截取的视频证据',
    captureUploadHint: '不会上传，除非提问时附带',
    embedDisabled: '此视频不允许嵌入播放。',
    invalidId: 'YouTube 视频 ID 无效。',
    unavailable: '此视频为私有、已删除或不可用。',
    cannotPlay: '此视频无法在嵌入播放器中播放。'
  },
  'en-US': {
    emptyTitle: 'Video Mode',
    emptyBody: 'Paste a YouTube URL from the left panel to start.',
    saveTimestamp: 'Save timestamp',
    playVideo: 'Play video',
    pauseVideo: 'Pause video',
    roi: 'ROI',
    clearRoi: 'Clear ROI',
    captureFrame: 'Capture frame',
    loadingVideo: 'Loading video...',
    unableToLoad: 'Unable to load this video.',
    retry: 'Retry',
    capturedEvidenceAlt: 'Captured video evidence',
    captureUploadHint: 'not uploaded unless included in Ask',
    embedDisabled: 'This video does not allow embedded playback.',
    invalidId: 'The YouTube video id is invalid.',
    unavailable: 'This video is private, deleted, or unavailable.',
    cannotPlay: 'This video cannot be played in the embedded player.'
  }
} as const

function parsePlayerMessage(data: unknown): PlayerMessage | null {
  if (typeof data === 'string') {
    try { return JSON.parse(data) as PlayerMessage } catch { return null }
  }
  return data && typeof data === 'object' ? data as PlayerMessage : null
}

function playerErrorText(code: number, language: keyof typeof VIDEO_VIEWER_TEXT): string {
  const text = VIDEO_VIEWER_TEXT[language]
  if (code === 101 || code === 150) return text.embedDisabled
  if (code === 2) return text.invalidId
  if (code === 100) return text.unavailable
  if (code === 5) return text.cannotPlay
  return text.unableToLoad
}
