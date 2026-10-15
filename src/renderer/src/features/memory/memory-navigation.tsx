/** Application-owned source navigation injected into reusable Memory panels.
 * The feature never opens arbitrary paths or mutates the document session. */
import { createContext } from 'react'
import type { MemorySourceLocator } from '@shared/domain/memory'
export const MemorySourceNavigationContext = createContext<((source: MemorySourceLocator) => Promise<void>) | undefined>(undefined)
