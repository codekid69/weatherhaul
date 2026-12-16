import type { Level, Plan, Route } from '../api/types'
import { duration, miles } from './format'
import { LEVEL_LABEL } from './risk'

export const routeName = (route: Route) => route.roads.join(' and ') || `Route ${route.id}`

/**
 * Routes within 0.1 of average risk count as equally safe, so a faster route can beat one that is
 * marginally calmer. Say so, rather than let the driver find it in the list.
 */
export function calmerAlternative({ routes }: Plan): string | null {
  const [best, ...rest] = routes
  const risk = (route: Route) => route.exposure.average ?? Infinity
  const calmer = rest
    .filter((route) => risk(route) < risk(best) - 0.005 && route.seconds > best.seconds)
    .filter((route) =>
      // An average can hide a short, dangerous stretch. That is not calmer.
      WORRYING.every((level) => route.exposure.miles[level] <= best.exposure.miles[level]),
    )
    .sort((a, b) => risk(a) - risk(b))[0]
  if (!calmer) return null
  return `Route ${calmer.id} is slightly calmer but takes ${duration(calmer.seconds - best.seconds)} longer.`
}

const WORRYING: Level[] = ['no_travel', 'severe', 'high', 'no_data']

/** One sentence on why the first route beat the fastest other one, as a driver would ask it. */
export function explainChoice({ routes, compared_with, decided_by }: Plan): string {
  const [best] = routes
  const next = routes.find((route) => route.id === compared_with)
  if (!next) return 'This is the only sensible route between these places.'
  const other = `route ${next.id}`

  switch (decided_by) {
    case 'no_travel_miles':
      return `${fewer(best, next, 'no_travel')} than ${other}${timeCost(best, next)}.`
    case 'severe_miles':
      return `${fewer(best, next, 'severe')} than ${other}${timeCost(best, next)}.`
    case 'high_miles':
      return `${fewer(best, next, 'high')} than ${other}${timeCost(best, next)}.`
    case 'no_data_miles':
      return `More of this route has a forecast than ${other}.`
    case 'average_risk':
      return `Lower average risk than ${other}${timeCost(best, next)}.`
    case 'travel_time':
      return `Weather risk is about the same as ${other}, and this is ${duration(next.seconds - best.seconds)} faster.`
    default:
      return `Risk and travel time match ${other}.`
  }
}

function fewer(best: Route, next: Route, level: Level) {
  const gap = next.exposure.miles[level] - best.exposure.miles[level]
  return `${miles(gap).replace(' mi', '')} fewer ${LEVEL_LABEL[level]} miles`
}

function timeCost(best: Route, next: Route) {
  const extra = best.seconds - next.seconds
  if (Math.abs(extra) < 60) return ', in the same time'
  return extra > 0 ? `, for ${duration(extra)} more driving` : `, and ${duration(extra)} faster`
}
