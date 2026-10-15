/** Verifies Markdown note rendering and managed fence replacement for annotation projections. */
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { describe, expect, it } from 'vitest'
import { join, sep } from 'node:path'
import { afterEach } from 'vitest'
import type { DocumentRecord, RegionRecord } from '../../shared/domain/models'
import type { WorkspaceRepository } from '../storage/workspace-repository'
import { MarkdownNoteService, documentNotePath, renderManagedRegions, replaceManagedRegionBlock } from './markdown-note-service'

const workspaces: string[] = []

afterEach(async () => {
  await Promise.all(workspaces.splice(0).map((path) => rm(path, { recursive: true, force: true })))
})

function document(): DocumentRecord {
  return {
    id: 'doc-1',
    title: 'Paper',
    kind: 'pdf',
    source: 'local',
    sourceName: 'paper.pdf',
    openedAt: '2026-07-16T00:00:00.000Z'
  }
}

function region(id: string): RegionRecord {
  return {
    asset: {
      id: `H-${id}`,
      kind: 'highlight',
      selectedText: 'Example quote',
      anchor: { documentId: 'doc-1', pageOrSlide: 2, rect: { x: 0.1, y: 0.2, width: 0.3, height: 0.04 }, zoomAtCapture: 1 },
      createdAt: '2026-07-16T00:00:00.000Z'
    },
    note: {
      id,
      assetId: `H-${id}`,
      title: 'Important',
      annotation: 'Keep this.',
      tags: [],
      conversation: [],
      createdAt: '2026-07-16T00:00:00.000Z',
      updatedAt: '2026-07-16T00:00:00.000Z'
    }
  }
}

describe('Markdown note renderer', () => {
  it('exports original and reading answers with recoverable branch metadata', () => {
    const record = region('traced')
    record.note.conversation = [{ id: 'a1', parentId: 'q1', role: 'assistant', content: '原始回答', readingContent: '## 阅读回答', status: 'complete', createdAt: record.note.createdAt, trace: { sourceId: 'H-traced', page: 2, evidence: '```原始依据', annotation: '当时的批注', noteUpdatedAt: record.note.updatedAt, imageCount: 0, historyIds: ['q0', 'a0'] } }]
    const markdown = renderManagedRegions([record])
    expect(markdown).toContain('原始回答')
    expect(markdown).toContain('## 阅读回答')
    const metadata = JSON.parse(markdown.match(/```json\n([^\n]+)\n```/)![1])
    expect(metadata.parentId).toBe('q1')
    expect(metadata.trace.evidence).toBe('```原始依据')
    expect(metadata.trace.historyIds).toEqual(['q0', 'a0'])
  })
  it('keeps portable relative image links and anchors', () => {
    const markdown = renderManagedRegions([{
      asset: {
        id: 'R-1',
        relativePath: 'assets/regions/2026-07-16/R-1.png',
        mimeType: 'image/png',
        anchor: { documentId: 'doc-1', pageOrSlide: 8, rect: { x: 0.1, y: 0.2, width: 0.3, height: 0.4 }, zoomAtCapture: 1 },
        createdAt: '2026-07-16T00:00:00.000Z'
      },
      note: {
        id: 'note-1', assetId: 'R-1', title: '实验图', annotation: '核对数据集。', tags: ['experiment'], conversation: [],
        createdAt: '2026-07-16T00:00:00.000Z', updatedAt: '2026-07-16T00:00:00.000Z'
      }
    }])
    expect(markdown).toContain('![实验图](../assets/regions/2026-07-16/R-1.png)')
    expect(markdown).toContain('第 8 页')
    expect(markdown).toContain('x=0.1000')
  })

  it('writes text highlights without inventing an image asset', () => {
    const markdown = renderManagedRegions([{
      asset: {
        id: 'H-1', kind: 'highlight', selectedText: 'saturating nonlinearities are much slower', color: 'yellow',
        rects: [{ x: 0.2, y: 0.3, width: 0.4, height: 0.03 }],
        anchor: { documentId: 'doc-1', pageOrSlide: 3, rect: { x: 0.2, y: 0.3, width: 0.4, height: 0.03 }, zoomAtCapture: 1 },
        createdAt: '2026-07-19T00:00:00.000Z'
      },
      note: {
        id: 'note-2', assetId: 'H-1', title: '', annotation: '关键结论', tags: ['result'], conversation: [],
        createdAt: '2026-07-19T00:00:00.000Z', updatedAt: '2026-07-19T00:00:00.000Z'
      }
    }])
    expect(markdown).toContain('类型：文字高亮')
    expect(markdown).toContain('> saturating nonlinearities are much slower')
    expect(markdown).not.toContain('![')
  })

  it('keeps underlines as text evidence', () => {
    const markdown = renderManagedRegions([{
      asset: {
        id: 'U-1', kind: 'underline', selectedText: 'No regularization of any kind was employed.', color: 'orange',
        rects: [{ x: 0.2, y: 0.3, width: 0.5, height: 0.03 }],
        anchor: { documentId: 'doc-1', pageOrSlide: 4, rect: { x: 0.2, y: 0.3, width: 0.5, height: 0.03 }, zoomAtCapture: 1 },
        createdAt: '2026-07-19T00:00:00.000Z'
      },
      note: {
        id: 'note-3', assetId: 'U-1', title: '', annotation: '', tags: [], conversation: [],
        createdAt: '2026-07-19T00:00:00.000Z', updatedAt: '2026-07-19T00:00:00.000Z'
      }
    }])
    expect(markdown).toContain('类型：文字下划线')
    expect(markdown).toContain('> No regularization of any kind was employed.')
    expect(markdown).toContain('颜色：orange')
  })

  it('places Zotero notes under their collection hierarchy', () => {
    expect(documentNotePath('C:\\Workspace', {
      id: 'doc-1', title: 'Paper', kind: 'pdf', source: 'zotero', sourceName: 'paper.pdf', collectionPath: ['Research', 'Vision:2026'], openedAt: ''
    })).toContain(`notes${sep}Zotero${sep}Research${sep}Vision_2026${sep}doc-1.md`)
  })

  it('replaces only the Region fence while preserving Memory facts and user text', async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'knowex-markdown-note-'))
    workspaces.push(workspace)
    const doc = document()
    const notePath = documentNotePath(workspace, doc)
    await mkdir(join(workspace, 'notes'), { recursive: true })
    await writeFile(notePath, [
      '# Paper',
      '',
      'User introduction.',
      '',
      '<!-- KNOWEX:MEMORY:FACTS:START v=1 -->',
      '| id | claim |',
      '|---|---|',
      '| mem_123e4567-e89b-12d3-a456-426614174000 | Keep me |',
      '<!-- KNOWEX:MEMORY:FACTS:END -->',
      '',
      '<!-- KNOWEX:REGIONS:START -->',
      'old managed regions',
      '<!-- KNOWEX:REGIONS:END -->',
      '',
      'User tail.'
    ].join('\n'), 'utf8')
    const repository = {
      ensureWorkspace: async () => workspace
    } as unknown as WorkspaceRepository
    const notes = new MarkdownNoteService(repository)

    await notes.sync(doc, [region('note-memory')])
    const updated = await readFile(notePath, 'utf8')
    expect(updated).toContain('User introduction.')
    expect(updated).toContain('<!-- KNOWEX:MEMORY:FACTS:START v=1 -->')
    expect(updated).toContain('| mem_123e4567-e89b-12d3-a456-426614174000 | Keep me |')
    expect(updated).not.toContain('old managed regions')
    expect(updated).toContain('Example quote')
    expect(updated).toContain('User tail.')
  })

  it('has a pure Region fence replacement helper', () => {
    const replaced = replaceManagedRegionBlock('before\n<!-- KNOWEX:REGIONS:START -->\nold\n<!-- KNOWEX:REGIONS:END -->\nafter', 'new\n')
    expect(replaced).toBe('before\n<!-- KNOWEX:REGIONS:START -->\nnew\n<!-- KNOWEX:REGIONS:END -->\nafter')
  })
})
