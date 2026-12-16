import './trip-form.css'

import type { Trip } from '../../api/types'
import { pounds, zoneName } from '../../lib/format'

export function TripSummary({ trip, onEdit }: { trip: Trip; onEdit: () => void }) {
  const departure = new Date(`${trip.departure}Z`).toLocaleString('en-US', {
    timeZone: 'UTC', // the text is already a local reading, so it must not be shifted again
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
  return (
    <section className="trip-summary" aria-label="Trip">
      <div>
        <h2>
          {trip.origin.name} to {trip.destination.name}
        </h2>
        <p>
          Leaves {departure} {zoneName(trip.origin.timezone, new Date(trip.departure))} with{' '}
          {pounds(trip.loadLb)}
        </p>
      </div>
      <button className="button-quiet" onClick={onEdit}>
        Edit trip
      </button>
    </section>
  )
}
