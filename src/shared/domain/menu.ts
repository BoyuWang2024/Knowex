/** Allowed desktop menu groups and commands; renderer requests select existing
 * native menus only and never supply executable actions or arbitrary labels. */
export type MenuGroup = 'file' | 'window' | 'tools' | 'help'
export interface OpenMenuInput { group: MenuGroup; x: number; y: number }

export type MenuCommand =
  | 'open-file'
  | 'close-document'
  | 'next-document'
  | 'previous-document'
  | 'open-zotero'
  | 'export-zotero'
  | 'open-exa'
  | 'choose-workspace'
  | 'capture-region'
  | 'settings'
  | 'previous-page'
  | 'next-page'
  | 'toggle-left-sidebar'
  | 'toggle-right-sidebar'
  | 'highlight-text'
  | 'add-page-note'
  | 'show-storage-paths'
  | 'show-trash'
  | 'show-memory-center'
  | 'show-skills'
  | 'show-onboarding'
  | 'show-user-guide'
