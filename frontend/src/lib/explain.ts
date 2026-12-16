import type { Level, Plan, Route } from '../api/types'
import { duration, miles } from './format'
import { LEVEL_LABEL } from './risk'

export const routeName = (route: Route) => route.roads.join(' and ') || `Route ${route.id}`

/** One sentence on why the first route beat the second, in terms a driver would use. */
export function explainChoice({ routes, decided_by }: Plan): string {
  const [best, next] = routes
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
