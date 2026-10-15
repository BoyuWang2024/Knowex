import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const source = readFileSync(resolve('src/renderer/src/features/video/VideoContextPanel.tsx'), 'utf8')

describe('VideoContextPanel streaming integration guardrails', () => {
  it('routes local transports through shared agent streaming while preserving legacy Video Ask', () => {
    expect(source).toContain('isLocalAgentStreamingTransport(aiTransport)')
    expect(source).toContain('startBufferedAgentStream')
    expect(source).toContain('onStartAgentAsk(prompt, history')
    expect(source).toContain('const answer = await onAsk(prompt, history')
  })

  it('keeps local agent and cloud cancellation routes separate without introducing a Video event channel', () => {
    expect(source).toContain('window.knowex.ai.agent.cancel')
    expect(source).not.toContain('video:agent-event')
    expect(source).toContain('window.knowex.video.cancel')
  })

  it('renders only normalized answer text and terminal error text, not thinking or tool payloads', () => {
    expect(source).toContain('onText: (delta)')
    expect(source).toContain('onCompleted: (output)')
    expect(source).not.toContain("event.type === 'thinking'")
    expect(source).not.toContain("event.type === 'tool-use'")
    expect(source).not.toContain("event.type === 'tool-result'")
    expect(source).not.toContain('dangerouslySetInnerHTML')
  })
})
