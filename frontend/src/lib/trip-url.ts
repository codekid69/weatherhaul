import type { Place, Trip } from '../api/types'

/** The trip lives in the address bar, so a plan can be reloaded, bookmarked or sent to a driver. */
export function writeTrip(trip: Trip) {
  const params = new URLSearchParams({
    from: encodePlace(trip.origin),
    to: encodePlace(trip.destination),
    depart: trip.departure,
    load: String(trip.loadLb),
    every: String(trip.intervalMi),
    ...(trip.storm && { storm: String(Number(trip.storm)) }),
    ...(trip.restBreaks && { rest: '1' }),
  })
  history.replaceState(null, '', `?${params}`)
}

export function readTrip(): Trip | null {
  const params = new URLSearchParams(location.search)
  const origin = decodePlace(params.get('from'))
  const destination = decodePlace(params.get('to'))
  const departure = params.get('depart')
  if (!origin || !destination || !departure) return null
  return {
    origin,
    destination,
    departure,
    loadLb: Number(params.get('load')) || 0,
    intervalMi: Number(params.get('every')) || 25,
    storm: readStorm(Number(params.get('storm'))),
    restBreaks: params.get('rest') === '1',
  }
}

const readStorm = (value: number) => (value > 1 ? value : value === 1)

const encodePlace = (p: Place) => [p.lat, p.lon, p.timezone, p.name, p.detail].join('|')

function decodePlace(text: string | null): Place | null {
  const [lat, lon, timezone, name, detail = ''] = text?.split('|') ?? []
  if (!name || !Number(lat) || !Number(lon)) return null
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone })
  } catch {
    return null
  }
  return { lat: Number(lat), lon: Number(lon), timezone, name, detail }
}
