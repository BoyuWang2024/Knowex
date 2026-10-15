/** Reconciles public Memory updates into an open form. Fields the user edited
 * since the last server value stay intact; unrelated updates remain visible. */
import type { MemorySettings } from '@shared/domain/memory'

export function mergeMemorySettingsDraft(draft: MemorySettings, previous: MemorySettings, next: MemorySettings): MemorySettings {
  return {
    ...mergeFields(draft, previous, next),
    backgroundExtraction: mergeFields(draft.backgroundExtraction, previous.backgroundExtraction, next.backgroundExtraction)
  }
}

function mergeFields<T extends object>(draft: T, previous: T, next: T): T {
  const merged = { ...next }
  for (const key of Object.keys(draft) as Array<keyof T>) {
    if (draft[key] !== previous[key]) merged[key] = draft[key]
  }
  return merged
}
