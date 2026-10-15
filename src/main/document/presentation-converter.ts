/** Converts a presentation for DocumentService using the optional local LibreOffice.
 * A zero exit alone is not success: publish only a fresh PDF header in an owned
 * staging directory, serialize cache replacement, and retain old output on failure. */
import { access, mkdir, mkdtemp, open, rename, rm } from 'node:fs/promises'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { serializeFileOperation } from '../storage/file-operation-queue'

const execFileAsync = promisify(execFile)

export class PresentationConverter {
  async convert(sourcePath: string, outputDirectory: string): Promise<string> {
    const executable = await this.findLibreOffice()
    const outputRoot = resolve(outputDirectory)
    const filename = `${basename(sourcePath, extname(sourcePath))}.pdf`
    const outputPath = join(outputRoot, filename)
    return serializeFileOperation(outputPath, async () => {
      await mkdir(outputRoot, { recursive: true })
      const staging = await mkdtemp(join(outputRoot, '.conversion-'))
      try {
        try {
          await execFileAsync(executable, [
            '--headless', '--convert-to', 'pdf', '--outdir', staging, sourcePath
          ], { timeout: 120_000, windowsHide: true })
        } catch (error) {
          throw new Error('LibreOffice could not convert this presentation to PDF.', { cause: error })
        }
        const convertedPath = join(staging, filename)
        try {
          const handle = await open(convertedPath, 'r')
          try {
            const header = Buffer.alloc(5)
            const { bytesRead } = await handle.read(header, 0, header.length, 0)
            if (bytesRead !== header.length || header.toString('ascii') !== '%PDF-') throw new Error('Invalid PDF header.')
          } finally { await handle.close() }
        } catch (error) {
          throw new Error('LibreOffice finished without producing the expected PDF.', { cause: error })
        }
        // The last readable copy is untouched until a fresh file is present.
        await rename(convertedPath, outputPath)
        return outputPath
      } finally {
        // Only clean our fresh child directory. Cleanup must not hide the
        // conversion error or turn a successfully published copy into failure.
        if (dirname(resolve(staging)) === outputRoot) await rm(staging, { recursive: true, force: true }).catch(() => undefined)
      }
    })
  }

  private async findLibreOffice(): Promise<string> {
    const candidates = [
      'soffice.exe',
      'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
      'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe'
    ]

    for (const candidate of candidates) {
      if (candidate === 'soffice.exe') {
        try {
          await execFileAsync('where.exe', ['soffice.exe'], { timeout: 5_000, windowsHide: true })
          return candidate
        } catch {
          continue
        }
      }
      try {
        await access(candidate)
        return candidate
      } catch {
        // Try the next conventional location.
      }
    }

    throw new Error('LibreOffice is required for PPT/PPTX import. Install it or add soffice.exe to PATH.')
  }
}
