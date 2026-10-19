/** Internal document drag protocol shared by tabs, library folders and reader panes.
 * Only document IDs travel here; App/session resolves them, never external paths. */
export const DOCUMENT_TAB_MIME = 'application/x-knowex-document-tab'
export const DOCUMENT_MIME = 'application/x-knowex-document'

export function isDocumentDrag(data: DataTransfer): boolean {
  return data.types.includes(DOCUMENT_TAB_MIME) || data.types.includes(DOCUMENT_MIME)
}

/** Read on drop: browsers hide payloads during dragover. */
export function droppedDocumentId(data: DataTransfer): string {
  return data.getData(DOCUMENT_TAB_MIME) || data.getData(DOCUMENT_MIME)
}
