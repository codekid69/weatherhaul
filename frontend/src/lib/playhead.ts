import { useSyncExternalStore } from 'react'

/**
 * Hours since departure, shared by the slider, the heatmap and the truck marker.
 *
 * It lives outside React state on purpose: dragging changes it on every frame, and only the few
 * things that draw it should react, not the whole page.
 */
export class Playhead {
  static readonly MAX = 48
  #hour = 0
  #listeners = new Set<() => void>()

  get = () => this.#hour

  set = (hour: number) => {
    const next = Math.min(Playhead.MAX, Math.max(0, hour))
    if (next === this.#hour) return
    this.#hour = next
    this.#listeners.forEach((listener) => listener())
  }

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener)
    return () => void this.#listeners.delete(listener)
  }
}

export const usePlayhead = (playhead: Playhead) =>
  useSyncExternalStore(playhead.subscribe, playhead.get)
