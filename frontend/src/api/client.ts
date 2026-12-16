import type { Place, Plan, Trip } from './types'

export type TripField = 'origin' | 'destination' | 'departure' | 'load_lb' | 'interval'
export type FieldErrors = Partial<Record<TripField, string>>

export class ApiError extends Error {
  readonly fields: FieldErrors

  constructor(message: string, fields: FieldErrors = {}) {
    super(message)
    this.fields = fields
  }
}

async function get<T>(path: string, params: Record<string, string>, signal?: AbortSignal) {
  let response: Response
  try {
    response = await fetch(`${path}?${new URLSearchParams(params)}`, { signal })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new ApiError('Could not reach the server. Check your connection and try again.')
  }
  const body = await response.json().catch(() => null)
  if (response.ok && body) return body as T
  throw new ApiError(
    body?.error?.message ?? 'The server took too long to answer. Try again.',
    body?.error?.fields,
  )
}

export async function searchPlaces(query: string, signal?: AbortSignal): Promise<Place[]> {
  const body = await get<{ places: Place[] }>('/api/places', { q: query }, signal)
  return body.places
}

export function fetchPlan(trip: Trip, signal?: AbortSignal): Promise<Plan> {
  return get<Plan>(
    '/api/plan',
    {
      origin: `${trip.origin.lat},${trip.origin.lon}`,
      destination: `${trip.destination.lat},${trip.destination.lon}`,
      departure: trip.departure,
      load_lb: String(trip.loadLb),
      interval: String(trip.intervalMi),
      ...(trip.storm && { storm: '1' }),
    },
    signal,
  )
}
