/** Payload-free invalidation only: renderer subscribers re-read their scoped
 * DTOs. Coalescing avoids one UI refresh per fact in an extraction response. */
export type MemoryChangeKind = 'memory' | 'activity'
export interface MemoryChangePublisher { publish(kind: MemoryChangeKind): void }

export class MemoryChangeEvents implements MemoryChangePublisher {
  private readonly listeners = new Set<(kind: MemoryChangeKind) => void>()
  private readonly pending = new Set<MemoryChangeKind>()
  private timer?: ReturnType<typeof setTimeout>
  private disposed = false

  subscribe(listener: (kind: MemoryChangeKind) => void): () => void {
    if (!this.disposed) this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  publish(kind: MemoryChangeKind): void {
    if (this.disposed) return
    this.pending.add(kind)
    this.timer ??= setTimeout(() => {
      this.timer = undefined
      const changes = [...this.pending]
      this.pending.clear()
      for (const change of changes) for (const listener of [...this.listeners]) {
        try { listener(change) } catch { console.warn('Memory refresh subscriber unavailable.') }
      }
    }, 50)
    this.timer.unref?.()
  }

  dispose(): void {
    this.disposed = true
    clearTimeout(this.timer)
    this.timer = undefined
    this.pending.clear()
    this.listeners.clear()
  }
}
