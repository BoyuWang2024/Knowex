/** OCR must reuse selected connections and request lifecycle without Memory or
 * silent provider switching; image bytes are sent only on an explicit request. */
import { describe, expect, it, vi } from 'vitest'
import { AIService } from './ai-service'
import { ProviderRegistry } from './provider-registry'
import { recognizeImageInputSchema } from '../../shared/contracts/schemas/ai'
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
function setup(vision = true) {
  const connection = { id: 'ocr', transport: 'openai-chat-completions', model: 'vision-model', capabilities: { text: true, vision, streaming: false } }
  const connections = { getConnection: vi.fn(async () => connection), getActiveConnection: vi.fn(() => { throw new Error('Must not switch chat connection') }) }
  const ask = vi.fn(async () => ({ text: '科研笔记\nE = mc²' }))
  const registry = new ProviderRegistry(); registry.register({ transport: 'openai-chat-completions', ask })
  const assemble = vi.fn()
  const service = new AIService(connections as never, { getAIKey: vi.fn(async () => 'synthetic-test-key') } as never, {} as never, registry, { assemble } as never)
  return { service, ask, connections, assemble }
}
describe('image OCR', () => {
  it('uses the selected vision connection, original image and no memory/context history', async () => {
    const { service, ask, connections, assemble } = setup()
    expect(await service.recognizeImage({ connectionId: 'ocr', imageDataUrl: png, requestId: 'ocr-1' })).toEqual({ text: '科研笔记\nE = mc²' })
    expect(connections.getConnection).toHaveBeenCalledWith('ocr'); expect(connections.getActiveConnection).not.toHaveBeenCalled(); expect(assemble).not.toHaveBeenCalled()
    expect(ask).toHaveBeenCalledWith(expect.objectContaining({ images: [{ mimeType: 'image/png', dataUrl: png }], messages: [expect.objectContaining({ role: 'user' })] }), expect.objectContaining({ connection: expect.objectContaining({ id: 'ocr' }) }))
  })
  it('rejects non-vision connections before making a provider request', async () => {
    const { service, ask } = setup(false)
    await expect(service.recognizeImage({ connectionId: 'ocr', imageDataUrl: png })).rejects.toMatchObject({ code: 'UNSUPPORTED_CAPABILITY' })
    expect(ask).not.toHaveBeenCalled()
  })
  it('cancels stalled OCR and rejects empty/oversized responses', async () => {
    const { service, ask } = setup()
    ask.mockImplementationOnce(() => new Promise(() => {}))
    const pending = service.recognizeImage({ connectionId: 'ocr', imageDataUrl: png, requestId: 'cancel-ocr' })
    const result = expect(pending).rejects.toMatchObject({ code: 'REQUEST_CANCELLED' })
    await vi.waitFor(() => expect(ask).toHaveBeenCalled()); service.cancel('cancel-ocr'); await result
    for (const text of [' ', 'a'.repeat(40001)]) {
      ask.mockResolvedValueOnce({ text })
      await expect(service.recognizeImage({ connectionId: 'ocr', imageDataUrl: png })).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
    }
  })
  it('requires a saved connection id and bounded PNG input at IPC', () => {
    expect(recognizeImageInputSchema.safeParse({ imageDataUrl: png }).success).toBe(false)
    expect(recognizeImageInputSchema.safeParse({ connectionId: 'ocr', imageDataUrl: 'file:///private.png' }).success).toBe(false)
  })
})
