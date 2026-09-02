/** PromptBuilder owns evidence serialization for document annotations and Video Ask without selecting providers. */
import type { AskAIInput, AskVideoInput } from '../../shared/contracts/ipc'
import { annotationKind, type VideoRecord } from '../../shared/domain/models'
import { formatTimestamp } from '../../shared/video/transcript'
import { LocalAssetStore } from '../assets/local-asset-store'
import { WorkspaceRepository } from '../storage/workspace-repository'
import type { AIImageInput, AIRequest } from './ai-types'

const SYSTEM_PROMPT = 'You are a research reading assistant. Analyze only the supplied annotation evidence and the user question. Distinguish source evidence from inference, preserve mathematical and scientific nuance, and answer in the language used by the user.'

export class PromptBuilder {
  constructor(
    private readonly repository: WorkspaceRepository,
    private readonly assets: LocalAssetStore
  ) {}

  async build(input: AskAIInput): Promise<AIRequest> {
    const region = await this.repository.getRegion(input.regionId)
    const kind = annotationKind(region)
    const evidenceText = kind === 'snapshot'
      ? `Reader note: ${input.annotationContext || region.note.annotation || '(none)'}`
      : `Evidence from the document annotation:\nSelected text: ${region.asset.selectedText || '(none)'}\nReader note: ${input.annotationContext || region.note.annotation || '(none)'}\nPage: ${region.asset.anchor.pageOrSlide}`
    const currentMessageText = kind === 'snapshot'
      ? `Reader note: ${input.annotationContext || region.note.annotation || '(none)'}\n\nCurrent question: ${input.question}`
      : `Evidence from the document annotation:\nSelected text: ${region.asset.selectedText || '(none)'}\nReader note: ${input.annotationContext || region.note.annotation || '(none)'}\nPage: ${region.asset.anchor.pageOrSlide}\n\nCurrent question: ${input.question}`
    const images: AIImageInput[] = []
    if (kind === 'snapshot' && input.includeRegionImage !== false) {
      images.push({ mimeType: 'image/png' as const, dataUrl: await this.assets.readDataUrl(region.asset) })
    }
    for (const dataUrl of input.imageDataUrls ?? []) {
      images.push({ mimeType: 'image/png' as const, dataUrl })
    }

    return {
      systemPrompt: SYSTEM_PROMPT,
      evidenceText,
      messages: [...input.history, { role: 'user', content: currentMessageText }],
      images
    }
  }

  async buildVideo(input: AskVideoInput, video: VideoRecord, imageAssetPath?: string): Promise<AIRequest> {
    const timestamp = formatTimestamp(input.timestampSeconds)
    const roiText = input.roi
      ? `ROI: x=${input.roi.x.toFixed(4)}, y=${input.roi.y.toFixed(4)}, width=${input.roi.width.toFixed(4)}, height=${input.roi.height.toFixed(4)}`
      : video.roi
        ? `ROI: x=${video.roi.x.toFixed(4)}, y=${video.roi.y.toFixed(4)}, width=${video.roi.width.toFixed(4)}, height=${video.roi.height.toFixed(4)}`
        : 'ROI: full frame or not specified'
    const imageText = imageAssetPath ? `Captured frame stored in workspace: ${imageAssetPath}` : 'Captured frame: not included'
    const evidenceText = [
      'Evidence from the video session:',
      `Video title: ${video.title ?? video.videoId}`,
      `Video ID: ${video.videoId}`,
      `Canonical URL: ${video.canonicalUrl}`,
      `Timestamp: ${timestamp} (${Math.floor(input.timestampSeconds)}s)`,
      roiText,
      imageText,
      '',
      'Transcript near timestamp:',
      input.transcriptText?.trim() || '(unavailable)',
      '',
      'OCR or visual text:',
      input.ocrText?.trim() || '(unavailable)'
    ].join('\n')
    const currentMessageText = `${evidenceText}\n\nCurrent question: ${input.question}`
    const images: AIImageInput[] = []
    if (input.includeImage && input.imageDataUrl) {
      images.push({ mimeType: 'image/png' as const, dataUrl: input.imageDataUrl })
    }

    return {
      systemPrompt: SYSTEM_PROMPT,
      evidenceText,
      messages: [...input.history, { role: 'user', content: currentMessageText }],
      images
    }
  }
}
