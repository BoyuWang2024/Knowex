/** Shared document/video projection boundary. Preserve all user-authored text
 * outside the managed fence; malformed/absent fences append rather than erase. */
export function replaceManagedMarkdown(existing: string, managed: string, startMarker: string, endMarker: string): string {
  // Model output or quoted source text must not create a false closing fence.
  const safe = managed.replaceAll(startMarker, startMarker.replace('<', '&lt;')).replaceAll(endMarker, endMarker.replace('<', '&lt;'))
  const start = existing.indexOf(startMarker)
  const end = start < 0 ? -1 : existing.indexOf(endMarker, start + startMarker.length)
  if (start < 0 || end < 0) return `${existing.trimEnd()}\n\n${startMarker}\n${safe}${endMarker}\n`
  return `${existing.slice(0, start + startMarker.length)}\n${safe}${existing.slice(end)}`
}
