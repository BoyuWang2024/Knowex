/** Real temporary conversion outputs with a synthetic execFile boundary.
 * Never runs LibreOffice: checks fresh output, failure preservation and queue
 * ownership independently from optional native conversion fidelity. */
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PresentationConverter } from './presentation-converter'

const processFixture = vi.hoisted(() => ({ run: vi.fn() }))
vi.mock('node:child_process', () => ({
  execFile: (executable: string, args: string[], options: unknown, callback: (error: unknown, stdout?: string) => void) => {
    void processFixture.run(executable, args, options).then(() => callback(null, ''), (error: unknown) => callback(error))
    return {}
  }
}))
const roots: string[] = []
afterEach(async () => { await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))) })
beforeEach(() => { processFixture.run.mockReset() })

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'knowex-presentation-')); roots.push(root)
  const output = join(root, 'output'); await mkdir(output)
  const source = join(root, 'deck.pptx'); await writeFile(source, Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('Synthetic presentation')]))
  const pdf = join(output, 'deck.pdf'); await writeFile(pdf, '%PDF-1.7\nprevious-good')
  return { output, source, pdf, converter: new PresentationConverter() }
}
function outputFile(args: string[]) { return join(args[args.indexOf('--outdir') + 1], `${basename(args[args.length - 1], '.pptx')}.pdf`) }

describe('PresentationConverter', () => {
  it('rejects plain text renamed as a presentation before LibreOffice can replace the cache', async () => {
    const { output, source, pdf, converter } = await fixture()
    await writeFile(source, 'invalid presentation')
    processFixture.run.mockImplementation(async (exe, args) => { if (exe !== 'where.exe') await writeFile(outputFile(args), '%PDF-1.7\ntext-import') })
    await expect(converter.convert(source, output)).rejects.toThrow(/presentation|演示文稿/)
    expect(await readFile(pdf, 'utf8')).toContain('previous-good')
    expect(processFixture.run).not.toHaveBeenCalled()
  })
  it('rejects a zero-exit conversion that produced no fresh PDF and keeps the previous copy', async () => {
    const { output, source, pdf, converter } = await fixture()
    processFixture.run.mockResolvedValue(undefined)
    await expect(converter.convert(source, output)).rejects.toThrow(/expected PDF/)
    expect(await readFile(pdf, 'utf8')).toContain('previous-good')
    expect(await readdir(output)).toEqual(['deck.pdf'])
  })

  it('rejects an invalid output without replacing the last readable PDF', async () => {
    const { output, source, pdf, converter } = await fixture()
    processFixture.run.mockImplementation(async (exe, args) => { if (exe !== 'where.exe') await writeFile(outputFile(args), 'not a PDF') })
    await expect(converter.convert(source, output)).rejects.toThrow(/PDF/)
    expect(await readFile(pdf, 'utf8')).toContain('previous-good')
    expect(await readdir(output)).toEqual(['deck.pdf'])
  })

  it('preserves the previous copy if LibreOffice fails after writing a partial file', async () => {
    const { output, source, pdf, converter } = await fixture()
    processFixture.run.mockImplementation(async (exe, args) => {
      if (exe === 'where.exe') return
      await writeFile(outputFile(args), '%PDF-partial')
      throw new Error('Synthetic conversion failure')
    })
    await expect(converter.convert(source, output)).rejects.toThrow(/could not convert/)
    expect(await readFile(pdf, 'utf8')).toContain('previous-good')
    expect(await readdir(output)).toEqual(['deck.pdf'])
  })

  it('serializes replacements across converter instances and publishes only fresh PDF bytes', async () => {
    const { output, source, pdf, converter } = await fixture()
    let active = 0, maximum = 0, sequence = 0
    processFixture.run.mockImplementation(async (exe, args) => {
      if (exe === 'where.exe') return
      active++; maximum = Math.max(maximum, active)
      const current = ++sequence
      await new Promise(resolve => setTimeout(resolve, 15))
      await writeFile(outputFile(args), `%PDF-1.7\nfresh-${current}`)
      active--
    })
    expect(await Promise.all([converter.convert(source, output), new PresentationConverter().convert(source, output)])).toEqual([pdf, pdf])
    expect(maximum).toBe(1)
    expect(await readFile(pdf, 'utf8')).toBe('%PDF-1.7\nfresh-2')
    expect(await readdir(output)).toEqual(['deck.pdf'])
    expect(await readFile(source, 'utf8')).toBe('PK\x03\x04Synthetic presentation')
  })
})
