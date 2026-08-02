import { describe, expect, it } from 'vitest'
import { createVisionTestImage, getVisionTestImageDataUrl, isVisionTestPngDataUrl, parseVisionTestAnswer } from './vision-capability-test'

describe('vision capability test helpers', () => {
  it('generates a deterministic small PNG data URL without reading external files', () => {
    const image = createVisionTestImage()

    expect(image.mimeType).toBe('image/png')
    expect(isVisionTestPngDataUrl(image.dataUrl)).toBe(true)
    expect(image.dataUrl).toBe(getVisionTestImageDataUrl())
    expect(Buffer.from(image.dataUrl.split(',')[1], 'base64').byteLength).toBeGreaterThan(50)
  })

  it.each([
    ['English JSON', '{"color":"red","shape":"circle"}', 'verified'],
    ['Chinese JSON', '{"color":"红色","shape":"圆形"}', 'verified'],
    ['Markdown JSON', '```json\n{"color":"red","shape":"circle"}\n```', 'verified'],
    ['Mixed case JSON', '{"color":" Red ","shape":" Circular "}', 'verified'],
    ['Extra explanation after JSON', '{"color":"red","shape":"circle"}\nThe image is simple.', 'verified'],
    ['English fallback text', 'It is a red circle.', 'verified'],
    ['Chinese fallback text', '这是一个红色的圆形。', 'verified'],
    ['Wrong color', '{"color":"blue","shape":"circle"}', 'wrong-answer'],
    ['Wrong shape', '{"color":"red","shape":"square"}', 'wrong-answer'],
    ['Only one property', 'red', 'wrong-answer'],
    ['Empty answer', '', 'response-parse-error']
  ])('parses %s image answers', (_name, answer, status) => {
    expect(parseVisionTestAnswer(answer).status).toBe(status)
  })
})
