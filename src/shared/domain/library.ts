/** Pure collection mutations used by the workspace repository's atomic queue.
 * Membership is many-to-many; folder removal leaves all document records intact. */
export interface LibraryFolder { id: string; name: string; documentIds: string[] }
export type LibraryMutation =
  | { type: 'create'; name: string }
  | { type: 'rename'; id: string; name: string }
  | { type: 'delete'; id: string }
  | { type: 'membership'; id: string; documentId: string; included: boolean }

export function mutateLibrary(folders: LibraryFolder[], change: LibraryMutation, documentIds: string[], newId: string): LibraryFolder[] {
  if ('name' in change && folders.some(folder => folder.name.toLocaleLowerCase() === change.name.toLocaleLowerCase() && (change.type === 'create' || folder.id !== change.id))) throw new Error('文件夹名称已存在 / Folder name already exists')
  if (change.type === 'create') return [...folders, { id: newId, name: change.name, documentIds: [] }]
  if (!folders.some(folder => folder.id === change.id)) throw new Error('文件夹不存在 / Folder not found')
  if (change.type === 'delete') return folders.filter(folder => folder.id !== change.id)
  if (change.type === 'membership' && !documentIds.includes(change.documentId)) throw new Error('文献不存在 / Document not found')
  return folders.map(folder => {
    if (folder.id !== change.id) return folder
    if (change.type === 'rename') return { ...folder, name: change.name }
    return { ...folder, documentIds: change.included ? [...new Set([...folder.documentIds, change.documentId])] : folder.documentIds.filter(id => id !== change.documentId) }
  })
}
