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
    expect(appSource.indexOf('<MemoryCenterDialog')).toBeGreaterThan(appSource.indexOf('<ResizableLayout'))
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

  it('keeps document evidence scoped to Documents mode when opening global Exa research', () => {
    expect(appSource).toContain("const exaInitialContext = contentMode === 'documents' ? activeRegion?.asset.selectedText : undefined")
    expect(appSource).toContain("const exaInitialInstruction = contentMode === 'documents' ? activeRegion?.note.title || activeRegion?.note.annotation : undefined")
  })

  it('switches Zotero document-opening flows back to Documents mode from Video mode', () => {
    expect(appSource).toContain('const showZoteroInDocuments = (): void =>')
    expect(appSource).toContain("if (command === 'open-zotero') showZoteroInDocuments()")
    expect(appSource).toContain('onSelect: showZoteroInDocuments')
    expect(appSource).toContain("onConfirm={(options) => { setContentMode('documents'); void zotero.open(options) }}")
    expect(appSource).toContain("onOpen={(attachment) => { setContentMode('documents'); void zotero.prepare(attachment) }}")
  })
})
