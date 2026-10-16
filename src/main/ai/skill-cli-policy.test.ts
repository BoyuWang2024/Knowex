/** Imported workflow text must never inherit host hooks, MCP or shell tools. */
import { expect, it } from 'vitest'
import { buildCodexExecArgs } from './codex-exec-protocol'
import { buildClaudeArgs } from './connectors/claude-code-cli-connector'
it('requires a verified isolated instruction mode and never silently downgrades', () => {
  expect(() => buildCodexExecArgs('Usage: codex exec [OPTIONS] --config', undefined, undefined, true)).toThrow(/instruction/i)
  const args = buildCodexExecArgs('Usage: codex exec [OPTIONS] --config --ignore-user-config --ignore-rules --sandbox read-only', undefined, undefined, true)
  expect(args).toContain('--ignore-user-config'); expect(args).toContain('features.shell_tool=false'); expect(args).toContain('features.multi_agent=false'); expect(args).toContain('mcp_servers={}'); expect(args).toContain('features.hooks=false')
  expect(() => buildClaudeArgs('Claude -p --output-format json', undefined, undefined, true)).toThrow(/instruction/i)
})
