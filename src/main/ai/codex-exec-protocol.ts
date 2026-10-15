/** Shared Codex exec protocol for the legacy adapter and current agent backend.
 * Plain exec stdout is the final answer, including user-requested JSON, never
 * a JSON transport envelope. Optional flags must be advertised by local help. */
import { AIError } from './ai-errors'
import { stripAnsi } from './secure-process-runner'

export function buildCodexExecArgs(help: string, model?: string): string[] {
  if (!/\busage:\s*codex\s+exec\b/i.test(help) && !/\bcodex\s+exec\s+\[options\]/i.test(help)) {
    throw new AIError('LOCAL_TOOL_VERSION_UNSUPPORTED', 'This Codex CLI version does not expose a verified non-interactive exec command.')
  }
  const args = ['exec']
  if (/--skip-git-repo-check\b/.test(help)) args.push('--skip-git-repo-check')
  if (/--sandbox\b/.test(help) && /\bread-only\b/.test(help)) args.push('--sandbox', 'read-only')
  if (/--ephemeral\b/.test(help)) args.push('--ephemeral')
  if (model && /--model\b/.test(help)) args.push('--model', model)
  return args
}

export function parseCodexOutput(output: string): string {
  return stripAnsi(output).trim()
}
