import type { Place, Trip } from '../../api/types'

const place = (
  name: string,
  detail: string,
  lat: number,
  lon: number,
  timezone: string,
): Place => ({
  name,
  detail,
  lat,
  lon,
  timezone,
})

const CHEYENNE = place('Cheyenne', 'Wyoming, US', 41.13998, -104.82025, 'America/Denver')
const SALT_LAKE = place('Salt Lake City', 'Utah, US', 40.75962, -111.8868, 'America/Denver')
const DALLAS = place('Dallas', 'Texas, US', 32.77627, -96.79686, 'America/Chicago')
const HOUSTON = place('Houston', 'Texas, US', 29.75894, -95.3677, 'America/Chicago')
const CHICAGO = place('Chicago', 'Illinois, US', 41.87556, -87.62442, 'America/Chicago')
const DENVER = place('Denver', 'Colorado, US', 39.73924, -104.98486, 'America/Denver')

export interface Example extends Pick<Trip, 'origin' | 'destination' | 'loadLb'> {
  label: string
  note: string
  storm?: boolean
}

export const EXAMPLES: Example[] = [
  {
    label: 'Cheyenne to Salt Lake City',
    note: 'Live weather on windy I-80',
    origin: CHEYENNE,
    destination: SALT_LAKE,
    loadLb: 42_000,
  },
  {
    label: 'Dallas to Houston',
    note: 'Simulated storm on I-45',
    origin: DALLAS,
    destination: HOUSTON,
    loadLb: 38_000,
    storm: true,
  },
  {
    label: 'Chicago to Denver',
    note: 'Live weather, 1,000 miles',
    origin: CHICAGO,
    destination: DENVER,
    loadLb: 25_000,
  },
]
