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
  /** The stretch of road this checkpoint speaks for. Neighbouring paths join up. */
  path: LngLat[]
}

export interface Route {
  id: string
  roads: string[]
  miles: number
  seconds: number
  exposure: { worst: Level; average: number | null; miles: Record<Level, number> }
  checkpoints: Checkpoint[]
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
  start: number
  hours: number
  /** [hour][node] */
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
    truck_aware: boolean
    weather_source: string
    forecast_cell_deg: number
  }
  verdict: Verdict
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
  storm: boolean
}
