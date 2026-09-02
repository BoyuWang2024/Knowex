/** Guards Video capture ROI math across CSS pixels, bitmap pixels, and device pixel ratio changes. */
import { describe, expect, it } from 'vitest'
import { clampNormalizedRect, diagnoseCaptureGeometry, normalizedToPixels, pixelsToNormalized } from './capture-geometry'

describe('capture geometry', () => {
  it('clamps normalized ROI after resize', () => {
    expect(clampNormalizedRect({ x: 0.8, y: 0.9, width: 0.4, height: 0.4 })).toEqual({ x: 0.8, y: 0.9, width: 0.19999999999999996, height: 0.09999999999999998 })
    expect(clampNormalizedRect({ x: -1, y: -0.25, width: 0, height: -10 })).toEqual({ x: 0, y: 0, width: 0.001, height: 0.001 })
    expect(clampNormalizedRect({ x: 0.9999, y: 0.9999, width: 0.00001, height: 0.00001 })).toEqual({ x: 0.999, y: 0.999, width: 0.001, height: 0.001 })
  })

  it('maps normalized ROI to bitmap pixels with floor and ceil bounds', () => {
    expect(normalizedToPixels({ x: 0.1, y: 0.2, width: 0.3, height: 0.4 }, 1920, 1080)).toEqual({ x: 192, y: 216, width: 576, height: 432 })
  })

  it('maps pixels back to normalized coordinates', () => {
    expect(pixelsToNormalized({ x: 192, y: 216, width: 576, height: 432 }, 1920, 1080)).toEqual({ x: 0.1, y: 0.2, width: 0.3, height: 0.4 })
  })

  it('diagnoses same-aspect scaling separately from mismatches', () => {
    expect(diagnoseCaptureGeometry({ cssWidth: 960, cssHeight: 540, bitmapWidth: 1920, bitmapHeight: 1080, devicePixelRatio: 2 }).relation).toBe('scaled-same-aspect')
    expect(diagnoseCaptureGeometry({ cssWidth: 960, cssHeight: 540, bitmapWidth: 1920, bitmapHeight: 1000, devicePixelRatio: 2 }).relation).toBe('aspect-ratio-mismatch')
  })

  it('diagnoses common device-pixel-ratio capture scales', () => {
    for (const scale of [1, 1.25, 1.5, 2]) {
      const result = diagnoseCaptureGeometry({
        cssWidth: 800,
        cssHeight: 450,
        bitmapWidth: 800 * scale,
        bitmapHeight: 450 * scale,
        devicePixelRatio: scale
      })
      expect(result).toMatchObject({
        relation: scale === 1 ? 'match' : 'scaled-same-aspect',
        scaleX: scale,
        scaleY: scale
      })
    }
  })

  it('keeps tiny normalized selections visible after pixel conversion', () => {
    expect(normalizedToPixels({ x: 0.999, y: 0.999, width: 0.001, height: 0.001 }, 1920, 1080)).toEqual({ x: 1918, y: 1078, width: 2, height: 2 })
  })
})
