/** Renderer composition guardrails retain global Memory and both content modes.
 * Actual four-menu commands/layout are exercised in navigation.e2e.mjs. */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const appSource = readFileSync(resolve('src/renderer/src/app/App.tsx'), 'utf8')
const regionPanelSource = readFileSync(resolve('src/renderer/src/features/annotations/RegionPanel.tsx'), 'utf8')
const rememberDialogSource = readFileSync(resolve('src/renderer/src/features/memory/RememberDialog.tsx'), 'utf8')

describe('App product convergence surface', () => {
  it('keeps Memory as a global surface while content mode remains Documents or Video only', () => {
    expect(appSource).toContain("type ContentMode = 'documents' | 'video'")
    expect(appSource).toContain('MemoryCenterDialog')
    expect(appSource).toContain("setMemoryOpen(true)")
    expect(appSource).toContain('<ResearchWorkspace')
    expect(appSource.indexOf('<MemoryCenterDialog')).toBeGreaterThan(appSource.indexOf('<ResearchWorkspace'))
    expect(appSource).not.toContain("type ContentMode = 'documents' | 'video' | 'memory'")
  })

  it('preserves the 0.7 research and document paths while adding video panels', () => {
    expect(appSource).toContain('ApplicationMenu')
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
    expect(appSource).toContain('onOpenZotero={showZoteroInDocuments}')
    expect(appSource).toContain("onConfirm={(options) => { setContentMode('documents'); void zotero.open(options) }}")
    expect(appSource).toContain("onOpen={(attachment) => { setContentMode('documents'); void zotero.prepare(attachment) }}")
  })

  it('preserves the donor Evidence to Remember action on selected annotations', () => {
    expect(regionPanelSource).toContain('RememberDialog')
    expect(regionPanelSource).toContain('memoryText.rememberThis')
    expect(regionPanelSource).toContain('disabled={busy || !memoryEnabled}')
    expect(regionPanelSource).toContain('documentId={active.asset.anchor.documentId}')
    expect(regionPanelSource).toContain('regionId={active.note.id}')
    expect(appSource).toContain('memoryEnabled={memory.settings.enabled}')
    expect(appSource).toContain('onMemoryChanged={() => void memory.refresh()}')
    expect(appSource).toContain('onMemoryError={showError}')
    expect(rememberDialogSource).toContain('window.knowex.memory.remember')
    expect(rememberDialogSource).not.toContain('id:')
    expect(rememberDialogSource).not.toContain('provenance:')
  })
})
