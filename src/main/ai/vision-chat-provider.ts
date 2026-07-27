import type { AskAIInput } from '../../shared/contracts/ipc'
import { LocalAssetStore } from '../assets/local-asset-store'
import { ConfigStore } from '../storage/config-store'
import { WorkspaceRepository } from '../storage/workspace-repository'
import { annotationKind } from '../../shared/domain/models'

interface OpenAIResponse {
  output_text?: string
  output?: Array<{
    type?: string
    content?: Array<{ type?: string; text?: string }>
  }>
  error?: { message?: string }
}

export interface VisionChatProvider {
  ask(input: AskAIInput): Promise<string>
}

export class OpenAIResponsesProvider implements VisionChatProvider {
  constructor(
    private readonly config: ConfigStore,
    private readonly repository: WorkspaceRepository,
    private readonly assets: LocalAssetStore
  ) {}

  async ask(input: AskAIInput): Promise<string> {
    const [credentials, region] = await Promise.all([
      this.config.getAICredentials(),
      this.repository.getRegion(input.regionId)
    ])
    const kind = annotationKind(region)
    const history = input.history.length ? `Earlier conversation:\n${input.history.map((message) => `${message.role}: ${message.content}`).join('\n\n')}\n\n` : ''
    const transcript = kind === 'snapshot'
      ? `${history}Reader note: ${input.annotationContext || region.note.annotation || '(none)'}\n\nCurrent question: ${input.question}`
      : `${history}Evidence from the document annotation:\nSelected text: ${region.asset.selectedText || '(none)'}\nReader note: ${input.annotationContext || region.note.annotation || '(none)'}\nPage: ${region.asset.anchor.pageOrSlide}\n\nCurrent question: ${input.question}`
    const content: Array<Record<string, string>> = [{ type: 'input_text', text: transcript }]
    if (kind === 'snapshot' && input.includeRegionImage !== false) content.push({ type: 'input_image', image_url: await this.assets.readDataUrl(region.asset), detail: 'high' })
    for (const imageUrl of input.imageDataUrls ?? []) content.push({ type: 'input_image', image_url: imageUrl, detail: 'high' })

    let response: Response
    try {
      response = await fetch(credentials.baseUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${credentials.apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: credentials.model,
          store: false,
          instructions: 'You are a research reading assistant. Analyze only the supplied annotation evidence and the user question. Distinguish source evidence from inference, preserve mathematical and scientific nuance, and answer in the language used by the user.',
          input: [{
            role: 'user',
            content
          }]
        }),
        signal: AbortSignal.timeout(90_000)
      })
    } catch (error) {
      throw new Error('The vision model request could not reach the configured endpoint.', { cause: error })
    }

    const body = await response.json().catch(() => ({})) as OpenAIResponse
    if (!response.ok) {
      throw new Error(body.error?.message || `The vision model returned HTTP ${response.status}.`)
    }
    const text = body.output_text || body.output
      ?.flatMap((item) => item.content ?? [])
      .find((item) => item.type === 'output_text')?.text
    if (!text?.trim()) throw new Error('The vision model returned no text answer.')
    return text.trim()
  }
}
