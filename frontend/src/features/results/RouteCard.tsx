import { TriangleAlert } from 'lucide-react'

import type { Level, Route } from '../../api/types'
import { routeName } from '../../lib/explain'
import { duration, miles, weekdayClock } from '../../lib/format'
import { LEVEL_LABEL, LEVELS } from '../../lib/risk'
import { RiskStrip } from './RiskStrip'
import { RoadShields } from './RoadShield'

interface Props {
  route: Route
  fastest: number
  recommended: boolean
  selected: boolean
  onSelect: () => void
}

export function RouteCard({ route, fastest, recommended, selected, onSelect }: Props) {
  const last = route.checkpoints[route.checkpoints.length - 1]
  const slower = route.seconds - fastest
  return (
    <li>
      <button className="route-card" aria-pressed={selected} onClick={onSelect}>
        <span className="route-id">{route.id}</span>
        <span className="route-name">
          <RoadShields roads={route.roads} />
          <span className="visually-hidden">{routeName(route)}</span>
          {recommended && <em>Best</em>}
          {route.alerts.some((alert) => alert.is_warning) && (
            <TriangleAlert className="route-warning" aria-label="Official warning on this route" />
          )}
        </span>
        <span className="route-time">
          {duration(route.seconds)}
          <small>
            {slower < 60 ? 'Fastest' : `+${duration(slower)}`}, {miles(route.miles)}
          </small>
        </span>
        <RiskStrip route={route} />
        <span className="route-risk">
          <span>{describeExposure(route)}</span>
          <span>Arrive {weekdayClock(last.eta, last.timezone)}</span>
          {route.exposure.average !== null && (
            <small>Average risk {route.exposure.average.toFixed(2)} of 4</small>
          )}
          <small>{peakGust(route)}</small>
        </span>
      </button>
    </li>
  )
}

/** The worst two levels met and for how long, for example "12 mi Severe, 40 mi High". */
function describeExposure({ exposure }: Route) {
  const listed: Level[] = [...LEVELS.slice(1).reverse(), 'no_data']
  const met = listed.filter((level) => exposure.miles[level] > 0)
  if (met.length === 0) return 'Low risk all the way'
  return met
    .slice(0, 2)
    .map((level) => `${miles(exposure.miles[level])} ${LEVEL_LABEL[level]}`)
    .join(', ')
}

function peakGust({ checkpoints }: Route) {
  const gusts = checkpoints.flatMap(({ weather }) => (weather ? [weather.gust] : []))
  return gusts.length ? `Gusts to ${Math.round(Math.max(...gusts))} mph` : ''
}
