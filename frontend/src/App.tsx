import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { lazy, Suspense, useMemo, useState } from 'react'

import { ApiError, fetchPlan } from './api/client'
import type { Trip } from './api/types'
import { Results } from './features/results/Results'
import { Timeline } from './features/timeline/Timeline'
import { TripForm } from './features/trip-form/TripForm'
import { TripSummary } from './features/trip-form/TripSummary'
import type { HeatmapLayer } from './lib/heatmap'
import { Playhead } from './lib/playhead'
import { readTrip, writeTrip } from './lib/trip-url'

// MapLibre is most of the bundle. Loading it apart lets the form appear first.
const TripMap = lazy(() => import('./features/map/TripMap'))

export interface Focus {
  routeId: string
  checkpoint: number
}

export function App() {
  const [trip, setTrip] = useState<Trip | null>(readTrip)
  const [editing, setEditing] = useState(!trip)
  const [submitted, setSubmitted] = useState(false)
  const [selectedId, setSelectedId] = useState('A')
  const [focus, setFocus] = useState<Focus | null>(null)
  const [layer, setLayer] = useState<HeatmapLayer>('risk')
  const [playhead] = useState(() => new Playhead())

  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ['plan', trip],
    queryFn: ({ signal }) => fetchPlan(trip!, signal),
    enabled: trip !== null,
    staleTime: 10 * 60 * 1000,
    placeholderData: keepPreviousData,
  })
  const plan = data
  const failure = plan || !error ? null : toApiError(error)
  const selected = useMemo(
    () => plan?.routes.find((route) => route.id === selectedId) ?? plan?.routes[0],
    [plan, selectedId],
  )

  function planTrip(next: Trip) {
    setTrip(next)
    writeTrip(next)
    setEditing(false)
    setSubmitted(true)
    setSelectedId('A')
    setFocus(null)
    playhead.set(0)
    if (JSON.stringify(next) === JSON.stringify(trip) && failure) void refetch()
  }

  function selectRoute(id: string) {
    setSelectedId(id)
    setFocus(null)
  }

  /** Open a checkpoint and move the weather to the moment the truck gets there. */
  function focusCheckpoint(next: Focus | null) {
    setFocus(next)
    if (!next || !plan) return
    setSelectedId(next.routeId)
    const route = plan.routes.find(({ id }) => id === next.routeId)!
    playhead.set((route.checkpoints[next.checkpoint].eta - plan.trip.departure) / 3600)
  }

  const showForm = editing || !trip || failure !== null

  return (
    <div className="app" data-planned={plan ? '' : undefined}>
      <aside className="panel">
        <header className="masthead">
          <h1>Weatherhaul</h1>
          <p>Truck routes ranked by the weather you will meet</p>
        </header>
        {showForm ? (
          <TripForm
            initial={trip}
            fieldErrors={failure?.fields}
            busy={isFetching}
            onSubmit={planTrip}
            onCancel={trip && plan ? () => setEditing(false) : undefined}
          />
        ) : (
          <TripSummary trip={trip} onEdit={() => setEditing(true)} />
        )}
        {failure && !isFetching && (
          <div className="notice notice-error" role="alert">
            <p>{failure.message}</p>
            {Object.keys(failure.fields).length === 0 && (
              <button className="button-quiet" onClick={() => void refetch()}>
                Try again
              </button>
            )}
          </div>
        )}
        {isFetching && (
          <div className="progress" role="status">
            <div className="progress-road" aria-hidden="true" />
            <p>Comparing three routes and checking the weather at every checkpoint.</p>
            <p className="muted">Usually a few seconds. Coast to coast takes about ten.</p>
          </div>
        )}
        {plan && selected && trip && !isFetching && (
          <Results
            plan={plan}
            selected={selected}
            focus={focus}
            takeFocus={submitted}
            onSelect={selectRoute}
            onFocus={focusCheckpoint}
          />
        )}
      </aside>

      <main className="stage">
        <Suspense fallback={<div className="map-loading" />}>
          <TripMap
            plan={plan}
            selected={selected}
            focus={focus}
            layer={layer}
            playhead={playhead}
            dimmed={isFetching}
            onLayerChange={setLayer}
            onSelect={selectRoute}
            onFocus={focusCheckpoint}
          />
        </Suspense>
        {plan && selected && (
          <Timeline
            key={plan.trip.departure}
            plan={plan}
            selected={selected}
            playhead={playhead}
            onSelect={selectRoute}
          />
        )}
      </main>
    </div>
  )
}

const toApiError = (error: Error) =>
  error instanceof ApiError ? error : new ApiError('Something went wrong. Try again.')
