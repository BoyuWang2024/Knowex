/** Local UI resume metadata, scoped by workspace and document. No note content or
 * credentials are stored here; version/shape checks keep old or corrupt data optional. */
export type ResumeView = 'reader' | 'library' | 'notes' | 'ask' | 'search'
export interface ReadingResume { version: 1; documentId: string; page: number; scale: number; view: ResumeView; activeRegionId?: string }
const views: ResumeView[] = ['reader', 'library', 'notes', 'ask', 'search']
const key = (workspace: string, documentId?: string): string => `knowex:resume:v1:${encodeURIComponent(workspace)}:${documentId ? encodeURIComponent(documentId) : 'last'}`
export function parseReadingResume(raw: string | null): ReadingResume | undefined {
  try {
    const value = JSON.parse(raw ?? 'null') as ReadingResume | null
    // Width-fit in narrow comparison panes can be below the manual zoom minimum.
    // This widens v1 reads while retaining every previously valid saved record.
    if (!value || value.version !== 1 || typeof value.documentId !== 'string' || !value.documentId || !Number.isInteger(value.page) || value.page < 1 || !Number.isFinite(value.scale) || value.scale < 0.1 || value.scale > 3 || !views.includes(value.view)) return undefined
    return { version: 1, documentId: value.documentId, page: value.page, scale: value.scale, view: value.view, activeRegionId: typeof value.activeRegionId === 'string' ? value.activeRegionId : undefined }
  } catch { return undefined }
}
export function readReadingResume(storage: Pick<Storage, 'getItem'>, workspace: string, documentId?: string): ReadingResume | undefined {
  try { return parseReadingResume(storage.getItem(key(workspace, documentId))) } catch { return undefined }
}
/** Synchronous small writes persist before window close, without async unload work. */
export function saveReadingResume(storage: Pick<Storage, 'setItem'>, workspace: string, value: ReadingResume, updateLast = true): void {
  storage.setItem(key(workspace, value.documentId), JSON.stringify(value))
  if (updateLast) storage.setItem(key(workspace), JSON.stringify(value))
}
