import './trip-form.css'

import { Check, Link, Pencil, Share } from 'lucide-react'
import { useEffect, useState } from 'react'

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
      <div className="trip-actions">
        <button className="button-quiet" onClick={onEdit}>
          <Pencil aria-hidden="true" /> Edit trip
        </button>
        <ShareLink />
      </div>
    </section>
  )
}

/** The address holds the whole trip, so a dispatcher can send the plan to a driver. */
function ShareLink() {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])

  // Phones have a share sheet people already use. On a desktop, copying is quicker.
  const canShare = Boolean(navigator.share) && matchMedia('(pointer: coarse)').matches
  function share() {
    const url = location.href
    if (canShare) return void navigator.share({ title: document.title, url }).catch(() => {})
    navigator.clipboard.writeText(url).then(
      () => setCopied(true),
      () => window.prompt('Copy this link', url),
    )
  }
  return (
    <button className="button-quiet" aria-live="polite" onClick={share}>
      {copied ? (
        <Check aria-hidden="true" />
      ) : canShare ? (
        <Share aria-hidden="true" />
      ) : (
        <Link aria-hidden="true" />
      )}
      {copied ? 'Link copied' : canShare ? 'Share' : 'Copy link'}
    </button>
  )
}
