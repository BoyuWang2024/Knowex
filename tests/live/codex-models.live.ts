/** Metadata-only live compatibility test; never starts a generation or reads secrets. */
import { expect, it } from 'vitest'
import { LocalModelDiscovery } from '../../src/main/ai/local-model-discovery'
import { LocalToolDetectionService } from '../../src/main/ai/local-tool-detection-service'
import { SecureProcessRunner } from '../../src/main/ai/secure-process-runner'

it('reads available models and reasoning efforts from the installed CLI', async () => {
  const detection = await new LocalToolDetectionService(new SecureProcessRunner()).detect('codex')
  expect(detection.executablePath).toBeTruthy()
  const result = await new LocalModelDiscovery().discover(detection.executablePath!)
  expect(result.success).toBe(true)
  expect(result.models.length).toBeGreaterThan(0)
  expect(result.models.some(model => (model.reasoningEfforts?.length ?? 0) > 1)).toBe(true)
  console.info('CLI catalog:', result.models.map(model => ({ id: model.id, efforts: model.reasoningEfforts, image: model.declaredCapabilities?.image })))
})
