import { useSyncExternalStore } from 'react'

interface Hints {
  deviceMemory?: number
  connection?: { saveData?: boolean; effectiveType?: string }
}

const { deviceMemory, connection } = navigator as Navigator & Hints
const slowNetwork =
  Boolean(connection?.saveData) || /^(slow-2g|2g|3g)$/.test(connection?.effectiveType ?? '')
const weakDevice = (deviceMemory ?? 8) <= 3 || navigator.hardwareConcurrency <= 4

/**
 * A weak phone or a slow connection. Decided once at start: the map is drawn with fewer pixels, no
 * buildings and smaller pictures. Everything a driver needs to know is the same.
 */
export const isLight = slowNetwork || weakDevice

const subscribe = (listener: () => void) => {
  addEventListener('online', listener)
  addEventListener('offline', listener)
  return () => {
    removeEventListener('online', listener)
    removeEventListener('offline', listener)
  }
}

export const useOnline = () => useSyncExternalStore(subscribe, () => navigator.onLine)
