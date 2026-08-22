/** Stage 5 renderer integration guardrails; keeps product convergence additive instead of replacing the 0.7 shell. */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const appSource = readFileSync(resolve('src/renderer/src/app/App.tsx'), 'utf8')

describe('App product convergence surface', () => {
  it('keeps Memory as a global surface while content mode remains Documents or Video only', () => {
    expect(appSource).toContain("type ContentMode = 'documents' | 'video'")
    expect(appSource).toContain('MemoryCenterDialog')
    expect(appSource).toContain("setMemoryOpen(true)")
    expect(appSource).not.toContain("type ContentMode = 'documents' | 'video' | 'memory'")
  })

  it('preserves the 0.7 research and document paths while adding video panels', () => {
    expect(appSource).toContain('ActionMenu')
    expect(appSource).toContain('ExaResearchDialog')
    expect(appSource).toContain('LibraryPanel')
    expect(appSource).toContain('RegionPanel')
    expect(appSource).toContain('PdfReader')
    expect(appSource).toContain('VideoLibraryPanel')
    expect(appSource).toContain('VideoViewer')
    expect(appSource).toContain('VideoContextPanel')
  })
})
