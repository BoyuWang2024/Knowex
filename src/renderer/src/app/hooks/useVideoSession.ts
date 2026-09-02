/** Renderer Video session hook; guards stale async results while using only Stage 4 validated preload methods. */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { AskVideoResult, CapturedFrame, ChatMessage, NormalizedRect, TranscriptSegment, VideoKnowledgeItem, VideoRecord } from '@shared/domain/models'
import { formatTimestamp } from '@shared/video/transcript'
import { normalizeYouTubeUrl } from '@shared/video/youtube-url'
import { useI18n } from '../../i18n/I18nProvider'
import { buildVideoAskSnapshot, type VideoAgentAskInput } from '../../features/video/video-streaming'
import type { AppNotice } from './useNotice'

interface Options {
  flash(kind: AppNotice['kind'], text: string): void
  showError(error: unknown): void
}

export interface VideoAgentAskSession {
  requestId: string
  videoId: string
  complete(answer: string): Promise<AskVideoResult>
}

export function useVideoSession({ flash, showError }: Options) {
  const { t } = useI18n()
  const [videos, setVideos] = useState<VideoRecord[]>([])
  const [current, setCurrent] = useState<VideoRecord | null>(null)
  const [timestampSeconds, setTimestampSeconds] = useState(0)
  const [roi, setRoi] = useState<NormalizedRect>()
  const [capturedFrame, setCapturedFrame] = useState<CapturedFrame>()
  const [transcript, setTranscript] = useState<TranscriptSegment[]>([])
  const [knowledge, setKnowledge] = useState<VideoKnowledgeItem[]>([])
  const [busy, setBusy] = useState(false)
  const currentVideoId = useRef<string | null>(null)
  const openSequence = useRef(0)
  const contextSequence = useRef(0)
  const captureSequence = useRef(0)

  useEffect(() => {
    currentVideoId.current = current?.videoId ?? null
  }, [current?.videoId])

  const embedUrl = useMemo(() => {
    if (!current) return undefined
    const normalized = normalizeYouTubeUrl(current.canonicalUrl)
    return normalized?.embedUrl
  }, [current?.canonicalUrl])

  const refreshVideos = async (): Promise<void> => setVideos(await window.knowex.video.list())

  const refreshCurrentContext = async (videoId = current?.videoId, seconds = timestampSeconds): Promise<void> => {
    if (!videoId) return
    const sequence = ++contextSequence.current
    const [windowSegments, items] = await Promise.all([
      window.knowex.video.transcriptWindow({ videoId, timestampSeconds: seconds }),
      window.knowex.video.listKnowledge(videoId)
    ])
    if (sequence !== contextSequence.current || currentVideoId.current !== videoId) return
    setTranscript(windowSegments)
    setKnowledge(items)
  }

  useEffect(() => { void refreshVideos().catch(showError) }, [])

  const open = async (url: string): Promise<void> => {
    const sequence = ++openSequence.current
    setBusy(true)
    try {
      const record = await window.knowex.video.open({ url })
      if (sequence !== openSequence.current) return
      currentVideoId.current = record.videoId
      setCurrent(record)
      setTimestampSeconds(record.lastPositionSeconds)
      setRoi(record.roi)
      setCapturedFrame(undefined)
      await refreshVideos()
      await refreshCurrentContext(record.videoId, record.lastPositionSeconds)
      flash('success', t('notice.videoOpened', { time: formatTimestamp(record.lastPositionSeconds) }))
    } catch (error) {
      if (sequence === openSequence.current) showError(error)
    } finally {
      if (sequence === openSequence.current) setBusy(false)
    }
  }

  const openRecent = async (record: VideoRecord): Promise<void> => {
    openSequence.current += 1
    currentVideoId.current = record.videoId
    setCurrent(record)
    setTimestampSeconds(record.lastPositionSeconds)
    setRoi(record.roi)
    setCapturedFrame(undefined)
    await refreshCurrentContext(record.videoId, record.lastPositionSeconds)
  }

  const updatePosition = async (seconds: number, nextRoi = roi, clearRoi = false): Promise<void> => {
    if (!current) return
    const videoId = current.videoId
    const safeSeconds = Math.max(0, Math.floor(seconds))
    if (currentVideoId.current === videoId) setTimestampSeconds(safeSeconds)
    const updated = await window.knowex.video.updatePosition({ videoId, lastPositionSeconds: safeSeconds, roi: nextRoi, clearRoi })
    if (currentVideoId.current !== videoId) return
    setCurrent(updated)
    setRoi(updated.roi)
    await refreshCurrentContext(videoId, safeSeconds)
  }

  const captureFrame = async (bounds: DOMRect): Promise<void> => {
    if (!current) return
    const sequence = ++captureSequence.current
    const videoId = current.videoId
    const captureRoi = roi
    setBusy(true)
    try {
      const frame = await window.knowex.video.captureFrame({
        videoId,
        bounds: { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height },
        roi: captureRoi
      })
      if (sequence !== captureSequence.current || currentVideoId.current !== videoId) return
      setCapturedFrame(frame)
      flash('success', t('notice.videoFrameCaptured', { width: frame.width, height: frame.height }))
    } catch (error) {
      if (sequence === captureSequence.current && currentVideoId.current === videoId) showError(error)
    } finally {
      if (sequence === captureSequence.current && currentVideoId.current === videoId) setBusy(false)
    }
  }

  const ask = async (question: string, history: ChatMessage[], includeImage: boolean): Promise<string> => {
    const { videoId, input } = buildCurrentAskSnapshot(question, history, includeImage)
    const requestId = crypto.randomUUID()
    const response = await window.knowex.video.ask({ ...input, requestId })
    if (currentVideoId.current === videoId) setKnowledge((items) => [response.item, ...items.filter((item) => item.id !== response.item.id)])
    await refreshVideos()
    return response.answer
  }

  const startAgentAsk = async (question: string, history: ChatMessage[], includeImage: boolean): Promise<VideoAgentAskSession> => {
    const { videoId, input } = buildCurrentAskSnapshot(question, history, includeImage)
    const { requestId } = await window.knowex.video.startAgentAsk(input)
    return {
      requestId,
      videoId,
      complete: async (answer) => {
        const response = await window.knowex.video.completeAgentAsk({ requestId, answer })
        if (currentVideoId.current === videoId) setKnowledge((items) => [response.item, ...items.filter((item) => item.id !== response.item.id)])
        await refreshVideos()
        return response
      }
    }
  }

  const updateKnowledge = async (input: { id: string; userUnderstanding?: string; status?: VideoKnowledgeItem['status']; important?: boolean }): Promise<void> => {
    const updated = await window.knowex.video.updateKnowledge(input)
    setKnowledge((items) => items.map((item) => item.id === updated.id ? updated : item))
  }

  return {
    videos, current, timestampSeconds, setTimestampSeconds, roi, setRoi, capturedFrame, transcript, knowledge, busy, embedUrl,
    refreshVideos, open, openRecent, updatePosition, captureFrame, ask, startAgentAsk, updateKnowledge
  }

  function buildCurrentAskSnapshot(question: string, history: ChatMessage[], includeImage: boolean): { videoId: string; input: VideoAgentAskInput } {
    if (!current) throw new Error(t('notice.videoOpenBeforeAsk'))
    const videoId = current.videoId
    return {
      videoId,
      input: buildVideoAskSnapshot({
        videoId,
        question,
        timestampSeconds,
        transcript,
        roi,
        capturedFrame,
        includeImage,
        history
      })
    }
  }
}
