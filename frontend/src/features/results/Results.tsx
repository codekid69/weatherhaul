import './results.css'

import type { Focus } from '../../App'
import type { Plan, Route } from '../../api/types'
import type { Playhead } from '../../lib/playhead'
import { CheckpointTable } from './CheckpointTable'
import { RouteCard } from './RouteCard'
import { VerdictSign } from './VerdictSign'

interface Props {
  plan: Plan
  selected: Route
  focus: Focus | null
  playhead: Playhead
  onSelect: (id: string) => void
  onFocus: (focus: Focus | null) => void
}

export function Results({ plan, selected, focus, playhead, onSelect, onFocus }: Props) {
  const { trip, routes } = plan
  const fastest = Math.min(...routes.map((route) => route.seconds))

  function focusCheckpoint(next: Focus | null) {
    onFocus(next)
    // Show the weather at the moment the truck gets there.
    if (next) playhead.set((selected.checkpoints[next.checkpoint].eta - trip.departure) / 3600)
  }

  return (
    <>
      <VerdictSign plan={plan} />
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
      <CheckpointTable route={selected} focus={focus} onFocus={focusCheckpoint} />
      <footer className="sources">
        <p>
          {trip.simulated ? 'Weather is simulated.' : `Weather: ${trip.weather_source}.`} Wind in
          mph, rain and snow in inches an hour. Times are driving time and do not include rest
          breaks.
        </p>
      </footer>
    </>
  )
}
