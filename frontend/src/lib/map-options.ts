import { useState } from 'react'

export interface MapOptions {
  base: 'map' | 'satellite' | 'terrain'
  heatmap: boolean
  radar: boolean
  times: boolean
  /** Tilted view while driving. */
  tilted: boolean
}

const DEFAULTS: MapOptions = {
  base: 'map',
  heatmap: true,
  radar: false,
  times: true,
  tilted: false,
}
const KEY = 'map-options'

/** What the map shows, remembered on this device. */
export function useMapOptions() {
  const [options, setOptions] = useState<MapOptions>(() => {
    try {
      return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
    } catch {
      return DEFAULTS // storage is blocked or unreadable
    }
  })
  function change(next: Partial<MapOptions>) {
    const merged = { ...options, ...next }
    setOptions(merged)
    try {
      localStorage.setItem(KEY, JSON.stringify(merged))
    } catch {
      // Private browsing. The choice still holds for this visit.
    }
  }
  return [options, change] as const
}
