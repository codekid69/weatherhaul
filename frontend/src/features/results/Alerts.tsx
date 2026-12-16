import { ExternalLink, TriangleAlert } from 'lucide-react'

import type { Alert, Plan, Route } from '../../api/types'
import { weekdayClock } from '../../lib/format'

interface Props {
  route: Route
  trip: Plan['trip']
}

/** Official alerts are shown next to the score, never mixed into it. */
export function Alerts({ route, trip }: Props) {
  if (trip.simulated) return null
  if (!trip.alerts_checked)
    return (
      <p className="notice">
        Official weather alerts could not be checked. See{' '}
        <a href="https://www.weather.gov/" target="_blank" rel="noreferrer">
          weather.gov
        </a>{' '}
        before you leave.
      </p>
    )
  if (route.alerts.length === 0) return null
  return (
    <section className="alerts">
      <h3>National Weather Service alerts on route {route.id}</h3>
      <ul>
        {route.alerts.map((alert) => (
          <li key={alert.event} data-warning={alert.is_warning || undefined}>
            <TriangleAlert aria-hidden="true" />
            <a href={alert.url} target="_blank" rel="noreferrer">
              {alert.event} <ExternalLink aria-label="opens weather.gov" />
            </a>
            <span>
              {stretch(alert)}
              {alert.until && `, until ${weekdayClock(alert.until, trip.origin_timezone)}`}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

const stretch = ({ first_mile, last_mile }: Alert) => `Mile ${first_mile} to ${last_mile}`
