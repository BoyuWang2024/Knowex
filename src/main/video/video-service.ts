/** Video orchestration owns records and evidence across online/local players; only
 * main-process pickers may register local paths. Writes and evidence reads pin
 * their original workspace, and legacy YouTube identities remain stable. */
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { WebContents } from 'electron'
import type { SaveVideoConversationInput, AskVideoInput, CaptureVideoFrameInput, CompleteVideoAgentAskInput, ImportTranscriptInput, OpenVideoInput, UpdateVideoKnowledgeInput, UpdateVideoPositionInput, VideoAgentAskInput } from '../../shared/contracts/ipc'
import type { AskVideoResult, CapturedFrame, TranscriptSegment, VideoKnowledgeItem, VideoRecord } from '../../shared/domain/models'
import type { MemoryUseTrace } from '../../shared/domain/memory'
import { clampNormalizedRect, normalizedToPixels } from '../../shared/video/capture-geometry'
import { formatTimestamp, formatTranscriptWindow, selectTranscriptWindow } from '../../shared/video/transcript'
import { normalizeVideoUrl, videoTimestampUrl } from '../../shared/video/video-source'
import { LOCAL_VIDEO_TYPES } from './local-video-stream'
import type { AIService, PreparedAIAsk } from '../ai/ai-service'
import { WorkspaceRepository } from '../storage/workspace-repository'
import { AtomicMarkdownEditor } from '../memory/atomic-markdown-editor'
import { MemoryWriteCoordinator } from '../memory/memory-write-coordinator'
import { replaceManagedMarkdown } from '../notes/managed-markdown'

const VIDEO_NOTE_START = '<!-- KNOWEX:VIDEO:START -->'
const VIDEO_NOTE_END = '<!-- KNOWEX:VIDEO:END -->'
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const VIDEO_AGENT_COMPLETION_TTL_MS = 10 * 60 * 1000

export interface PreparedVideoAgentAsk extends PreparedAIAsk {
  workspacePath: string
  video: VideoRecord
  input: VideoAgentAskInput
  transcriptText: string
}

interface PendingVideoAgentAsk {
  snapshot: PreparedVideoAgentAsk
  ownerWebContentsId: number
  output?: string
  timeout?: NodeJS.Timeout
}

export class VideoService {
  private readonly pendingAgentAsks = new Map<string, PendingVideoAgentAsk>()

  constructor(
    private readonly repository: WorkspaceRepository,
    private readonly ai: AIService
  ) {}

  async open(input: OpenVideoInput): Promise<VideoRecord> {
    const normalized = normalizeVideoUrl(input.url)
    if (!normalized) throw new Error('请输入完整的 Bilibili 或 YouTube HTTPS 视频链接；本地文件请使用“打开本地视频”。 / Use a full Bilibili or YouTube HTTPS video link, or Open local video.')
    const workspacePath = await this.repository.ensureWorkspace()
    const now = new Date().toISOString()
    const record = await this.repository.editVideo(normalized.videoId, existing => ({
      ...existing,
      id: existing?.id ?? `video-${normalized.videoId}`,
      platform: normalized.platform,
      videoId: normalized.videoId,
      title: input.title?.trim() || existing?.title || `${normalized.platform === 'bilibili' ? 'Bilibili' : 'YouTube'} ${normalized.videoId}`,
      sourceUrl: normalized.originalUrl,
      canonicalUrl: normalized.canonicalUrl,
      playlistId: normalized.playlistId,
      playlistIndex: normalized.playlistIndex,
      lastPositionSeconds: normalized.hasStartTime ? normalized.startTimeSeconds : existing?.lastPositionSeconds ?? 0,
      roi: existing?.roi,
      conversation: existing?.conversation,
      createdAt: existing?.createdAt ?? now,
      openedAt: now
    }), workspacePath)
    await this.syncVideoNote(record.videoId, workspacePath)
    return record
  }

  /** Called with an OS-picked path, never a renderer-supplied path. Files stay in place. */
  async openLocal(pickedPath: string, expectedWorkspacePath?: string): Promise<VideoRecord> {
    const workspacePath = await this.repository.ensureWorkspace()
    if (expectedWorkspacePath && workspacePath !== expectedWorkspacePath) throw new Error('Workspace changed while choosing the video. Open it again in the intended workspace. / 选择视频期间工作区已切换，请在目标工作区重新打开。')
    const path = await realpath(pickedPath)
    if (!LOCAL_VIDEO_TYPES[extname(path).toLowerCase()] || !(await stat(path)).isFile()) throw new Error('请选择 MP4、WebM、OGV、MOV、M4V 或 MKV 视频文件。 / Choose a video file.')
    const identity = process.platform === 'win32' ? path.toLowerCase() : path
    const videoId = `local-${createHash('sha256').update(identity).digest('hex').slice(0, 32)}`
    const now = new Date().toISOString()
    const record = await this.repository.editVideo(videoId, existing => ({ ...existing, id: existing?.id ?? `video-${videoId}`, platform: 'local', videoId, title: existing?.title ?? basename(path), localPath: path, sourceUrl: `knowex-media://video/${videoId}`, canonicalUrl: `knowex-media://video/${videoId}`, lastPositionSeconds: existing?.lastPositionSeconds ?? 0, createdAt: existing?.createdAt ?? now, openedAt: now }), workspacePath)
    await this.syncVideoNote(videoId, workspacePath)
    return record
  }

  async localVideoPath(videoId: string): Promise<string> {
    const record = await this.repository.getVideo(videoId)
    if (record.platform !== 'local' || !record.localPath) throw new Error('Local video is not registered.')
    return record.localPath
  }

  async openRecent(videoId: string): Promise<VideoRecord> {
    const workspacePath = await this.repository.ensureWorkspace()
    const record = await this.repository.getVideo(videoId, workspacePath)
    if (record.platform === 'local') {
      try { if (!record.localPath || !(await stat(record.localPath)).isFile()) throw new Error('Missing file') } catch { throw new Error('本地视频已移动或删除，请重新打开文件。 / Local video is missing. Open the file again.') }
    }
    const updated = await this.repository.editVideo(videoId, current => {
      if (!current) throw new Error('Video is not present in this workspace.')
      return { ...current, openedAt: new Date().toISOString() }
    }, workspacePath)
    await this.syncVideoNote(videoId, workspacePath)
    return updated
  }

  async saveConversation(input: SaveVideoConversationInput): Promise<void> {
    await this.repository.saveVideoConversation(input.videoId, input.conversation)
  }

  list(): Promise<VideoRecord[]> {
    return this.repository.listVideos()
  }

  async updatePosition(input: UpdateVideoPositionInput): Promise<VideoRecord> {
    const workspacePath = await this.repository.ensureWorkspace()
    return this.repository.editVideo(input.videoId, current => {
      if (!current) throw new Error('Video is not present in this workspace.')
      return {
        ...current,
        lastPositionSeconds: Math.max(0, Math.floor(input.lastPositionSeconds)),
        roi: input.clearRoi ? undefined : input.roi ? clampNormalizedRect(input.roi) : current.roi,
        openedAt: new Date().toISOString()
      }
    }, workspacePath)
  }

  async captureFrame(webContents: WebContents, input: CaptureVideoFrameInput): Promise<CapturedFrame> {
    await this.repository.getVideo(input.videoId)
    const timeoutMs = input.timeoutMs ?? 3000
    const image = await withTimeout(webContents.capturePage({
      x: Math.floor(input.bounds.x),
      y: Math.floor(input.bounds.y),
      width: Math.floor(input.bounds.width),
      height: Math.floor(input.bounds.height)
    }), timeoutMs)
    const cropped = input.roi ? image.crop(normalizedToPixels(input.roi, image.getSize().width, image.getSize().height)) : image
    const size = cropped.getSize()
    if (size.width <= 0 || size.height <= 0) throw new Error('Video frame capture returned an empty image.')
    return {
      id: `frame-${randomUUID()}`,
      width: size.width,
      height: size.height,
      mimeType: 'image/png',
      dataUrl: cropped.toDataURL(),
      source: 'video-frame',
      lifecycle: 'ready',
      capturedAt: new Date().toISOString(),
      roi: input.roi ? clampNormalizedRect(input.roi) : undefined
    }
  }

  async ask(input: AskVideoInput): Promise<AskVideoResult> {
    input = cloneVideoAgentAskInput(input)
    let evidence: { workspacePath: string; video: VideoRecord; transcriptText: string; input: AskVideoInput } | undefined
    let pendingAsset: { path: string; workspacePath: string } | undefined
    const cleanup = async (): Promise<void> => {
      const asset = pendingAsset
      pendingAsset = undefined
      if (asset) await this.deleteWorkspaceAsset(asset.path, asset.workspacePath).catch(() => undefined)
    }
    try {
      const result = await this.ai.askVideoWithPreparation(input, async signal => {
        const workspacePath = await this.repository.ensureWorkspace()
        signal.throwIfAborted()
        const video = await this.repository.getVideo(input.videoId, workspacePath)
        signal.throwIfAborted()
        const transcriptText = await this.resolveTranscriptText(video, input, workspacePath)
        await this.assertWorkspace(workspacePath)
        signal.throwIfAborted()
        try {
          if (input.includeImage && input.imageDataUrl) pendingAsset = { path: await this.saveVideoCapture(input.imageDataUrl, video.videoId, workspacePath), workspacePath }
          signal.throwIfAborted()
          evidence = { workspacePath, video, transcriptText, input: { ...input, transcriptText, imageDataUrl: input.includeImage ? input.imageDataUrl : undefined } }
          return { input: evidence.input, video, imageAssetPath: pendingAsset?.path }
        } catch (error) {
          // A write may finish after the outer request already rejected. The
          // preparation itself then removes its late file before settling.
          await cleanup()
          throw error
        }
      })
      if (!evidence) throw new Error('Video evidence preparation did not complete.')
      const { workspacePath, video, transcriptText, input: aiInput } = evidence
      await this.assertWorkspace(workspacePath)
      return await this.persistAskResult(video, aiInput, result.answer, transcriptText, pendingAsset?.path, result.memoryTrace, workspacePath)
    } catch (error) {
      await cleanup()
      throw error
    }
  }

  async prepareAgentAsk(input: VideoAgentAskInput): Promise<PreparedVideoAgentAsk> {
    input = cloneVideoAgentAskInput(input)
    const workspacePath = await this.repository.ensureWorkspace()
    const video = await this.repository.getVideo(input.videoId, workspacePath)
    const transcriptText = await this.resolveTranscriptText(video, input, workspacePath)
    const prepared = await this.ai.prepareVideoAsk({ ...input, transcriptText, imageDataUrl: input.includeImage ? input.imageDataUrl : undefined }, video)
    await this.assertWorkspace(workspacePath)
    return { ...prepared, workspacePath, video, input, transcriptText }
  }

  registerPendingAgentAsk(requestId: string, ownerWebContentsId: number, snapshot: PreparedVideoAgentAsk): void {
    this.discardAgentAsk(requestId)
    const timeout = setTimeout(() => this.discardAgentAsk(requestId), VIDEO_AGENT_COMPLETION_TTL_MS)
    timeout.unref?.()
    this.pendingAgentAsks.set(requestId, {
      snapshot: structuredClone(snapshot),
      ownerWebContentsId,
      timeout
    })
  }

  /** Called only by the host session manager after a delivered successful
   * terminal event. Renderer acknowledgements cannot supply canonical answers. */
  recordAgentCompletion(requestId: string, output: string): void {
    const pending = this.pendingAgentAsks.get(requestId)
    if (pending && pending.output === undefined) pending.output = output.trim()
  }

  discardAgentAsk(requestId: string): void {
    const pending = this.pendingAgentAsks.get(requestId)
    if (!pending) return
    if (pending.timeout) clearTimeout(pending.timeout)
    this.pendingAgentAsks.delete(requestId)
  }

  async completeAgentAsk(input: CompleteVideoAgentAskInput, ownerWebContentsId: number): Promise<AskVideoResult> {
    const pending = this.pendingAgentAsks.get(input.requestId)
    if (!pending) throw new Error('Video agent request is unknown, expired, cancelled, failed, or already finalized.')
    if (pending.ownerWebContentsId !== ownerWebContentsId) throw new Error('Video agent request does not belong to this renderer.')
    if (pending.output === undefined) throw new Error('The video agent request has not completed yet.')
    this.discardAgentAsk(input.requestId)
    if (!pending.output) throw new Error('The video agent returned an empty answer.')
    const { workspacePath, video, input: request, transcriptText, memoryTrace } = pending.snapshot
    await this.assertWorkspace(workspacePath)
    let imageAssetPath: string | undefined
    try {
      imageAssetPath = request.includeImage && request.imageDataUrl ? await this.saveVideoCapture(request.imageDataUrl, video.videoId, workspacePath) : undefined
      // Persist exactly the evidence sent to the agent, even when the user has
      // edited subtitles or player state while the external process was running.
      return await this.persistAskResult(video, request, pending.output, transcriptText, imageAssetPath, memoryTrace, workspacePath)
    } catch (error) {
      if (imageAssetPath) await this.deleteWorkspaceAsset(imageAssetPath, workspacePath).catch(() => undefined)
      throw error
    }
  }

  cancel(requestId: string): { cancelled: boolean } {
    return this.ai.cancel(requestId)
  }

  listKnowledge(videoId: string): Promise<VideoKnowledgeItem[]> {
    return this.repository.listVideoKnowledge(videoId)
  }

  async updateKnowledge(input: UpdateVideoKnowledgeInput): Promise<VideoKnowledgeItem> {
    const workspacePath = await this.repository.ensureWorkspace()
    const updated = await this.repository.updateVideoKnowledge(input.id, current => ({
      ...current,
      userUnderstanding: input.userUnderstanding?.trim() ?? current.userUnderstanding,
      status: input.status ?? current.status,
      important: input.important ?? current.important,
      updatedAt: new Date().toISOString()
    }), workspacePath)
    // Once committed, finish this record's projection at its original root even
    // if the user selects another workspace while the Markdown lock is pending.
    await this.syncVideoNote(updated.videoId, workspacePath)
    return updated
  }

  async importTranscript(input: ImportTranscriptInput): Promise<number> {
    const workspacePath = await this.repository.ensureWorkspace()
    const segments: TranscriptSegment[] = input.segments
      .map((segment) => ({
        videoId: input.videoId,
        startTimeSeconds: Math.floor(segment.startTimeSeconds),
        endTimeSeconds: Math.max(Math.floor(segment.endTimeSeconds), Math.floor(segment.startTimeSeconds)),
        text: segment.text.trim(),
        source: segment.source
      }))
      .filter((segment) => segment.text.length > 0)
    await this.repository.upsertTranscriptSegments(input.videoId, segments, workspacePath)
    return segments.length
  }

  async transcriptWindow(videoId: string, timestampSeconds: number): Promise<TranscriptSegment[]> {
    return selectTranscriptWindow(await this.repository.listTranscriptSegments(videoId), timestampSeconds)
  }

  private async saveVideoCapture(dataUrl: string, videoId: string, workspacePath: string): Promise<string> {
    const match = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl)
    if (!match) throw new Error('Video capture evidence must be a PNG data URL.')
    const bytes = Buffer.from(match[1], 'base64')
    if (bytes.length < 24 || bytes.length > 25 * 1024 * 1024 || !bytes.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
      throw new Error('Video capture evidence is empty, not a PNG, or exceeds the 25 MB limit.')
    }
    const date = new Date().toISOString().slice(0, 10)
    const id = `VC-${date.replaceAll('-', '')}-${randomUUID().slice(0, 8)}`
    const relativePath = `assets/video-captures/${videoId}/${date}/${id}.png`
    const absolutePath = resolve(workspacePath, ...relativePath.split('/'))
    const temporaryPath = resolve(workspacePath, '.knowex', 'tmp', `${id}.png`)
    await mkdir(dirname(absolutePath), { recursive: true })
    await mkdir(dirname(temporaryPath), { recursive: true })
    try {
      await writeFile(temporaryPath, bytes, { flag: 'wx' })
      await rename(temporaryPath, absolutePath)
    } catch (error) {
      await rm(temporaryPath, { force: true }).catch(() => undefined)
      throw error
    }
    return relativePath
  }

  private async resolveTranscriptText(video: VideoRecord, input: Pick<AskVideoInput, 'transcriptText' | 'timestampSeconds'>, workspacePath: string): Promise<string> {
    return input.transcriptText?.trim() || formatTranscriptWindow(selectTranscriptWindow(
      await this.repository.listTranscriptSegments(video.videoId, workspacePath),
      input.timestampSeconds
    ))
  }

  private async persistAskResult(
    video: VideoRecord,
    input: Pick<AskVideoInput, 'timestampSeconds' | 'question' | 'ocrText' | 'roi'>,
    answer: string,
    transcriptText: string,
    imageAssetPath?: string,
    memoryTrace?: MemoryUseTrace,
    workspacePath?: string
  ): Promise<AskVideoResult> {
    const now = new Date().toISOString()
    const item: VideoKnowledgeItem = {
      id: `vk-${randomUUID()}`,
      videoId: video.videoId,
      timestampSeconds: Math.floor(input.timestampSeconds),
      question: input.question.trim(),
      answer,
      transcript: transcriptText || undefined,
      ocrText: input.ocrText?.trim() || undefined,
      imageAssetPath,
      roi: input.roi ? clampNormalizedRect(input.roi) : video.roi,
      status: 'unresolved',
      important: false,
      createdAt: now,
      updatedAt: now
    }
    await this.repository.addVideoKnowledge(item, workspacePath)
    try {
      await this.syncVideoNote(video.videoId, workspacePath)
      return { answer, item, memoryTrace }
    } catch {
      // The canonical index already owns the image. Never roll it back just
      // because the Markdown projection is temporarily locked or unwritable.
      return { answer, item, memoryTrace, noteSyncWarning: '回答和图片已保存在工作区，但 Markdown 同步失败。请解除文件占用后重新打开视频重试。 / Answer and image saved; Markdown sync failed. Reopen the video after unlocking the note to retry.' }
    }
  }

  private async assertWorkspace(path: string): Promise<void> {
    if (await this.repository.ensureWorkspace() !== path) throw new Error('The workspace changed while the request was running. Reopen the original workspace and retry.')
  }

  private async deleteWorkspaceAsset(relativePath: string, workspacePath: string): Promise<void> {
    if (isAbsolute(relativePath)) throw new Error('Workspace assets must use relative paths.')
    const absolutePath = resolve(workspacePath, relativePath)
    const fromWorkspace = relative(workspacePath, absolutePath)
    if (isAbsolute(fromWorkspace) || fromWorkspace.startsWith(`..${sep}`) || fromWorkspace === '..') {
      throw new Error('Video asset path escapes the selected workspace.')
    }
    await rm(absolutePath, { force: true })
  }

  private async syncVideoNote(videoId: string, pinnedPath?: string): Promise<void> {
    const workspacePath = await this.repository.ensureWorkspace(pinnedPath)
    const notePath = join(workspacePath, 'notes', 'videos', `${videoId}.md`)
    const editor = new AtomicMarkdownEditor(new MemoryWriteCoordinator({ root: workspacePath }))
    await editor.update({
      root: workspacePath, targetPath: notePath,
      transform: async existing => {
        // Read latest committed records inside the write lock so overlapping
        // answers never project an older snapshot over a newer note.
        const index = await this.repository.readIndex(workspacePath)
        const video = index.videos.find(video => video.videoId === videoId)
        if (!video) throw new Error('Video is not present in this workspace.')
        const items = index.videoKnowledgeItems.filter(item => item.videoId === videoId).sort((a, b) => a.timestampSeconds - b.timestampSeconds || a.createdAt.localeCompare(b.createdAt))
        const managed = renderVideoKnowledge(video, items, assetPath => relative(dirname(notePath), join(workspacePath, ...assetPath.split('/'))).replaceAll('\\', '/'))
        const initial = `${renderVideoFrontmatter(video)}\n# ${video.title ?? video.videoId}\n\nSource: ${video.canonicalUrl}\nVideo ID: ${video.videoId}\n\n${VIDEO_NOTE_START}\n${VIDEO_NOTE_END}\n\n## 我的笔记\n\n`
        return replaceManagedMarkdown(existing || initial, managed, VIDEO_NOTE_START, VIDEO_NOTE_END)
      }
    })
  }
}

function cloneVideoAgentAskInput(input: VideoAgentAskInput): VideoAgentAskInput {
  return {
    ...input,
    roi: input.roi ? { ...input.roi } : undefined,
    history: input.history.map((message) => ({ ...message }))
  }
}

function renderVideoKnowledge(video: VideoRecord, items: VideoKnowledgeItem[], assetHref: (path: string) => string): string {
  if (!items.length) return '_No video records yet._\n'
  return `${items.map((item) => {
    const image = item.imageAssetPath ? `\n![Video evidence](${assetHref(item.imageAssetPath)})\n` : ''
    return `## ${formatTimestamp(item.timestampSeconds)}\n\n` +
      `- Record ID: \`${item.id}\`\n` +
      `- Video: [${video.videoId}](${videoTimestampUrl(video, item.timestampSeconds)})\n` +
      `- Status: ${item.status}\n` +
      `- Important: ${item.important ? 'yes' : 'no'}\n\n` +
      `### Question\n\n${item.question ?? '(none)'}\n\n` +
      `### AI Answer\n\n${item.answer ?? '(none)'}\n\n` +
      `### My Understanding\n\n${item.userUnderstanding ?? '(none)'}\n\n` +
      `### Evidence\n\nTranscript:\n\n${item.transcript ?? '(unavailable)'}\n\nOCR:\n\n${item.ocrText ?? '(unavailable)'}\n${image}`
  }).join('\n---\n\n')}\n`
}

function renderVideoFrontmatter(video: VideoRecord): string {
  return `---\nknowex_video_id: "${video.videoId}"\nsource: "video"\nplatform: "${video.platform}"\nsource_url: "${escapeYaml(video.canonicalUrl)}"\n---\n`
}

function escapeYaml(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('\n', ' ')
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Video frame capture timed out.')), timeoutMs)
    promise.then((value) => {
      clearTimeout(timer)
      resolve(value)
    }, (error) => {
      clearTimeout(timer)
      reject(error)
    })
  })
}
