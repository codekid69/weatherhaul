import { readRoad, stretch } from '../lib/road'
import type { Checkpoint, Example, LngLat, Place, Plan, RoadAhead, Route, Trip } from './types'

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

/** What is at an exact spot, for a dropped pin or the phone's own position. */
export async function nameSpot([lon, lat]: LngLat, signal?: AbortSignal): Promise<Place> {
  const body = await get<{ place: Place }>('/api/spot', { at: `${lat},${lon}` }, signal)
  return body.place
}

export async function fetchExamples(signal?: AbortSignal): Promise<Example[]> {
  const body = await get<{ examples: Example[] }>('/api/examples', {}, signal)
  return body.examples
}

export async function fetchRoadAhead(line: string, signal?: AbortSignal): Promise<RoadAhead[]> {
  const body = await get<{ stretches: RoadAhead[] }>('/api/road-ahead', { line }, signal)
  return body.stretches
}

type RouteJson = Omit<Route, 'road' | 'checkpoints'> & {
  line: string
  checkpoints: Omit<Checkpoint, 'path'>[]
}

export async function fetchPlan(trip: Trip, signal?: AbortSignal): Promise<Plan> {
  const plan = await get<Omit<Plan, 'routes'> & { routes: RouteJson[] }>(
    '/api/plan',
    {
      origin: `${trip.origin.lat},${trip.origin.lon}`,
      destination: `${trip.destination.lat},${trip.destination.lon}`,
      departure: trip.departure,
      load_lb: String(trip.loadLb),
      interval: String(trip.intervalMi),
      ...(trip.storm && { storm: String(Number(trip.storm)) }),
      ...(trip.restBreaks && { rest: '1' }),
      ...(trip.heading !== undefined && { heading: String(Math.round(trip.heading)) }),
    },
    signal,
  )
  return { ...plan, routes: plan.routes.map(readRoute) }
}

/** Give each checkpoint its stretch of road: up to halfway to its neighbours. */
function readRoute({ line, checkpoints, ...route }: RouteJson): Route {
  const road = readRoad(line, route.miles)
  const edge = (i: number) => (checkpoints[i - 1].mile + checkpoints[i].mile) / 2
  return {
    ...route,
    road,
    checkpoints: checkpoints.map((checkpoint, i) => ({
      ...checkpoint,
      path: stretch(road, i ? edge(i) : 0, i < checkpoints.length - 1 ? edge(i + 1) : route.miles),
    })),
  }
}
