/** Only the ordered open ids live here. Reading positions and note selection
 * remain in reading-resume; closing a tab never deletes a document or its notes. */
export interface DocumentTabsState { ids: string[]; activeId?: string }
const key = (workspace: string): string => `knowex:tabs:v1:${encodeURIComponent(workspace)}`
export function readDocumentTabs(storage: Pick<Storage, 'getItem'>, workspace: string, existingIds: string[]): DocumentTabsState | undefined {
  try {
    // Both supported local keys contain ordered document IDs.
    const value = JSON.parse(storage.getItem(key(workspace)) ?? storage.getItem(`knowex:document-tabs:${workspace}`) ?? 'null')
    if (!value || value.version !== 1 || !Array.isArray(value.ids) || !value.ids.every((id: unknown) => typeof id === 'string')) return undefined
    const ids = [...new Set<string>(value.ids)].filter(id => existingIds.includes(id))
    return { ids, activeId: ids.includes(value.activeId) ? value.activeId : ids[0] }
  } catch { return undefined }
}
export function saveDocumentTabs(storage: Pick<Storage, 'setItem'>, workspace: string, state: DocumentTabsState): void {
  storage.setItem(key(workspace), JSON.stringify({ version: 1, ...state }))
}
export function closeDocumentTab(state: DocumentTabsState, id: string): DocumentTabsState {
  const index = state.ids.indexOf(id)
  const ids = state.ids.filter(value => value !== id)
  return { ids, activeId: state.activeId === id ? ids[Math.min(index, ids.length - 1)] : state.activeId }
}

/** Move an open tab to the target slot; selection and document contents stay unchanged. */
export function moveDocumentTab(state: DocumentTabsState, id: string, targetId: string): DocumentTabsState {
  const from = state.ids.indexOf(id)
  const to = state.ids.indexOf(targetId)
  if (from < 0 || to < 0 || from === to) return state
  const ids = [...state.ids]
  ids.splice(from, 1)
  ids.splice(to, 0, id)
  return { ...state, ids }
}
