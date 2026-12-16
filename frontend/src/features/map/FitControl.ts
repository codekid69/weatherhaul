import type { IControl, LngLatBounds, Map as MapLibre } from 'maplibre-gl'

import { showUsa } from './usaMap'

/** One press back to the whole trip, or the whole country when there is no trip. */
export class FitControl implements IControl {
  #element = document.createElement('div')
  #bounds: LngLatBounds | null = null
  #map?: MapLibre
  /** Set while driving, when the camera belongs to the truck. */
  #locked = false

  lock() {
    this.#locked = true
  }

  unlock() {
    this.#locked = false
  }

  onAdd(map: MapLibre) {
    this.#map = map
    this.#element.className = 'maplibregl-ctrl maplibregl-ctrl-group'
    const button = document.createElement('button')
    button.type = 'button'
    button.title = 'Show the whole trip'
    button.setAttribute('aria-label', button.title)
    button.innerHTML =
      '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    button.addEventListener('click', () => this.fit())
    this.#element.replaceChildren(button)
    return this.#element
  }

  onRemove() {
    this.#element.remove()
    this.#map = undefined
  }

  setTrip(bounds: LngLatBounds | null) {
    this.#bounds = bounds
  }

  fit() {
    const map = this.#map
    if (!map || this.#locked) return
    if (!this.#bounds) return showUsa(map)
    map.resize() // the timeline may have just taken space from the map
    const roomy = map.getContainer().clientWidth > 700
    const padding = roomy
      ? { top: 56, right: 56, bottom: 48, left: 120 }
      : { top: 130, right: 48, bottom: 24, left: 48 } // clear of the layer switch on a phone
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    map.fitBounds(this.#bounds, { padding, duration: calm ? 0 : 900, easing: settle })
  }
}

/** Fast away, soft landing: a critically damped spring drawn as a curve. */
const settle = (t: number) => 1 - (1 + 7 * t) * Math.exp(-7 * t) * (1 - t)
