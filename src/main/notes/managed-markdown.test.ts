/** Projection fences must survive quoted model/source markers without deleting user prose. */
import { expect, it } from 'vitest'
import { replaceManagedMarkdown } from './managed-markdown'
it('keeps user text and prevents a quoted end marker from truncating future updates', () => {
  const start = '<!-- KNOWEX:VIDEO:START -->'; const end = '<!-- KNOWEX:VIDEO:END -->'
  const initial = `header\n${start}\nold\n${end}\nMy own notes`
  const first = replaceManagedMarkdown(initial, `Source quotes ${end}\n`, start, end)
  const second = replaceManagedMarkdown(first, 'New answer\n', start, end)
  expect(second).toBe(`header\n${start}\nNew answer\n${end}\nMy own notes`)
})
