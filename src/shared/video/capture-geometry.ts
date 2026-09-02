/** Converts Video ROI rectangles between normalized player coordinates and captured bitmap pixels. */
import type { NormalizedRect } from '../domain/models'

export interface PixelRect {
  x: number
  y: number
  width: number
  height: number
}

export interface CaptureGeometry {
  cssWidth: number
  cssHeight: number
  bitmapWidth: number
  bitmapHeight: number
  devicePixelRatio: number
}

export type CaptureCoordinateRelation = 'match' | 'scaled-same-aspect' | 'aspect-ratio-mismatch' | 'invalid'

export interface CaptureGeometryDiagnostic {
  relation: CaptureCoordinateRelation
  scaleX: number
  scaleY: number
}

export function clampNormalizedRect(rect: NormalizedRect): NormalizedRect {
  const x = clamp(rect.x, 0, 1 - MIN_NORMALIZED_SIZE)
  const y = clamp(rect.y, 0, 1 - MIN_NORMALIZED_SIZE)
  return {
    x,
    y,
    width: clamp(rect.width, MIN_NORMALIZED_SIZE, 1 - x),
    height: clamp(rect.height, MIN_NORMALIZED_SIZE, 1 - y)
  }
}

export function normalizedToPixels(rect: NormalizedRect, width: number, height: number): PixelRect {
  const clamped = clampNormalizedRect(rect)
  const x = Math.floor(clamped.x * width + EPSILON)
  const y = Math.floor(clamped.y * height + EPSILON)
  const right = Math.ceil((clamped.x + clamped.width) * width - EPSILON)
  const bottom = Math.ceil((clamped.y + clamped.height) * height - EPSILON)
  return {
    x: clamp(x, 0, width),
    y: clamp(y, 0, height),
    width: clamp(right - x, 0, width - x),
    height: clamp(bottom - y, 0, height - y)
  }
}

export function pixelsToNormalized(rect: PixelRect, width: number, height: number): NormalizedRect {
  if (width <= 0 || height <= 0) return { x: 0, y: 0, width: 0, height: 0 }
  return clampNormalizedRect({
    x: rect.x / width,
    y: rect.y / height,
    width: rect.width / width,
    height: rect.height / height
  })
}

export function diagnoseCaptureGeometry(geometry: CaptureGeometry): CaptureGeometryDiagnostic {
  const { cssWidth, cssHeight, bitmapWidth, bitmapHeight } = geometry
  if (cssWidth <= 0 || cssHeight <= 0 || bitmapWidth <= 0 || bitmapHeight <= 0) {
    return { relation: 'invalid', scaleX: 0, scaleY: 0 }
  }
  const scaleX = bitmapWidth / cssWidth
  const scaleY = bitmapHeight / cssHeight
  const relation = Math.abs(scaleX - scaleY) <= 0.01
    ? Math.abs(scaleX - 1) <= 0.01 && Math.abs(scaleY - 1) <= 0.01 ? 'match' : 'scaled-same-aspect'
    : 'aspect-ratio-mismatch'
  return { relation, scaleX, scaleY }
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, value))
}

const EPSILON = 1e-9
const MIN_NORMALIZED_SIZE = 0.001
