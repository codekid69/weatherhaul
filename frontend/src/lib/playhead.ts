import { useSyncExternalStore } from 'react'

const SPRING = (2 * Math.PI) / 0.45 // critically damped, settles in about half a second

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
  #frame = 0

  get = () => this.#hour

  /** Move at once. Takes over from a glide in progress, so a drag always wins. */
  set = (hour: number) => {
    cancelAnimationFrame(this.#frame)
    this.#write(hour)
  }

  /** Travel to a moment, starting from wherever the playhead is now. */
  glideTo = (hour: number) => {
    cancelAnimationFrame(this.#frame)
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return this.#write(hour)
    let velocity = 0
    let last = performance.now()
    const step = (now: number) => {
      const dt = Math.min(0.032, (now - last) / 1000)
      last = now
      const offset = this.#hour - hour
      const push = velocity + SPRING * offset
      const decay = Math.exp(-SPRING * dt)
      const next = (offset + push * dt) * decay
      velocity = (velocity - SPRING * push * dt) * decay
      if (Math.abs(next) < 0.005) return this.#write(hour)
      this.#write(hour + next)
      this.#frame = requestAnimationFrame(step)
    }
    this.#frame = requestAnimationFrame(step)
  }

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener)
    return () => void this.#listeners.delete(listener)
  }

  #write(hour: number) {
    const next = Math.min(Playhead.MAX, Math.max(0, hour))
    if (next === this.#hour) return
    this.#hour = next
    this.#listeners.forEach((listener) => listener())
  }
}

export const usePlayhead = (playhead: Playhead) =>
  useSyncExternalStore(playhead.subscribe, playhead.get)
