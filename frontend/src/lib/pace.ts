import type { Cause, Checkpoint, Level, LngLat, Plan, Route } from '../api/types'
import { LEVELS, severity } from './risk'

const CAUSES: Cause[] = ['wind', 'rain', 'snow']
const HIGH = LEVELS.indexOf('high')
const LONGEST_WAIT = 12 // hours

/** Risk at a checkpoint for any moment, from the hourly forecast the heatmap already holds. */
export function riskAt(
  { heatmap, thresholds }: Pick<Plan, 'heatmap' | 'thresholds'>,
  [lon, lat]: LngLat,
  moment: number,
): { level: Level; cause: Cause } | null {
  let nearest = 0
  let best = Infinity
  heatmap.road_points.forEach(([x, y], i) => {
    const gap = (x - lon) ** 2 + (y - lat) ** 2
    if (gap < best) [best, nearest] = [gap, i]
  })
  const column = heatmap.nodes.length + nearest
  const hour = (moment - heatmap.start) / 3600
  const [before, after] = [Math.floor(hour), Math.ceil(hour)]
  if (before < 0 || after > heatmap.hours) return null

  let worst = { level: 0, cause: 'wind' as Cause }
  for (const cause of CAUSES) {
    const [a, b] = [heatmap[cause][before][column], heatmap[cause][after][column]]
    if (a === null || b === null) return null
    // As the server does it: wind changes evenly, rain and snow belong to the hour being driven.
    const value = cause === 'wind' ? Math.round((a + (b - a) * (hour - before)) * 10) / 10 : b
    const level = Math.floor(severity(value, thresholds[cause]))
    if (level > worst.level) worst = { level, cause }
  }
  return { level: LEVELS[worst.level], cause: worst.cause }
}

export interface Hazard {
  checkpoint: Checkpoint
  level: Level
  cause: Cause
  inMiles: number
  eta: number
  /** Hours of waiting that bring it down to Moderate or less. Null when none within 12 do. */
  wait: number | null
}

/**
 * The weather that matters most ahead at the current speed.
 *
 * Driving faster or slower than planned changes the hour a truck reaches a place, and so the
 * weather it meets there. Returns the first High or worse, else the first Moderate.
 */
export function hazardAhead(
  plan: Plan,
  route: Route,
  mile: number,
  now: number,
  mph: number,
): Hazard | null {
  // The plan knows which stretches are slow. Keep its shape and scale it to this truck.
  const planned = plannedTimeAt(route, mile)
  const stretch = plannedPace(route, mile) / mph
  let first: Hazard | null = null
  for (const checkpoint of route.checkpoints) {
    if (checkpoint.mile <= mile) continue
    const inMiles = checkpoint.mile - mile
    const eta = now + (checkpoint.eta - planned) * stretch
    const risk = riskAt(plan, checkpoint.position, eta)
    if (!risk || risk.level === 'low') continue
    const hazard = { checkpoint, ...risk, inMiles, eta, wait: null }
    if (LEVELS.indexOf(risk.level) >= HIGH)
      return { ...hazard, wait: shortestWait(plan, checkpoint, eta) }
    first ??= hazard
  }
  return first
}

function shortestWait(plan: Plan, { position }: Checkpoint, eta: number): number | null {
  for (let hours = 1; hours <= LONGEST_WAIT; hours++) {
    const later = riskAt(plan, position, eta + hours * 3600)
    if (later && LEVELS.indexOf(later.level) < HIGH) return hours
  }
  return null
}

/** Planned time at any mile, in unix seconds. */
export function plannedTimeAt({ checkpoints }: Route, mile: number): number {
  const after = checkpoints.findIndex((checkpoint) => checkpoint.mile >= mile)
  if (after === -1) return checkpoints[checkpoints.length - 1].eta
  if (after === 0) return checkpoints[0].eta
  const [a, b] = [checkpoints[after - 1], checkpoints[after]]
  return a.eta + ((b.eta - a.eta) * (mile - a.mile)) / (b.mile - a.mile)
}

/** Average planned speed around a mile, in mph. */
export function plannedPace({ checkpoints }: Route, mile: number): number {
  const after = Math.max(
    1,
    checkpoints.findIndex((checkpoint) => checkpoint.mile > mile),
  )
  const [a, b] = [checkpoints[after - 1], checkpoints[after]]
  return ((b.mile - a.mile) / (b.eta - a.eta)) * 3600
}
