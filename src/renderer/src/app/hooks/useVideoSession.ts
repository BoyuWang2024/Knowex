/** Workspace-owned video session. Drafts survive view/video changes; generations
 * prevent async results from repopulating another workspace's renderer state.
 * The transient playback identity advances only after an explicit open succeeds,
 * independently of persisted recency/position updates. */
import type { AIInferenceOptions } from '@shared/domain/ai-inference'
import { useLayoutEffect, useRef, useState } from 'react'
import type { AskVideoResult, CapturedFrame, ChatMessage, NormalizedRect, TranscriptSegment, VideoKnowledgeItem, VideoRecord } from '@shared/domain/models'
import type { UpdateVideoKnowledgeInput } from '@shared/contracts/ipc'
import { formatTimestamp } from '@shared/video/transcript'
import { useI18n } from '../../i18n/I18nProvider'
import { buildVideoAskSnapshot, type VideoAgentAskInput } from '../../features/video/video-streaming'
import type { AppNotice } from './useNotice'

interface Options {
  workspacePath: string | null
  flash(kind: AppNotice['kind'], text: string): void
  showError(error: unknown): void
}

export interface VideoAgentAskSession {
  requestId: string
  videoId: string
  complete(answer: string): Promise<AskVideoResult>
}

export function useVideoSession({ workspacePath, flash, showError }: Options) {
  const { t } = useI18n()
  const [videos, setVideos] = useState<VideoRecord[]>([])
  const [current, setCurrent] = useState<VideoRecord | null>(null)
  const [playbackSessionId, setPlaybackSessionId] = useState(0)
  const [timestampSeconds, setTimestampSeconds] = useState(0)
  const [roi, setRoi] = useState<NormalizedRect>()
  const [capturedFrame, setCapturedFrame] = useState<CapturedFrame>()
  const [ocrText, setOcrText] = useState('')
  const [transcript, setTranscript] = useState<TranscriptSegment[]>([])
  const [knowledge, setKnowledge] = useState<VideoKnowledgeItem[]>([])
  const [recordDrafts, setRecordDrafts] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [seekRequest, setSeekRequest] = useState<{ seconds: number; sequence: number }>()
  const currentVideoId = useRef<string | null>(null)
  const openSequence = useRef(0)
  const contextSequence = useRef(0)
  const captureSequence = useRef(0)
  const workspaceGeneration = useRef(0)
  const listSequence = useRef(0)
  const positionSequence = useRef(0)
  const recordSaveSequence = useRef(new Map<string, number>())

  const refreshVideos = async (): Promise<void> => {
    const generation = workspaceGeneration.current, sequence = ++listSequence.current
    const items = await window.knowex.video.list()
    if (generation === workspaceGeneration.current && sequence === listSequence.current) setVideos(items)
  }

  const refreshCurrentContext = async (videoId = current?.videoId, seconds = timestampSeconds): Promise<void> => {
    if (!videoId) return
    const generation = workspaceGeneration.current
    const sequence = ++contextSequence.current
    const [windowSegments, items] = await Promise.all([
      window.knowex.video.transcriptWindow({ videoId, timestampSeconds: seconds }),
      window.knowex.video.listKnowledge(videoId)
    ])
    if (generation !== workspaceGeneration.current || sequence !== contextSequence.current || currentVideoId.current !== videoId) return
    setTranscript(windowSegments)
    setKnowledge(items)
  }

  useLayoutEffect(() => {
    const generation = ++workspaceGeneration.current
    currentVideoId.current = null
    setVideos([]); setCurrent(null); setKnowledge([]); setTranscript([]); setRecordDrafts({})
    setTimestampSeconds(0); setRoi(undefined); setCapturedFrame(undefined); setOcrText(''); setSeekRequest(undefined); setBusy(false)
    if (workspacePath) void refreshVideos().catch(error => { if (generation === workspaceGeneration.current) showError(error) })
    return () => {
      workspaceGeneration.current++
      openSequence.current++; contextSequence.current++; captureSequence.current++; listSequence.current++; positionSequence.current++
    }
  }, [workspacePath])

  const load = async (read: () => Promise<VideoRecord | null>): Promise<boolean> => {
    const generation = workspaceGeneration.current
    const sequence = ++openSequence.current
    setBusy(true)
    try {
      const record = await read()
      if (!record || sequence !== openSequence.current) return false
      captureSequence.current += 1
      positionSequence.current += 1
      currentVideoId.current = record.videoId
      setCurrent(record)
      setPlaybackSessionId(sequence)
      setTimestampSeconds(record.lastPositionSeconds)
      setRoi(record.roi)
      setCapturedFrame(undefined)
      setOcrText('')
      setKnowledge([])
      setTranscript([])
      await refreshVideos()
      if (generation !== workspaceGeneration.current || sequence !== openSequence.current) return false
      await refreshCurrentContext(record.videoId, record.lastPositionSeconds)
      if (generation !== workspaceGeneration.current || sequence !== openSequence.current) return false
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
    const generation = workspaceGeneration.current, sequence = ++positionSequence.current
    const videoId = current.videoId
    const safeSeconds = Math.max(0, Math.floor(seconds))
    if (currentVideoId.current === videoId) setTimestampSeconds(safeSeconds)
    try {
      const updated = await window.knowex.video.updatePosition({ videoId, lastPositionSeconds: safeSeconds, roi: nextRoi, clearRoi })
      if (generation !== workspaceGeneration.current || sequence !== positionSequence.current || currentVideoId.current !== videoId) return
      setCurrent(updated)
      setRoi(updated.roi)
      await refreshCurrentContext(videoId, safeSeconds)
    } catch (error) { if (generation === workspaceGeneration.current && currentVideoId.current === videoId) showError(error) }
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
      if (sequence !== captureSequence.current || currentVideoId.current !== videoId) return
      flash('success', t('notice.videoFrameCaptured', { width: frame.width, height: frame.height }))
    } catch (error) {
      if (sequence === captureSequence.current && currentVideoId.current === videoId) showError(error)
    } finally {
      if (sequence === captureSequence.current) setBusy(false)
    }
  }

  const ask = async (question: string, history: ChatMessage[], includeImage: boolean, requestId: string, inference?: AIInferenceOptions): Promise<string> => {
    const generation = workspaceGeneration.current
    const { videoId, input } = buildCurrentAskSnapshot(question, history, includeImage)
    const response = await window.knowex.video.ask({ ...input, requestId, inference })
    if (generation !== workspaceGeneration.current) return response.answer
    if (response.noteSyncWarning) flash('error', response.noteSyncWarning)
    if (currentVideoId.current === videoId) setKnowledge((items) => [response.item, ...items.filter((item) => item.id !== response.item.id)])
    await refreshVideos()
    return response.answer
  }

  const startAgentAsk = async (question: string, history: ChatMessage[], includeImage: boolean, provisionalRequestId: string, inference?: AIInferenceOptions): Promise<VideoAgentAskSession> => {
    const generation = workspaceGeneration.current
    const { videoId, input } = buildCurrentAskSnapshot(question, history, includeImage)
    const { requestId } = await window.knowex.video.startAgentAsk({ ...input, requestId: provisionalRequestId, inference })
    return {
      requestId,
      videoId,
      complete: async (answer) => {
        const response = await window.knowex.video.completeAgentAsk({ requestId, answer })
        if (generation !== workspaceGeneration.current) return response
        if (response.noteSyncWarning) flash('error', response.noteSyncWarning)
        if (currentVideoId.current === videoId) setKnowledge((items) => [response.item, ...items.filter((item) => item.id !== response.item.id)])
        await refreshVideos()
        return response
      }
    }
  }

  const updateKnowledge = async (input: UpdateVideoKnowledgeInput): Promise<void> => {
    const generation = workspaceGeneration.current
    const sequence = (recordSaveSequence.current.get(input.id) ?? 0) + 1
    recordSaveSequence.current.set(input.id, sequence)
    const updated = await window.knowex.video.updateKnowledge(input)
    if (generation !== workspaceGeneration.current || sequence !== recordSaveSequence.current.get(input.id)) return
    // Returning to a card can submit again while its unmounted predecessor waits.
    // Neither that receipt nor an older context read may undo the latest edit.
    contextSequence.current++
    setKnowledge((items) => items.map((item) => item.id === updated.id ? updated : item))
    // A save receipt owns only the text submitted with that request. Preserve
    // newer keystrokes even when the user switched away from the card meanwhile.
    if (input.userUnderstanding !== undefined) setRecordDrafts(drafts => {
      if (drafts[input.id] !== input.userUnderstanding) return drafts
      const next = { ...drafts }; delete next[input.id]; return next
    })
  }
  const setKnowledgeDraft = (id: string, value: string): void => setRecordDrafts(drafts => ({ ...drafts, [id]: value }))

  return {
    videos, current, playbackSessionId, timestampSeconds, setTimestampSeconds, roi, setRoi, capturedFrame, transcript, knowledge, recordDrafts, setKnowledgeDraft, busy, seekRequest, ocrText, setOcrText,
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
