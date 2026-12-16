import type { LngLat } from '../api/types'

/** A route's exact line with a mile mark at every point: for drawing it and for driving it. */
export interface Road {
  points: LngLat[]
  miles: number[]
}

const EARTH_MILES_PER_DEGREE = 69.0934
const radians = (degrees: number) => (degrees * Math.PI) / 180

/** Encoded polyline, 5 decimals, scaled so the last mark equals the route's stated length. */
export function readRoad(encoded: string, totalMiles: number): Road {
  const points: LngLat[] = []
  let i = 0
  let lat = 0
  let lon = 0
  const next = () => {
    let shift = 0
    let value = 0
    let byte: number
    do {
      byte = encoded.charCodeAt(i++) - 63
      value |= (byte & 31) << shift
      shift += 5
    } while (byte >= 32)
    return value & 1 ? ~(value >> 1) : value >> 1
  }
  while (i < encoded.length) {
    lat += next()
    lon += next()
    points.push([lon / 1e5, lat / 1e5])
  }

  let total = 0
  const miles = points.map((point, n) => (n ? (total += distance(points[n - 1], point)) : 0))
  const scale = total ? totalMiles / total : 1
  return { points, miles: miles.map((mile) => mile * scale) }
}

export function writeLine(points: LngLat[]): string {
  let out = ''
  let [lastLat, lastLon] = [0, 0]
  const add = (delta: number) => {
    let value = delta < 0 ? ~(delta << 1) : delta << 1
    while (value >= 32) {
      out += String.fromCharCode((32 | (value & 31)) + 63)
      value >>= 5
    }
    out += String.fromCharCode(value + 63)
  }
  for (const [lon, lat] of points) {
    const [y, x] = [Math.round(lat * 1e5), Math.round(lon * 1e5)]
    add(y - lastLat)
    add(x - lastLon)
    ;[lastLat, lastLon] = [y, x]
  }
  return out
}

/** Good to a fraction of a percent over the few miles it is used for. */
export function distance(a: LngLat, b: LngLat): number {
  const shrink = Math.cos(radians((a[1] + b[1]) / 2))
  return Math.hypot((b[0] - a[0]) * shrink, b[1] - a[1]) * EARTH_MILES_PER_DEGREE
}

/** Index of the point at or before a mile mark. */
function indexAt({ miles }: Road, mile: number): number {
  let low = 0
  let high = miles.length - 2
  while (low < high) {
    const middle = (low + high + 1) >> 1
    if (miles[middle] <= mile) low = middle
    else high = middle - 1
  }
  return low
}

export function pointAt(road: Road, mile: number): LngLat {
  const i = indexAt(road, mile)
  const [a, b] = [road.points[i], road.points[i + 1] ?? road.points[i]]
  const span = road.miles[i + 1] - road.miles[i]
  const t = span ? Math.min(1, Math.max(0, (mile - road.miles[i]) / span)) : 0
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
}

/** The stretch between two mile marks, with exact ends so neighbouring stretches join. */
export function stretch(road: Road, from: number, to: number): LngLat[] {
  const first = indexAt(road, from) + 1
  const last = indexAt(road, to)
  return [pointAt(road, from), ...road.points.slice(first, last + 1), pointAt(road, to)]
}

/** Compass heading along the road, read over a short way ahead so small kinks do not show. */
export function headingAt(road: Road, mile: number): number {
  const end = road.miles[road.miles.length - 1]
  const from = Math.min(mile, end - 0.1)
  const [a, b] = [pointAt(road, from), pointAt(road, from + 0.1)]
  const east = (b[0] - a[0]) * Math.cos(radians(a[1]))
  return ((Math.atan2(east, b[1] - a[1]) * 180) / Math.PI + 360) % 360
}

/** The nearest place on the road to a position, and how far off the road that position is. */
export function locate({ points, miles }: Road, [lon, lat]: LngLat) {
  const shrink = Math.cos(radians(lat))
  let best = { mile: 0, offMiles: Infinity }
  for (let i = 0; i < points.length - 1; i++) {
    const ax = (points[i][0] - lon) * shrink
    const ay = points[i][1] - lat
    const dx = (points[i + 1][0] - points[i][0]) * shrink
    const dy = points[i + 1][1] - points[i][1]
    const length = dx * dx + dy * dy
    const t = length ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / length)) : 0
    const offMiles = Math.hypot(ax + dx * t, ay + dy * t) * EARTH_MILES_PER_DEGREE
    if (offMiles < best.offMiles)
      best = { mile: miles[i] + (miles[i + 1] - miles[i]) * t, offMiles }
  }
  return best
}
