import type { Road } from '../lib/road'

export type Level = 'no_data' | 'low' | 'moderate' | 'high' | 'severe' | 'no_travel'
export type Cause = 'wind' | 'rain' | 'snow'
export type Verdict = 'go' | 'caution' | 'stop'
export type LngLat = [number, number]

export interface Place {
  name: string
  detail: string
  lat: number
  lon: number
  timezone: string
}

export interface Weather {
  wind: number
  gust: number
  rain: number
  snow: number
}

export interface Checkpoint {
  mile: number
  position: LngLat
  eta: number
  timezone: string
  level: Level
  cause: Cause | null
  load_rule: boolean
  weather: Weather | null
  /** The stretch of road this checkpoint speaks for, cut from the route's line. */
  path: LngLat[]
}

/** An official alert in force where and when the truck passes. */
export interface Alert {
  event: string
  is_warning: boolean
  first_mile: number
  last_mile: number
  until: number | null
  url: string
}

export type Turn =
  | 'depart'
  | 'straight'
  | 'left'
  | 'right'
  | 'slight-left'
  | 'slight-right'
  | 'u-turn'
  | 'merge'
  | 'roundabout'
  | 'arrive'

export interface Direction {
  mile: number
  turn: Turn
  text: string
}

export interface Route {
  id: string
  roads: string[]
  miles: number
  /** Departure to arrival, including rest breaks when asked for. */
  seconds: number
  driving_seconds: number
  alerts: Alert[]
  exposure: { worst: Level; average: number | null; miles: Record<Level, number> }
  checkpoints: Checkpoint[]
  road: Road
  directions: Direction[]
}

/** Values where Moderate, High, Severe and No Travel begin. */
export type Thresholds = [number, number, number, number]

export interface Heatmap {
  south: number
  west: number
  step: number
  rows: number
  columns: number
  /** Grid index (row * columns + column) of each value below. */
  nodes: number[]
  /** Checkpoint forecasts. Their values follow the grid's in each list below. */
  road_points: LngLat[]
  start: number
  hours: number
  /** [hour][grid node, then road point] */
  wind: (number | null)[][]
  rain: (number | null)[][]
  snow: (number | null)[][]
}

export type Criterion =
  | 'no_travel_miles'
  | 'severe_miles'
  | 'high_miles'
  | 'no_data_miles'
  | 'average_risk'
  | 'travel_time'

export interface Plan {
  trip: {
    departure: number
    origin_timezone: string
    destination_timezone: string
    load_lb: number
    interval_mi: number
    simulated: boolean
    rest_breaks: boolean
    alerts_checked: boolean
    truck_aware: boolean
    weather_source: string
    forecast_cell_deg: number
  }
  verdict: Verdict
  /** The first hour in the next day that gives a better verdict, if this one is not "go". */
  later_departure: { departure: number; route: string; verdict: Verdict } | null
  /** The fastest other route, and the criterion on which the first route beats it. */
  compared_with: string | null
  decided_by: Criterion | null
  /** Best first. */
  routes: Route[]
  thresholds: Record<Cause, Thresholds>
  heatmap: Heatmap
}

export interface Trip {
  origin: Place
  destination: Place
  /** Clock time at the origin, as "YYYY-MM-DDTHH:mm". */
  departure: string
  loadLb: number
  intervalMi: number
  /** Simulate a storm. A number is the departure it was first drawn for. */
  storm: boolean | number
  restBreaks: boolean
  /** Degrees, when planning from a moving truck. */
  heading?: number
}

export interface Example {
  origin: Place
  destination: Place
  /** The most serious official alert along the way right now, if any. */
  alert: string | null
}

/** Road attributes, in miles from the start of the line asked about. */
export interface RoadAhead {
  from: number
  to: number
  speed_limit: number | null
  level: 'ground' | 'bridge' | 'tunnel'
  /** Steepest percent, negative downhill. 0 when it is not steep enough to sign. */
  grade: number
}
