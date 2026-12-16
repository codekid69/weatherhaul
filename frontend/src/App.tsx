import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { WifiOff } from 'lucide-react'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'

import { ApiError, fetchPlan } from './api/client'
import type { LngLat, Place, Plan, Route, Trip } from './api/types'
import { DriveHud } from './features/drive/DriveHud'
import { Brand } from './Brand'
import type { PinRequest } from './features/map/PinPicker'
import { MapBoundary } from './features/map/MapBoundary'
import { Results } from './features/results/Results'
import { Timeline } from './features/timeline/Timeline'
import { TripForm } from './features/trip-form/TripForm'
import { TripSummary } from './features/trip-form/TripSummary'
import type { HeatmapLayer } from './lib/heatmap'
import { useOnline } from './lib/device'
import { Drive, type DriveSource, findMe, NEAR_ROUTE_MILES, sameRoads } from './lib/drive'
import { explainChoice } from './lib/explain'
import { inputTime, miles } from './lib/format'
import { useMapOptions } from './lib/map-options'
import { Playhead } from './lib/playhead'
import { locate } from './lib/road'
import { smoothly } from './lib/smoothly'
import { readTrip, writeTrip } from './lib/trip-url'
import { usePhone } from './lib/usePhone'

// MapLibre is most of the bundle. Loading it apart lets the form appear first.
const loadMap = () => import('./features/map/TripMap')
const TripMap = lazy(loadMap)

export interface Focus {
  routeId: string
  checkpoint: number
}

const RECHECK_EVERY = 10 * 60 * 1000

export function App() {
  const [trip, setTrip] = useState<Trip | null>(readTrip)
  const [editing, setEditing] = useState(!trip)
  const [submitted, setSubmitted] = useState(false)
  const [selectedId, setSelectedId] = useState('A')
  const [focus, setFocus] = useState<Focus | null>(null)
  const [layer, setLayer] = useState<HeatmapLayer>('risk')
  const [playhead] = useState(() => new Playhead())
  const isPhone = usePhone()
  const isOnline = useOnline()
  const [mapOptions, changeMapOptions] = useMapOptions()
  const [drive, setDrive] = useState<Drive | null>(null)
  const [pinRequest, setPinRequest] = useState<PinRequest | null>(null)
  const [following, setFollowing] = useState(true)
  const [locating, setLocating] = useState(false)
  const [drivePlan, setDrivePlan] = useState<Plan | null>(null)
  const [offer, setOffer] = useState<{ route: Route; why: string } | null>(null)
  const [recheck, setRecheck] = useState<{ busy: boolean; at: number | null }>({
    busy: false,
    at: null,
  })
  const [previewReason, setPreviewReason] = useState<string | null>(null)

  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ['plan', trip],
    queryFn: ({ signal }) => fetchPlan(trip!, signal),
    enabled: trip !== null,
    staleTime: 10 * 60 * 1000,
    placeholderData: keepPreviousData,
  })
  const plan = drivePlan ?? data
  const failure = plan || !error ? null : toApiError(error)
  const selected = useMemo(
    () => plan?.routes.find((route) => route.id === selectedId) ?? plan?.routes[0],
    [plan, selectedId],
  )

  /** Hands the map over for choosing a spot. Null when the driver thinks better of it. */
  function pickOnMap(label: PinRequest['label'], near: Place | null) {
    return new Promise<Place | null>((resolve) => {
      const done = (place: Place | null) => {
        setPinRequest(null)
        resolve(place)
      }
      setPinRequest({ label, near, done })
    })
  }

  function planTrip(next: Trip) {
    smoothly(() => showPlan(next))
  }

  function showPlan(next: Trip) {
    setTrip(next)
    writeTrip(next)
    setEditing(false)
    setSubmitted(true)
    setSelectedId('A')
    setFocus(null)
    scrollTo({ top: 0 })
    playhead.set(0)
    if (JSON.stringify(next) === JSON.stringify(trip) && failure) void refetch()
  }

  function selectRoute(id: string) {
    setSelectedId(id)
    setFocus(null)
  }

  useEffect(() => drive?.start(), [drive])

  // While following a real truck, look again every ten minutes.
  const latestRecheck = useRef(recheckDrive)
  useEffect(() => void (latestRecheck.current = recheckDrive))
  useEffect(() => {
    if (drive?.source !== 'gps') return
    const timer = setInterval(() => void latestRecheck.current(), RECHECK_EVERY)
    return () => clearInterval(timer)
  }, [drive])

  function beginDrive(
    route: Route,
    source: DriveSource,
    start?: LngLat,
    reason: string | null = null,
  ) {
    smoothly(() => {
      setFocus(null)
      setFollowing(true)
      setPreviewReason(reason)
      setDrive(new Drive(route, source, start))
    })
  }

  /** Follow the truck if it is near the route. Otherwise show the drive, and say why. */
  async function startTrip(route: Route) {
    setLocating(true)
    const me = await findMe()
    setLocating(false)
    if (me === 'off')
      return beginDrive(
        route,
        'preview',
        undefined,
        'Turn on location to follow your real position.',
      )
    const { offMiles } = locate(route.road, me)
    if (offMiles > NEAR_ROUTE_MILES)
      return beginDrive(route, 'preview', undefined, `You are ${miles(offMiles)} from this route.`)
    beginDrive(route, 'gps', me)
  }

  function endDrive() {
    smoothly(() => {
      setDrive(null)
      setDrivePlan(null)
      setOffer(null)
      setRecheck({ busy: false, at: null })
      setSelectedId('A')
    })
    playhead.set(0)
  }

  /**
   * Plans again from where the truck is, with the newest forecast. The drive carries on along the
   * same roads. If another route is now better it is offered, never taken without asking.
   */
  async function recheckDrive() {
    if (!drive || !trip || recheck.busy) return
    setRecheck({ ...recheck, busy: true })
    const { position, mile, heading } = drive.get()
    const [lon, lat] = position
    // The server reads departure as a clock at the origin, so use the zone of this stretch.
    const { checkpoints } = drive.route
    const { timezone } = checkpoints.find((point) => point.mile >= mile) ?? checkpoints[0]
    try {
      const fresh = await fetchPlan({
        ...trip,
        origin: { name: 'Current location', detail: '', lat, lon, timezone },
        departure: inputTime(new Date(), timezone),
        storm: false,
        heading,
      })
      const [best] = fresh.routes
      const current = fresh.routes.find((route) => sameRoads(drive.route, route))
      const follow = current ?? best // off the old route, the best new one is the route
      drive.switchRoute(follow)
      setDrivePlan(fresh)
      setSelectedId(follow.id)
      setOffer(follow === best ? null : { route: best, why: explainChoice(fresh) })
      setRecheck({ busy: false, at: Date.now() / 1000 })
    } catch {
      setRecheck({ ...recheck, busy: false }) // no signal: keep the plan we have
    }
  }

  function switchToOffer() {
    if (!drive || !offer) return
    drive.switchRoute(offer.route)
    setSelectedId(offer.route.id)
    setOffer(null)
  }

  /** Open a checkpoint and move the weather to the moment the truck gets there. */
  function focusCheckpoint(next: Focus | null) {
    setFocus(next)
    if (!next || !plan) return
    setSelectedId(next.routeId)
    const route = plan.routes.find(({ id }) => id === next.routeId)!
    if (isPhone) scrollTo({ top: 0, behavior: 'smooth' }) // back to the map
    playhead.glideTo((route.checkpoints[next.checkpoint].eta - plan.trip.departure) / 3600)
  }

  useEffect(() => {
    document.title = trip
      ? `${trip.origin.name} to ${trip.destination.name} | Weatherhaul`
      : 'Weatherhaul: weather-aware truck routing'
  }, [trip])

  // A phone has no room for a map next to the form, so it waits for a trip. Its code is fetched
  // in the meantime, once the form has finished loading.
  useEffect(() => {
    const timer = setTimeout(() => void loadMap().catch(() => {}), 1500)
    return () => clearTimeout(timer)
  }, [])

  const showForm = editing || !trip || failure !== null

  return (
    <div
      className="app"
      data-view={drive ? 'drive' : pinRequest ? 'pick' : showForm ? 'form' : 'plan'}
    >
      <aside className="panel">
        <header className="masthead">
          <Brand />
          {!plan && <p>Truck routes ranked by the weather you will meet</p>}
        </header>
        {!isOnline && (
          <p className="notice" role="status">
            <WifiOff aria-hidden="true" /> No connection. Saved trips still open, with the forecast
            as it was.
          </p>
        )}
        {showForm ? (
          <TripForm
            initial={trip}
            fieldErrors={failure?.fields}
            busy={isFetching}
            onSubmit={planTrip}
            onPickOnMap={pickOnMap}
            onCancel={trip && plan ? () => smoothly(() => setEditing(false)) : undefined}
          />
        ) : (
          <TripSummary trip={trip} onEdit={() => smoothly(() => setEditing(true))} />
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
        {plan && selected && trip && !isFetching && !showForm && (
          <Results
            plan={plan}
            selected={selected}
            focus={focus}
            takeFocus={submitted}
            onLeaveAt={(moment) =>
              planTrip({
                ...trip,
                // Leave later, but into the same storm.
                storm: trip.storm === true ? plan.trip.departure : trip.storm,
                departure: inputTime(new Date(moment * 1000), plan.trip.origin_timezone),
              })
            }
            locating={locating}
            onStart={() => void startTrip(selected)}
            onPreview={() => beginDrive(selected, 'preview')}
            onAddRest={() => planTrip({ ...trip, restBreaks: true })}
            onSelect={selectRoute}
            onFocus={focusCheckpoint}
          />
        )}
      </aside>

      {(!isPhone || trip || pinRequest) && (
        <main className="stage">
          <MapBoundary>
            <Suspense fallback={<div className="map-loading" />}>
              <TripMap
                plan={plan}
                selected={selected}
                focus={focus}
                layer={layer}
                playhead={playhead}
                dimmed={isFetching}
                drive={drive}
                pinRequest={pinRequest}
                following={following}
                onLookAround={() => setFollowing(false)}
                options={mapOptions}
                changeOptions={changeMapOptions}
                onLayerChange={setLayer}
                onSelect={selectRoute}
                onFocus={focusCheckpoint}
              />
            </Suspense>
          </MapBoundary>
          {drive && plan && (
            <DriveHud
              key={drive.source}
              drive={drive}
              plan={plan}
              reason={previewReason}
              following={following}
              onRecenter={() => setFollowing(true)}
              offer={offer}
              recheck={recheck}
              onRecheck={() => void recheckDrive()}
              onSwitch={switchToOffer}
              tilted={mapOptions.tilted}
              onTilt={(tilted) => changeMapOptions({ tilted })}
              onEnd={endDrive}
            />
          )}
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
      )}
    </div>
  )
}

const toApiError = (error: Error) =>
  error instanceof ApiError ? error : new ApiError('Something went wrong. Try again.')
