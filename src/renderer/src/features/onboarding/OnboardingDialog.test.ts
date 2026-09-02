import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const source = readFileSync(resolve('src/renderer/src/features/onboarding/OnboardingDialog.tsx'), 'utf8')

describe('OnboardingDialog v3 surface', () => {
  it('defines five workflow steps instead of a shortcut-centered setup', () => {
    expect(source).toContain('key="welcome"')
    expect(source).toContain('key="workspace"')
    expect(source).toContain('key="services"')
    expect(source).toContain('key="workflow"')
    expect(source).toContain('key="ready"')
    expect(source).toContain('onboarding.workflowEvidence')
    expect(source).toContain('onboarding.remember')
    expect(source).not.toContain('onSaveShortcut')
  })
})
