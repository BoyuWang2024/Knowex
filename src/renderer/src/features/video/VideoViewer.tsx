/** Shared video controls. Adapters own playback; captures wait for overlay removal.
 * Forward explicit-open identity without tying reloads to position/ROI edits. */
import { Camera, Crosshair, Pause, Play, RotateCcw, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { CapturedFrame, NormalizedRect, VideoRecord } from '@shared/domain/models'
import { formatTimestamp } from '@shared/video/transcript'
import { useI18n } from '../../i18n/I18nProvider'
import { VideoRoiOverlay } from './VideoRoiOverlay'
import { VideoPlayer, type VideoPlayerHandle } from './VideoPlayer'

interface Props {
  video: VideoRecord | null
  playbackSessionId: number
  timestampSeconds: number
  seekRequest?: { seconds: number; sequence: number }
  roi?: NormalizedRect
  capturedFrame?: CapturedFrame
  busy: boolean
  onTimestampChange(seconds: number): void
  onPersistTimestamp(seconds: number): Promise<void>
  onRoiChange(roi: NormalizedRect | undefined): void
  onCapture(bounds: DOMRect): Promise<void>
}

export function VideoViewer({ video, playbackSessionId, timestampSeconds, seekRequest, roi, capturedFrame, busy, onTimestampChange, onPersistTimestamp, onRoiChange, onCapture }: Props): React.JSX.Element {
  const { language } = useI18n()
  const en = language === 'en-US'
  const surface = useRef<HTMLDivElement>(null)
  const player = useRef<VideoPlayerHandle>(null)
  const [picking, setPicking] = useState(false)
  const [capturing, setCapturing] = useState(false)
  const [ready, setReady] = useState(false)
  const [timeDraft, setTimeDraft] = useState<string>()
  useEffect(() => { setPicking(false); setReady(false); setTimeDraft(undefined) }, [video?.videoId])
  useEffect(() => { if (seekRequest) { setTimeDraft(undefined); player.current?.seek(seekRequest.seconds) } }, [seekRequest])
  useEffect(() => {
    const escape = (event: KeyboardEvent): void => { if (event.key === 'Escape') setPicking(false) }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [])
  const seek = (): void => {
    const seconds = timeDraft === undefined ? timestampSeconds : Math.min(86400, Math.max(0, Number(timeDraft) || 0))
    player.current?.seek(seconds); onTimestampChange(seconds); setTimeDraft(undefined); void onPersistTimestamp(seconds)
  }
  const capture = async (): Promise<void> => {
    if (!ready || capturing) return
    player.current?.pause()
    setPicking(false); setCapturing(true)
    try {
      // React and compositor must both remove controls/ROI before capturePage.
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
      const box = surface.current?.getBoundingClientRect()
      if (box) await onCapture(box)
    } finally { setCapturing(false) }
  }
  if (!video) return <div className="video-empty"><h1>{en ? 'Video mode' : '视频模式'}</h1><p>{en ? 'Open a Bilibili or YouTube link, or choose a local video from the left panel.' : '从左侧打开 Bilibili、YouTube 链接，或选择本地视频。'}</p></div>
  return <div className="video-viewer">
    <div className="video-controls">
      <div className="video-time-control">
        <span>{formatTimestamp(timestampSeconds)}</span>
        <input aria-label={en ? 'Timestamp (seconds)' : '时间点（秒）'} type="number" min={0} max={86400} value={timeDraft ?? Math.floor(timestampSeconds)} onChange={event => setTimeDraft(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') seek() }} />
        <button type="button" className="icon-button" title={en ? 'Save timestamp' : '保存时间点'} onClick={seek}><RotateCcw size={14} /></button>
      </div>
      {video.platform !== 'bilibili' && <>
        <button type="button" className="icon-button" title={en ? 'Play video' : '播放视频'} disabled={!ready} onClick={() => player.current?.play()}><Play size={14} /></button>
        <button type="button" className="icon-button" title={en ? 'Pause video' : '暂停视频'} disabled={!ready} onClick={() => { player.current?.pause(); void onPersistTimestamp(timestampSeconds) }}><Pause size={14} /></button>
      </>}
      <button type="button" className={picking ? 'button active' : 'button'} aria-pressed={picking} disabled={!ready || capturing} onClick={() => setPicking(value => !value)}><Crosshair size={15} />{en ? 'Region' : '区域'}</button>
      {roi && <button type="button" className="icon-button" title={en ? 'Clear region' : '清除区域'} onClick={() => onRoiChange(undefined)}><X size={14} /></button>}
      <button type="button" className="button" disabled={busy || capturing || !ready} onClick={() => void capture()}><Camera size={15} />{en ? 'Capture frame' : '截取画面'}</button>
      {video.platform !== 'local' && <a className="button" href={video.canonicalUrl} target="_blank" rel="noreferrer">{en ? 'Source' : '源网站'}</a>}
    </div>
    <div className="video-stage-wrap">
      {video.platform === 'bilibili' && <p className="video-platform-hint">{en ? 'Bilibili: use the player controls, then enter the current seconds to capture or take notes.' : 'Bilibili：使用播放器控制播放，填写当前秒数后截帧或记笔记。'}</p>}
      <div className={capturing ? 'video-stage capturing' : 'video-stage'} ref={surface} data-player-status={ready ? 'ready' : 'loading'}>
        <VideoPlayer key={video.videoId} ref={player} video={video} playbackSessionId={playbackSessionId} capturing={capturing} initialSeconds={video.lastPositionSeconds} onTimestamp={onTimestampChange} onReady={setReady} />
        {!capturing && <VideoRoiOverlay key={video.videoId + String(picking)} roi={roi} picking={picking} onChange={next => { onRoiChange(next); setPicking(false) }} />}
      </div>
    </div>
    {capturedFrame && <div className="video-capture-preview"><img src={capturedFrame.dataUrl} alt={en ? 'Captured video evidence' : '截取的视频证据'} /><span>{capturedFrame.width}×{capturedFrame.height} · {en ? 'Attach to a question to save as a note.' : '附带画面提问后，回答与画面自动保存为笔记。'}</span></div>}
  </div>
}
