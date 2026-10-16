/** Portable instruction Skills: public metadata never grants filesystem or tool access. */
import type { AIInferenceOptions } from './ai-inference'
export interface SkillSummary {
  id: string
  name: string
  description: string
  license: string
  source: string
  digest: string
  builtin: boolean
  enabled: boolean
  runnable: boolean
  limitations: string[]
  installedAt?: string
}
export interface SkillDetail extends SkillSummary { body: string; references: Record<string, string> }
export interface SkillImportPreview { token: string; source: string; candidates: SkillSummary[]; expiresAt: string }
export interface LiteratureSource { title: string; authors: string; year?: number; doi: string; url: string; publisher: string; abstract?: string }
export interface LiteratureSearchResult { query: string; retrievedAt: string; provider: 'Crossref'; sources: LiteratureSource[] }
export interface SkillRunResult { runId: string; answer: string; skill: SkillSummary; completedAt: string; inference?: AIInferenceOptions }
