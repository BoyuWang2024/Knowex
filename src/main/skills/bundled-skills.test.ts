/** Distribution checks prevent shipping empty or unlicensed workflow placeholders. */
import { resolve } from 'node:path'
import { expect, it } from 'vitest'
import { readSkillFolder } from './skill-readers'
import { collectSkillPackages } from './skill-package'
it('ships seven runnable instruction skills with provenance and redistribution licenses', async () => {
  const packages = collectSkillPackages(await readSkillFolder(resolve('resources/skills')), 'bundled')
  expect(packages).toHaveLength(7)
  for (const pkg of packages) {
    expect(pkg.runnable).toBe(true)
    expect(pkg.body.length).toBeGreaterThan(300)
    expect(pkg.files['PROVENANCE.md']).toMatch(/Knowex|K-Dense/)
    expect(pkg.files['UPSTREAM-LICENSE.txt']).toMatch(/Permission is hereby granted/)
  }
})
