import type { LngLat, Route } from '../api/types'
import { plannedPace } from './pace'
import { distance, headingAt, locate, pointAt } from './road'

export type DriveSource = 'gps' | 'preview'

export interface DriveState {
  mile: number
  position: LngLat
  heading: number
  /** Distance from the route, in miles. Always 0 in a preview. */
  offMiles: number
  /** Right now, in mph. Null until the GPS reports one. */
  speed: number | null
  /** Averaged over a couple of minutes, for estimating what lies ahead. */
  pace: number
}

const PREVIEW_MILES_PER_SECOND = 1.5
const MPH_PER_MPS = 2.23694
const PACE_SECONDS = 120
const SLOWEST_PACE = 5 // mph, so a fuel stop does not push every arrival to next week
export const NEAR_ROUTE_MILES = 25 // further away than this, following makes no sense

/**
 * Progress along a route, from the phone's GPS or from a preview that drives the same road.
 *
 * Like the playhead it lives outside React: it changes many times a second.
 */
export class Drive {
  #route: Route
  readonly source: DriveSource
  #speed = 1 // preview only
  #state: DriveState
  #listeners = new Set<() => void>()
  #stop = () => {}

  constructor(route: Route, source: DriveSource, start?: LngLat) {
    this.#route = route
    this.source = source
    this.#state = this.#at(start ? locate(route.road, start).mile : 0)
  }

  get route() {
    return this.#route
  }

  get = () => this.#state

  /** Carry on from the same place along another route, or a fresher copy of this one. */
  switchRoute(route: Route) {
    const { position, speed, pace } = this.#state
    this.#route = route
    this.#set({ ...this.#at(locate(route.road, position).mile), speed, pace })
  }

  getSpeed = () => this.#speed

  setSpeed(speed: number) {
    this.#speed = speed
  }

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener)
    return () => void this.#listeners.delete(listener)
  }

  start() {
    this.#stop = this.source === 'gps' ? this.#followGps() : this.#playPreview()
    return () => this.#stop()
  }

  #at(mile: number): DriveState {
    const { road } = this.route
    const pace = plannedPace(this.route, mile)
    return {
      mile,
      position: pointAt(road, mile),
      heading: headingAt(road, mile),
      offMiles: 0,
      speed: this.source === 'preview' ? pace : null,
      pace,
    }
  }

  #set(state: DriveState) {
    this.#state = state
    this.#listeners.forEach((listener) => listener())
  }

  #followGps() {
    let last: { at: LngLat; time: number } | null = null
    const id = navigator.geolocation.watchPosition(
      ({ coords, timestamp }) => {
        const position: LngLat = [coords.longitude, coords.latitude]
        const { mile, offMiles } = locate(this.route.road, position)
        const onRoad = offMiles < 0.1
        const seconds = last ? (timestamp - last.time) / 1000 : 0
        // Some phones report no speed, so fall back to distance over time.
        const measured = coords.speed !== null ? coords.speed * MPH_PER_MPS : null
        const derived = last && seconds > 0 ? (distance(last.at, position) / seconds) * 3600 : null
        const speed = measured ?? (derived !== null && derived < 120 ? derived : null)
        last = { at: position, time: timestamp }
        const weight = speed === null ? 0 : 1 - Math.exp(-seconds / PACE_SECONDS)
        const pace = this.#state.pace + ((speed ?? 0) - this.#state.pace) * weight
        // GPS wanders across lanes. On the route, show the truck on the road.
        this.#set({
          ...this.#at(mile),
          offMiles,
          speed,
          pace: Math.max(pace, SLOWEST_PACE),
          position: onRoad ? pointAt(this.route.road, mile) : position,
          heading: onRoad
            ? headingAt(this.route.road, mile)
            : (coords.heading ?? this.#state.heading),
        })
      },
      undefined, // a lost signal keeps the last position until the next fix
      { enableHighAccuracy: true, maximumAge: 1000 },
    )
    return () => navigator.geolocation.clearWatch(id)
  }

  #playPreview() {
    let last = performance.now()
    let frame = requestAnimationFrame(
      function tick(this: Drive, now: number) {
        const step = Math.min(0.1, (now - last) / 1000) * PREVIEW_MILES_PER_SECOND * this.#speed
        last = now
        const mile = Math.min(this.route.miles, this.#state.mile + step)
        this.#set(this.#at(mile))
        if (mile < this.route.miles) frame = requestAnimationFrame(tick.bind(this))
      }.bind(this),
    )
    return () => cancelAnimationFrame(frame)
  }
}

/** Where the phone is, or why that is not known. */
export function findMe(): Promise<LngLat | 'off'> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve('off')
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve([coords.longitude, coords.latitude]),
      () => resolve('off'),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 },
    )
  })
}

/** True when another route keeps to the same roads as what is left of this one. */
export function sameRoads(route: Route, other: Route): boolean {
  const SAMPLES = 24
  let shared = 0
  for (let i = 1; i <= SAMPLES; i++)
    if (locate(route.road, pointAt(other.road, (other.miles * i) / SAMPLES)).offMiles < 0.3)
      shared++
  return shared / SAMPLES > 0.9
}
