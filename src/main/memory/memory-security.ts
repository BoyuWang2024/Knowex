/** Memory Foundation module ported from the donor line; keep it independent from renderer, IPC, and AI wiring while Markdown remains canonical and PGLite remains derived. */
export type MemorySensitiveReason =
  | 'pem_block'
  | 'api_key'
  | 'bearer_token'
  | 'password_assignment'
  | 'cloud_key'
  | 'high_entropy'
  | 'oversized_source'

export interface MemorySensitiveFinding {
  reason: MemorySensitiveReason
}

export interface MemorySensitiveScanResult {
  sensitive: boolean
  findings: MemorySensitiveFinding[]
}

const MAX_EXTRACTION_SOURCE_BYTES = 64 * 1024

export function scanMemorySensitiveContent(text: string): MemorySensitiveScanResult {
  const findings: MemorySensitiveFinding[] = []
  if (Buffer.byteLength(text, 'utf8') > MAX_EXTRACTION_SOURCE_BYTES) findings.push({ reason: 'oversized_source' })
  if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(text)) findings.push({ reason: 'pem_block' })
  if (/\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/i.test(text)) findings.push({ reason: 'bearer_token' })
  if (/\b(password|passwd|pwd)\s*[:=]\s*\S{4,}/i.test(text)) findings.push({ reason: 'password_assignment' })
  if (/\b(sk-[A-Za-z0-9_-]{16,}|xox[baprs]-[A-Za-z0-9-]{16,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})\b/.test(text)) findings.push({ reason: 'cloud_key' })
  if (/\b(api[_-]?key|secret[_-]?key|access[_-]?token)\s*[:=]\s*["']?[A-Za-z0-9._~+/=-]{12,}/i.test(text)) findings.push({ reason: 'api_key' })
  if (/[A-Za-z0-9+/=_-]{48,}/.test(text)) findings.push({ reason: 'high_entropy' })
  return { sensitive: findings.length > 0, findings }
}
