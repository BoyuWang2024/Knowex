/** Legacy vision-chat adapter; unwraps the new AI result object for older internal callers while preserving AIService's trace-capable contract. */
import type { AskAIInput } from '../../shared/contracts/ipc'
import { AIService } from './ai-service'

export interface VisionChatProvider {
  ask(input: AskAIInput): Promise<string>
}

/**
 * Compatibility adapter for older imports. New code should depend on AIService.
 */
export class OpenAIResponsesProvider implements VisionChatProvider {
  constructor(private readonly service: AIService) {}

  async ask(input: AskAIInput): Promise<string> {
    const result = await this.service.ask(input)
    return result.answer
  }
}
