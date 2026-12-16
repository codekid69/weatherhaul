import { ArrowUpDown, CircleDot, MapPin, Waypoints } from 'lucide-react'
import './trip-form.css'

import { type FormEvent, useState } from 'react'

import type { FieldErrors, TripField } from '../../api/client'
import type { Example, Place, Trip } from '../../api/types'
import { inputTime, zoneName } from '../../lib/format'
import { Examples } from './Examples'
import { PlacePicker } from './PlacePicker'

const INTERVALS = [10, 25, 50]
const MAX_LOAD_LB = 80_000
const HOUR = 3_600_000

interface Props {
  initial: Trip | null
  fieldErrors?: FieldErrors
  busy: boolean
  onSubmit: (trip: Trip) => void
  onPickOnMap: (label: 'start' | 'destination', near: Place | null) => Promise<Place | null>
  onCancel?: () => void
}

const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone

const QUICK_DEPARTURES = [
  { label: 'Tomorrow 6 AM', daysAhead: 1, time: '06:00' },
  { label: 'Tomorrow 6 PM', daysAhead: 1, time: '18:00' },
]

const dateIn = (days: number, timeZone: string) =>
  inputTime(new Date(Date.now() + days * 24 * HOUR), timeZone).slice(0, 10)

/** The next full hour on a clock at the origin. Some zones are off by half an hour. */
const nextHour = (timeZone: string) =>
  `${inputTime(new Date(Date.now() + HOUR), timeZone).slice(0, 13)}:00`

export function TripForm({
  initial,
  fieldErrors = {},
  busy,
  onSubmit,
  onPickOnMap,
  onCancel,
}: Props) {
  const [origin, setOrigin] = useState<Place | null>(initial?.origin ?? null)
  const [destination, setDestination] = useState<Place | null>(initial?.destination ?? null)
  const [departure, setDeparture] = useState(initial?.departure ?? nextHour(localZone))
  const [departureEdited, setDepartureEdited] = useState(Boolean(initial))
  const [load, setLoad] = useState((initial?.loadLb ?? 38_000).toLocaleString('en-US'))
  const [intervalMi, setIntervalMi] = useState(initial?.intervalMi ?? 25)
  const [storm, setStorm] = useState(Boolean(initial?.storm))
  const [restBreaks, setRestBreaks] = useState(initial?.restBreaks ?? false)
  const [openedAt] = useState(() => new Date())
  const [missing, setMissing] = useState<FieldErrors>({})
  const errors = { ...fieldErrors, ...missing }

  const zone = origin?.timezone ?? localZone
  const loadLb = Number(load.replaceAll(',', ''))

  function chooseOrigin(place: Place | null) {
    setOrigin(place)
    setMissing({ ...missing, origin: undefined })
    if (place && !departureEdited) setDeparture(nextHour(place.timezone))
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const found: FieldErrors = {}
    if (!origin) found.origin = 'Choose a place from the list.'
    if (!destination) found.destination = 'Choose a place from the list.'
    if (!departure) found.departure = 'Choose a departure time.'
    if (load === '' || !Number.isInteger(loadLb) || loadLb < 0 || loadLb > MAX_LOAD_LB)
      found.load_lb = `Enter a weight from 0 to ${MAX_LOAD_LB.toLocaleString('en-US')} lb.`
    setMissing(found)
    const first = Object.keys(found)[0] as TripField | undefined
    if (first) return document.getElementById(first)?.focus()
    onSubmit({
      origin: origin!,
      destination: destination!,
      departure,
      loadLb,
      intervalMi,
      storm,
      restBreaks,
    })
  }

  function runExample({ origin, destination }: Example) {
    const departure = nextHour(origin.timezone)
    onSubmit({ origin, destination, departure, loadLb, intervalMi, storm, restBreaks })
  }

  return (
    <form className="trip-form" onSubmit={submit} noValidate>
      <div className="places">
        <PlacePicker
          id="origin"
          label="From"
          icon={<CircleDot />}
          value={origin}
          error={errors.origin}
          onChange={chooseOrigin}
          onPickOnMap={() => onPickOnMap('start', origin)}
        />
        <button
          type="button"
          className="swap"
          aria-label="Swap origin and destination"
          onClick={() => {
            chooseOrigin(destination)
            setDestination(origin)
          }}
        >
          <ArrowUpDown aria-hidden="true" />
        </button>
        <PlacePicker
          id="destination"
          label="To"
          icon={<MapPin />}
          value={destination}
          error={errors.destination}
          onChange={(place) => {
            setDestination(place)
            setMissing({ ...missing, destination: undefined })
          }}
          onPickOnMap={() => onPickOnMap('destination', destination)}
        />
      </div>

      <div className="field">
        <label htmlFor="departure">
          Departure{' '}
          <span className="muted">
            in {origin ? `${origin.name} time` : 'your local time'},{' '}
            {zoneName(zone, departure ? new Date(departure) : openedAt)}
          </span>
        </label>
        <input
          id="departure"
          type="datetime-local"
          value={departure}
          min={inputTime(openedAt, zone)}
          max={inputTime(new Date(openedAt.getTime() + 14 * 24 * HOUR), zone)}
          aria-invalid={Boolean(errors.departure)}
          aria-describedby="departure-note"
          onChange={(event) => {
            setDeparture(event.target.value)
            setDepartureEdited(true)
          }}
        />
        <div className="quick-picks">
          <button
            type="button"
            onClick={() => {
              setDeparture(nextHour(zone))
              setDepartureEdited(false)
            }}
          >
            Next hour
          </button>
          {QUICK_DEPARTURES.map(({ label, daysAhead, time }) => (
            <button
              key={label}
              type="button"
              onClick={() => {
                setDeparture(`${dateIn(daysAhead, zone)}T${time}`)
                setDepartureEdited(true)
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <FieldNote id="departure-note" error={errors.departure} />
      </div>

      <div className="field">
        <label htmlFor="load_lb">Load weight</label>
        <div className="with-unit">
          <input
            id="load_lb"
            inputMode="numeric"
            value={load}
            onFocus={(event) => event.target.select()}
            // Commas are added on the way out. Changing the text mid-edit would move the cursor.
            onBlur={() => load && setLoad(loadLb.toLocaleString('en-US'))}
            autoComplete="off"
            aria-invalid={Boolean(errors.load_lb)}
            aria-describedby="load-note"
            onChange={(event) => setLoad(event.target.value.replace(/[^\d,]/g, ''))}
          />
          <span>lb</span>
        </div>
        <FieldNote id="load-note" error={errors.load_lb} hint={loadHint(loadLb)} />
      </div>

      <fieldset className="field segmented">
        <legend>Check the weather every</legend>
        <div className="segments">
          {INTERVALS.map((value) => (
            <label key={value}>
              <input
                type="radio"
                name="interval"
                checked={intervalMi === value}
                onChange={() => setIntervalMi(value)}
              />
              <span>{value} mi</span>
            </label>
          ))}
        </div>
      </fieldset>

      <details className="more" open={Boolean(initial?.restBreaks || initial?.storm)}>
        <summary>More options</summary>
        <label className="check">
          <input
            type="checkbox"
            checked={restBreaks}
            onChange={(e) => setRestBreaks(e.target.checked)}
          />
          <span>
            Add rest breaks
            <small>One driver: 30 minutes after 8 hours driving, 10 hours off after 11.</small>
          </span>
        </label>

        <label className="check">
          <input type="checkbox" checked={storm} onChange={(e) => setStorm(e.target.checked)} />
          <span>
            Simulate a storm
            <small>Swaps the live forecast for a made-up one, to see the rules at work.</small>
          </span>
        </label>
      </details>

      <div className="form-actions">
        <button type="submit" className="button-main" disabled={busy}>
          <Waypoints aria-hidden="true" /> Compare routes
        </button>
        {onCancel && (
          <button type="button" className="button-quiet" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>

      {!initial && <Examples onChoose={runExample} />}
    </form>
  )
}

function FieldNote({ id, error, hint }: { id: string; error?: string; hint?: string }) {
  if (!error && !hint) return null
  return (
    <p id={id} className={error ? 'field-error' : 'field-hint'}>
      {error ?? hint}
    </p>
  )
}

/** Says which load rule is in force, because it changes what the wind is allowed to do. */
function loadHint(loadLb: number) {
  if (loadLb > 40_000)
    return 'Over 40,000 lb: wind of 35 mph counts as Severe, 45 mph as No Travel.'
  if (loadLb > 30_000) return 'Over 30,000 lb: wind of 45 mph counts as No Travel.'
  return undefined
}
