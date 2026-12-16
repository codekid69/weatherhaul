import './results.css'

import type { Focus } from '../../App'
import type { Plan, Route } from '../../api/types'
import { CheckpointTable } from './CheckpointTable'
import { RouteCard } from './RouteCard'
import { VerdictSign } from './VerdictSign'

interface Props {
  plan: Plan
  selected: Route
  focus: Focus | null
  takeFocus: boolean
  onSelect: (id: string) => void
  onFocus: (focus: Focus | null) => void
}

export function Results({ plan, selected, focus, takeFocus, onSelect, onFocus }: Props) {
  const { trip, routes } = plan
  const fastest = Math.min(...routes.map((route) => route.seconds))

  return (
    <>
      <VerdictSign plan={plan} takeFocus={takeFocus} />
      <ul className="routes" aria-label="Routes, best first">
        {routes.map((route, i) => (
          <RouteCard
            key={route.id}
            route={route}
            fastest={fastest}
            recommended={i === 0 && plan.verdict !== 'stop'}
            selected={route.id === selected.id}
            onSelect={() => onSelect(route.id)}
          />
        ))}
      </ul>
      {routes.length < 3 && (
        <p className="notice">
          Only {routes.length} sensible {routes.length === 1 ? 'route exists' : 'routes exist'}{' '}
          here. Others are over 40% slower or repeat the same road.
        </p>
      )}
      {!trip.truck_aware && (
        <p className="notice">
          This trip uses general road routing. Check bridge heights and truck restrictions yourself.
        </p>
      )}
      <CheckpointTable route={selected} focus={focus} onFocus={onFocus} />
      <footer className="sources">
        <p>
          {trip.simulated ? 'Weather is simulated.' : `Weather: ${trip.weather_source}.`} Forecast
          points are about {cellMiles(trip.forecast_cell_deg)} miles apart. Wind in mph, rain and
          snow in inches an hour. Times are driving time and do not include rest breaks.
        </p>
      </footer>
    </>
  )
}

/** A forecast cell's height. Cells grow on long trips to stay within the free weather service. */
const cellMiles = (degrees: number) => Math.round(degrees * 69)
