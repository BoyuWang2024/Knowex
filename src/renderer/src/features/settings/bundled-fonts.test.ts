/** Verify redistributable offline font assets and packaging rules together; a
 * missing license or partial download must fail before an installer is shipped. */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('offline font bundle', () => {
  it('has intact TTF files, OFL notices, and an unpacked installation directory', () => {
    const root = resolve('src/renderer/public/fonts')
    const checksums = JSON.parse(readFileSync(resolve(root, 'checksums.json'), 'utf8').replace(/^\uFEFF/, '')) as Array<{ Name: string; Bytes: number; SHA256: string }>
    expect(checksums.filter((item) => item.Name.endsWith('.ttf'))).toHaveLength(3)
    for (const item of checksums) {
      const bytes = readFileSync(resolve(root, item.Name))
      expect(bytes.length).toBe(item.Bytes)
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(item.SHA256)
      if (item.Name.endsWith('.ttf')) expect(bytes.readUInt32BE(0)).toBe(0x00010000)
      else expect(bytes.toString('utf8')).toContain('SIL OPEN FONT LICENSE Version 1.1')
    }
    const pkg = JSON.parse(readFileSync(resolve('package.json'), 'utf8'))
    expect(pkg.build.asarUnpack).toContain('out/renderer/fonts/**/*')
  })
})
