/** A live settings update must not overwrite edits made in another category. */
import { expect, it } from 'vitest'
import { DEFAULT_MEMORY_SETTINGS } from '@shared/domain/memory'
import { mergeMemorySettingsDraft } from './memory-settings-draft'

it('preserves edited fields while incorporating deletion of the selected provider', () => {
  const previous = { ...DEFAULT_MEMORY_SETTINGS, enabled: true, extractionConnectionId: 'deleted', backgroundExtraction: { ...DEFAULT_MEMORY_SETTINGS.backgroundExtraction, paused: false } }
  const draft = { ...previous, injectIntoAI: true, backgroundExtraction: { ...previous.backgroundExtraction, annotations: true } }
  const next = { ...previous, extractionConnectionId: undefined, backgroundExtraction: { ...previous.backgroundExtraction, paused: true } }
  expect(mergeMemorySettingsDraft(draft, previous, next)).toEqual({
    ...next, injectIntoAI: true, backgroundExtraction: { ...next.backgroundExtraction, annotations: true }
  })
})
