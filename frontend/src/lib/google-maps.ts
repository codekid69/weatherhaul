import type { Route } from '../api/types'
import { pointAt } from './road'

/**
 * The same route in Google Maps, for drivers who would rather be guided there.
 *
 * Google picks its own roads between stops, so a few points along ours hold it to the route. Its
 * links allow 3 stops in a phone browser and 9 on a desktop.
 */
export function googleMapsLink(route: Route, isPhone: boolean): string {
  const at = (mile: number) => {
    const [lon, lat] = pointAt(route.road, mile)
    return `${lat.toFixed(5)},${lon.toFixed(5)}`
  }
  const stops = isPhone ? 3 : 9
  const via = Array.from({ length: stops }, (_, i) => at((route.miles * (i + 1)) / (stops + 1)))
  const params = new URLSearchParams({
    api: '1',
    origin: at(0),
    destination: at(route.miles),
    waypoints: via.join('|'),
    travelmode: 'driving',
  })
  return `https://www.google.com/maps/dir/?${params}`
}
