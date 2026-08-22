/** Regression coverage for the Stage 1 Memory Foundation donor port and its canonical Markdown invariants. */
import { describe, expect, it } from 'vitest'
import { scanMemorySensitiveContent } from './memory-security'

describe('Memory sensitive content filter', () => {
  it.each([
    ['pem_block', '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----'],
    ['api_key', 'api_key = "abc1234567890SECRET"'],
    ['bearer_token', 'Authorization: Bearer abcdefghijklmnopqrstuvwxyz123456'],
    ['password_assignment', 'password = correct-horse-battery-staple'],
    ['cloud_key', 'AWS key AKIA1234567890ABCDEF'],
    ['high_entropy', 'token abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789']
  ])('rejects %s without echoing the secret', (reason, text) => {
    const result = scanMemorySensitiveContent(text)

    expect(result.findings.map((finding) => finding.reason)).toContain(reason)
    expect(JSON.stringify(result.findings)).not.toContain('correct-horse')
    expect(JSON.stringify(result.findings)).not.toContain('abcdefghijklmnopqrstuvwxyz')
  })

  it('rejects over-64KiB source text before provider resolution', () => {
    expect(scanMemorySensitiveContent('x'.repeat(65 * 1024)).findings).toContainEqual({ reason: 'oversized_source' })
  })
})
