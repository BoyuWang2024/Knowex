/** Renderer Video session hook; guards stale async results while using only Stage 4 validated preload methods. */
import { useEffect, useRef, useState } from 'react'
import type { AskVideoResult, CapturedFrame, ChatMessage, NormalizedRect, TranscriptSegment, VideoKnowledgeItem, VideoRecord } from '@shared/domain/models'
import { formatTimestamp } from '@shared/video/transcript'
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
  const [ocrText, setOcrText] = useState('')
  const [transcript, setTranscript] = useState<TranscriptSegment[]>([])
  const [knowledge, setKnowledge] = useState<VideoKnowledgeItem[]>([])
  const [busy, setBusy] = useState(false)
  const [seekRequest, setSeekRequest] = useState<{ seconds: number; sequence: number }>()
  const currentVideoId = useRef<string | null>(null)
  const openSequence = useRef(0)
  const contextSequence = useRef(0)
  const captureSequence = useRef(0)

  useEffect(() => {
    currentVideoId.current = current?.videoId ?? null
  }, [current?.videoId])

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

  const load = async (read: () => Promise<VideoRecord | null>): Promise<boolean> => {
    const sequence = ++openSequence.current
    setBusy(true)
    try {
      const record = await read()
      if (!record || sequence !== openSequence.current) return false
      captureSequence.current += 1
      currentVideoId.current = record.videoId
      setCurrent(record)
      setTimestampSeconds(record.lastPositionSeconds)
      setRoi(record.roi)
      setCapturedFrame(undefined)
      setOcrText('')
      setKnowledge([])
      setTranscript([])
      await refreshVideos()
      await refreshCurrentContext(record.videoId, record.lastPositionSeconds)
      flash('success', t('notice.videoOpened', { time: formatTimestamp(record.lastPositionSeconds) }))
      return true
    } catch (error) {
      if (sequence === openSequence.current) showError(error)
      return false
    } finally {
      if (sequence === openSequence.current) setBusy(false)
    }
  }

  const open = (url: string): Promise<boolean> => load(() => window.knowex.video.open({ url }))
  const openLocal = async (): Promise<void> => { await load(() => window.knowex.video.openLocal()) }

  const openRecent = async (record: VideoRecord): Promise<void> => {
    await load(() => window.knowex.video.openRecent(record.videoId))
  }

  const updatePosition = async (seconds: number, nextRoi = roi, clearRoi = false): Promise<void> => {
    if (!current) return
    const videoId = current.videoId
    const safeSeconds = Math.max(0, Math.floor(seconds))
    if (currentVideoId.current === videoId) setTimestampSeconds(safeSeconds)
    try {
    const updated = await window.knowex.video.updatePosition({ videoId, lastPositionSeconds: safeSeconds, roi: nextRoi, clearRoi })
    if (currentVideoId.current !== videoId) return
    setCurrent(updated)
    setRoi(updated.roi)
    await refreshCurrentContext(videoId, safeSeconds)
    } catch (error) { showError(error) }
  }

  const jump = (seconds: number): void => { setSeekRequest({ seconds, sequence: Date.now() }); void updatePosition(seconds) }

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
      setCapturedFrame({ ...frame, timestampSeconds })
      setOcrText('')
      await refreshCurrentContext(videoId, timestampSeconds)
      flash('success', t('notice.videoFrameCaptured', { width: frame.width, height: frame.height }))
    } catch (error) {
      if (sequence === captureSequence.current && currentVideoId.current === videoId) showError(error)
    } finally {
      if (sequence === captureSequence.current) setBusy(false)
    }
  }

  const ask = async (question: string, history: ChatMessage[], includeImage: boolean): Promise<string> => {
    const { videoId, input } = buildCurrentAskSnapshot(question, history, includeImage)
    const requestId = crypto.randomUUID()
    const response = await window.knowex.video.ask({ ...input, requestId })
    if (response.noteSyncWarning) flash('error', response.noteSyncWarning)
    if (currentVideoId.current === videoId) setKnowledge((items) => [response.item, ...items.filter((item) => item.id !== response.item.id)])
    await refreshVideos()
    return response.answer
  }

  const startAgentAsk = async (question: string, history: ChatMessage[], includeImage: boolean, provisionalRequestId: string): Promise<VideoAgentAskSession> => {
    const { videoId, input } = buildCurrentAskSnapshot(question, history, includeImage)
    const { requestId } = await window.knowex.video.startAgentAsk({ ...input, requestId: provisionalRequestId })
    return {
      requestId,
      videoId,
      complete: async (answer) => {
        const response = await window.knowex.video.completeAgentAsk({ requestId, answer })
        if (response.noteSyncWarning) flash('error', response.noteSyncWarning)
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
    videos, current, timestampSeconds, setTimestampSeconds, roi, setRoi, capturedFrame, transcript, knowledge, busy, seekRequest, ocrText, setOcrText,
    refreshVideos, open, openLocal, openRecent, updatePosition, captureFrame, ask, startAgentAsk, updateKnowledge, jump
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
        // Main resolves stored transcript at the frozen evidence time; UI playback
        // may have advanced since the last visible transcript window was loaded.
        transcript: [],
        ocrText,
        roi,
        capturedFrame,
        includeImage,
        history
      })
    }
  }
}
