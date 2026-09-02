/** Memory Foundation diagnostic types shared by rebuild and reconcile services without wiring any IPC or UI diagnostics surface. */
export interface MemoryDiagnostic {
  code: string
  message: string
  sourceId?: string
  filePath?: string
}
