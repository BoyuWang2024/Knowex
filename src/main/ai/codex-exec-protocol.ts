/** Shared Codex exec protocol for the legacy adapter and current agent backend.
 * Plain exec stdout is the final answer, including user-requested JSON, never
 * a JSON transport envelope. Optional flags must be advertised by local help. */
import { AIError } from './ai-errors'
import { stripAnsi } from './secure-process-runner'
import type { AIReasoningEffort } from '../../shared/domain/ai-inference'
import { explicitReasoningEffort } from './inference-options'

export function buildCodexExecArgs(help: string, model?: string, reasoningEffort?: AIReasoningEffort, instructionOnly = false): string[] {
  if (!/\busage:\s*codex\s+exec\b/i.test(help) && !/\bcodex\s+exec\s+\[options\]/i.test(help)) {
    throw new AIError('LOCAL_TOOL_VERSION_UNSUPPORTED', 'This Codex CLI version does not expose a verified non-interactive exec command.')
  }
  const args = ['exec']
  if (/--skip-git-repo-check\b/.test(help)) args.push('--skip-git-repo-check')
  if (/--sandbox\b/.test(help) && /\bread-only\b/.test(help)) args.push('--sandbox', 'read-only')
  if (/--ephemeral\b/.test(help)) args.push('--ephemeral')
  if (instructionOnly) {
    if (!['--config', '--ignore-user-config', '--ignore-rules', '--sandbox', 'read-only'].every(flag => help.includes(flag))) throw new AIError('LOCAL_TOOL_VERSION_UNSUPPORTED', 'This Codex CLI cannot provide isolated instruction mode. Update Codex to run Skills.')
    // Per-process overrides retain login but exclude host hooks, plugins, MCP,
    // shell, browsers and delegation. They never rewrite the user's config.
    args.push('--ignore-user-config', '--ignore-rules')
    const disabled = ['shell_tool', 'unified_exec', 'multi_agent', 'multi_agent_v2', 'apps', 'plugins', 'hooks', 'code_mode', 'code_mode_host', 'browser_use', 'browser_use_external', 'computer_use', 'view_image', 'image_generation', 'in_app_browser', 'skill_search', 'skill_mcp_dependency_install', 'workspace_dependencies', 'goals', 'tool_suggest']
    for (const feature of disabled) args.push('--config', `features.${feature}=false`)
    args.push('--config', 'features.skip_host_skill_discovery=true', '--config', 'skills.include_instructions=false', '--config', 'web_search="disabled"', '--config', 'mcp_servers={}', '--config', 'approval_policy="never"')
  }
  if (model) {
    if (!/--model\b/.test(help)) throw new AIError('LOCAL_TOOL_VERSION_UNSUPPORTED', 'This Codex CLI cannot accept the selected model.')
    args.push('--model', model)
  }
  const effort = explicitReasoningEffort(reasoningEffort)
  if (effort) {
    if (!/--config\b/.test(help)) throw new AIError('LOCAL_TOOL_VERSION_UNSUPPORTED', 'This Codex CLI cannot set reasoning effort; update it or choose default.')
    args.push('--config', `model_reasoning_effort="${effort}"`)
  }
  return args
}

export function parseCodexOutput(output: string): string {
  return stripAnsi(output).trim()
}
