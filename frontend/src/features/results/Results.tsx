import './results.css'

import type { Focus } from '../../App'
import type { Plan, Route } from '../../api/types'
import { RouteActions } from '../drive/RouteActions'
import { Alerts } from './Alerts'
import { CheckpointTable } from './CheckpointTable'
import { RouteCard } from './RouteCard'
import { VerdictSign } from './VerdictSign'

interface Props {
  plan: Plan
  selected: Route
  focus: Focus | null
  takeFocus: boolean
  onLeaveAt: (departure: number) => void
  onAddRest: () => void
  locating: boolean
  onStart: () => void
  onPreview: () => void
  onSelect: (id: string) => void
  onFocus: (focus: Focus | null) => void
}

export function Results(props: Props) {
  const { plan, selected, focus, takeFocus, locating } = props
  const { onLeaveAt, onAddRest, onStart, onPreview, onSelect, onFocus } = props
  const { trip, routes } = plan
  const fastest = Math.min(...routes.map((route) => route.seconds))

  return (
    <>
      <VerdictSign plan={plan} takeFocus={takeFocus} onLeaveAt={onLeaveAt} />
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
      <RouteActions route={selected} locating={locating} onStart={onStart} onPreview={onPreview} />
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
      {!trip.rest_breaks && routes[0].driving_seconds > MAX_SHIFT && (
        <div className="notice notice-action">
          <p>Over 11 hours of driving. One driver must stop to rest, which moves every arrival.</p>
          <button className="button-quiet" onClick={onAddRest}>
            Add rest breaks
          </button>
        </div>
      )}
      <Alerts route={selected} trip={trip} />
      <CheckpointTable route={selected} focus={focus} onFocus={onFocus} />
      <footer className="sources">
        <p>
          {trip.simulated ? 'Weather is simulated.' : `Weather: ${trip.weather_source}.`} Forecast
          points are about {cellMiles(trip.forecast_cell_deg)} miles apart. Wind in mph, rain and
          snow in inches an hour.{' '}
          {trip.rest_breaks
            ? 'Arrivals include rest breaks for one driver.'
            : 'Arrivals assume driving without rest breaks.'}
        </p>
      </footer>
    </>
  )
}

/** A forecast cell's height. Cells grow on long trips to stay within the free weather service. */
const cellMiles = (degrees: number) => Math.round(degrees * 69)

const MAX_SHIFT = 11 * 3600 // seconds one driver may drive before 10 hours off
