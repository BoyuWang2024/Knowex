import { deflateSync } from 'node:zlib'
import { AIError } from './ai-errors'
import type { AIImageInput } from './ai-types'
import type { CapabilityVerificationPublic } from '../../shared/domain/models'

const WIDTH = 16
const HEIGHT = 16
const PNG_SIGNATURE = 'iVBORw0KGgo'

let cachedDataUrl: string | undefined

export const VISION_TEST_PROMPT = '请只返回 JSON，不要添加 Markdown 或解释：\n{"color":"red","shape":"circle"}'

export function createVisionTestImage(): AIImageInput {
  return {
    mimeType: 'image/png',
    dataUrl: getVisionTestImageDataUrl()
  }
}

export function getVisionTestImageDataUrl(): string {
  if (!cachedDataUrl) cachedDataUrl = `data:image/png;base64,${generateRedCirclePng().toString('base64')}`
  return cachedDataUrl
}

export function parseVisionTestAnswer(answer: string): { status: CapabilityVerificationPublic['image']['status']; message: string } {
  const trimmed = answer.trim()
  if (!trimmed) return { status: 'response-parse-error', message: 'The model returned an empty image test answer.' }

  const jsonText = extractJsonObject(trimmed)
  if (jsonText) {
    try {
      const parsed = JSON.parse(jsonText) as Record<string, unknown>
      const color = normalizeValue(parsed.color)
      const shape = normalizeValue(parsed.shape)
      if (isRed(color) && isCircle(shape)) return { status: 'verified', message: 'Image capability verified.' }
      return { status: 'wrong-answer', message: 'The model returned JSON, but did not identify both the red color and circle shape.' }
    } catch {
      const fallback = parseTextFallback(trimmed)
      if (fallback) return fallback
      return { status: 'response-parse-error', message: 'The model did not return valid JSON for the image test.' }
    }
  }

  return parseTextFallback(trimmed) ?? {
    status: 'response-parse-error',
    message: 'The model did not return JSON or a recognizable red circle answer.'
  }
}

export function isVisionTestPngDataUrl(value: string): boolean {
  return value.startsWith(`data:image/png;base64,${PNG_SIGNATURE}`)
}

function parseTextFallback(value: string): { status: CapabilityVerificationPublic['image']['status']; message: string } | undefined {
  const normalized = value.trim().toLowerCase()
  const hasRed = isRed(normalized)
  const hasCircle = isCircle(normalized)
  if (hasRed && hasCircle) return { status: 'verified', message: 'Image capability verified.' }
  if (hasRed || hasCircle) return { status: 'wrong-answer', message: 'The model identified only one required image property.' }
  return undefined
}

function extractJsonObject(value: string): string | undefined {
  const withoutFence = value
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
  const start = withoutFence.indexOf('{')
  const end = withoutFence.lastIndexOf('}')
  if (start === -1 || end <= start) return undefined
  return withoutFence.slice(start, end + 1)
}

function normalizeValue(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : ''
}

function isRed(value: string): boolean {
  return value.includes('red') || value.includes('红色')
}

function isCircle(value: string): boolean {
  return value.includes('circle') || value.includes('circular') || value.includes('圆形') || value.includes('圆')
}

function generateRedCirclePng(): Buffer {
  const rawRows: number[] = []
  const center = (WIDTH - 1) / 2
  const radius = 5
  for (let y = 0; y < HEIGHT; y += 1) {
    rawRows.push(0)
    for (let x = 0; x < WIDTH; x += 1) {
      const distance = Math.hypot(x - center, y - center)
      const red = distance <= radius
      rawRows.push(red ? 220 : 255, red ? 36 : 255, red ? 32 : 255, 255)
    }
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', Buffer.concat([uint32(WIDTH), uint32(HEIGHT), Buffer.from([8, 6, 0, 0, 0])])),
    pngChunk('IDAT', deflateSync(Buffer.from(rawRows))),
    pngChunk('IEND', Buffer.alloc(0))
  ])
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuffer = Buffer.from(type, 'ascii')
  return Buffer.concat([uint32(data.length), typeBuffer, data, uint32(crc32(Buffer.concat([typeBuffer, data])))])
}

function uint32(value: number): Buffer {
  const buffer = Buffer.alloc(4)
  buffer.writeUInt32BE(value >>> 0, 0)
  return buffer
}

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff
  for (const byte of buffer) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

export function missingVisionTestAssetError(cause?: unknown): AIError {
  return new AIError('PROVIDER_ERROR', 'The built-in image capability test asset could not be generated.', {
    cause,
    retryable: false,
    suggestedAction: 'Reinstall Knowex or run the application integrity check.'
  })
}
