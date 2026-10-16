/** Shared byte/deadline limits for explicit Skills downloads and metadata search.
 * Hosts and URLs are chosen by the domain adapter; redirects stay forbidden. */
export async function fetchBounded(url: string, limit: number, fetcher: typeof fetch = fetch, signal?: AbortSignal): Promise<Buffer> {
  const deadline = AbortSignal.timeout(30000)
  signal?.throwIfAborted()
  const response = await fetcher(url, { redirect: 'error', signal: signal ? AbortSignal.any([signal, deadline]) : deadline, headers: { 'User-Agent': 'Knowex/0.7 Research-Skills', Accept: 'application/json' } })
  if (!response.ok) {
    await response.body?.cancel()
    // Shared public IPs frequently exhaust the unauthenticated GitHub quota.
    // Offer an offline import path without asking the user to expose a token.
    if (new URL(url).hostname === 'api.github.com' && (response.status === 429 || (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0'))) throw new Error('GitHub 请求限流，请稍后重试或下载 ZIP 后导入 / GitHub rate limit; retry later or import a downloaded ZIP')
    throw new Error(`下载失败 / Download failed: HTTP ${response.status}`)
  }
  if (Number(response.headers.get('content-length') ?? 0) > limit) { await response.body?.cancel(); throw new Error('Download size limit') }
  const chunks: Uint8Array[] = []; let size = 0
  const reader = response.body?.getReader(); if (!reader) throw new Error('Empty download')
  try {
    while (true) { const next = await reader.read(); if (next.done) break; size += next.value.length; if (size > limit) throw new Error('Download size limit'); chunks.push(next.value) }
  } finally { await reader.cancel().catch(() => {}) }
  return Buffer.concat(chunks)
}
