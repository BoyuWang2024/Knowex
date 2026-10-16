/** Pins model/effort at the IPC and CLI boundaries: explicit choices may never
 * silently become CLI defaults, and old requests still omit all new fields. */
import { describe, expect, it } from 'vitest'
import { askAIInputSchema, saveAIConnectionInputSchema } from '../../shared/contracts/schemas/ai'
import { buildCodexExecArgs } from './codex-exec-protocol'
import { buildClaudeArgs } from './connectors/claude-code-cli-connector'

describe('inference choices', () => {
  it('preserves request choices and rejects unrecognized effort', () => {
    const input = { regionId: 'note', question: 'translate', history: [], inference: { connectionId: 'chosen', model: 'chosen-model', reasoningEffort: 'high' } }
    expect(askAIInputSchema.parse(input)).toEqual(input)
    expect(askAIInputSchema.safeParse({ ...input, inference: { reasoningEffort: 'invented' } }).success).toBe(false)
    expect(askAIInputSchema.parse({ regionId: 'note', question: 'translate', history: [] })).not.toHaveProperty('inference')
  })
  it('accepts an additive connection default without requiring new configuration', () => {
    const input = { provider: 'codex', transport: 'codex-cli', name: 'Codex', executablePath: 'C:\\Tools\\codex.exe', reasoningEffort: 'medium' }
    expect(saveAIConnectionInputSchema.safeParse(input).success).toBe(true)
  })
  it('passes Codex effort as one config argument without writing user configuration', () => {
    expect(buildCodexExecArgs('Usage: codex exec [OPTIONS] --model --config', 'test-model', 'high')).toEqual(['exec', '--model', 'test-model', '--config', 'model_reasoning_effort="high"'])
    expect(() => buildCodexExecArgs('Usage: codex exec [OPTIONS] --model', 'test-model', 'high')).toThrow(/reasoning|effort/i)
    expect(() => buildCodexExecArgs('Usage: codex exec [OPTIONS]', 'test-model')).toThrow(/model/i)
  })
  it('passes Claude effort only when the executable advertises support', () => {
    expect(buildClaudeArgs('Claude -p --output-format json --model --effort', 'sonnet', 'medium')).toEqual(['-p', '--output-format', 'json', '--model', 'sonnet', '--effort', 'medium'])
    expect(() => buildClaudeArgs('Claude -p --output-format json --model', 'sonnet', 'medium')).toThrow(/effort/i)
  })
})
