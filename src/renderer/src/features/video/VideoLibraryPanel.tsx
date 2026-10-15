/** Video library delegates URL/file validation to main and retains failed URL drafts. */
import { Clock, FolderOpen, Link, PlayCircle } from 'lucide-react'
import { useState } from 'react'
import type { VideoRecord } from '@shared/domain/models'
import { formatTimestamp } from '@shared/video/transcript'
import { useI18n } from '../../i18n/I18nProvider'

interface Props {
  videos: VideoRecord[]
  activeVideoId?: string
  busy: boolean
  onOpen(url: string): Promise<boolean>
  onOpenLocal(): Promise<void>
  onOpenRecent(video: VideoRecord): Promise<void>
}

export function VideoLibraryPanel({ videos, activeVideoId, busy, onOpen, onOpenLocal, onOpenRecent }: Props): React.JSX.Element {
  const { language } = useI18n()
  const text = VIDEO_LIBRARY_TEXT[language]
  const [url, setUrl] = useState('')

  const submit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    if (!url.trim()) return
    if (await onOpen(url)) setUrl('')
  }

  return (
    <div className="video-library">
      <div className="panel-heading"><h2>{text.title}</h2><span className="count-badge">{videos.length}</span></div>
      <form className="video-open-form" onSubmit={(event) => void submit(event)}>
        <label className="field"><span>{text.youtubeUrl}</span><input value={url} placeholder="https://www.bilibili.com/video/..." onChange={(event) => setUrl(event.target.value)} /></label>
        <button type="submit" className="button primary" disabled={busy || !url.trim()}><Link size={15} />{text.openVideo}</button>
      </form>
      <button type="button" className="button" disabled={busy} onClick={() => void onOpenLocal()}><FolderOpen size={15} />{text.openLocal}</button>
      <div className="video-recent-list">
        <div className="section-label"><Clock size={14} /> {text.recentlyOpened}</div>
        {videos.length === 0 && <p className="empty-copy">{text.emptyRecent}</p>}
        {videos.map((video) => (
          <button type="button" key={video.id} className={`video-recent-card ${video.videoId === activeVideoId ? 'active' : ''}`} onClick={() => void onOpenRecent(video)}>
            <PlayCircle size={18} />
            <span>
              <strong>{video.title ?? video.videoId}</strong>
              <small>{formatTimestamp(video.lastPositionSeconds)} · {video.videoId}</small>
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}

const VIDEO_LIBRARY_TEXT = {
  'zh-CN': {
    title: '视频',
    youtubeUrl: 'Bilibili / YouTube 链接',
    openLocal: '打开本地视频',
    openVideo: '打开视频',
    recentlyOpened: '最近打开',
    emptyRecent: '打开过的视频会显示在这里。'
  },
  'en-US': {
    title: 'Videos',
    youtubeUrl: 'Bilibili / YouTube URL',
    openLocal: 'Open local video',
    openVideo: 'Open Video',
    recentlyOpened: 'Recently opened',
    emptyRecent: 'Opened videos will appear here.'
  }
} as const
