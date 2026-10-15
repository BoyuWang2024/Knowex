/** Host-side deadlines and cancellation cannot depend on a connector honoring
 * AbortSignal. Late results remain observed but cannot complete the request. */
export function normalizeAIRequestTimeoutMs(value: number | undefined, minimum = 10_000, maximum = 180_000): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 90_000
  return Math.min(maximum, Math.max(minimum, Math.floor(value)))
}

export function waitForRequest<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const onAbort = (): void => { signal.removeEventListener('abort', onAbort); reject(signal.reason) }
    signal.addEventListener('abort', onAbort, { once: true })
    if (signal.aborted) onAbort()
    work.then(resolve, error => reject(signal.aborted ? signal.reason : error))
      .finally(() => signal.removeEventListener('abort', onAbort))
  })
}
