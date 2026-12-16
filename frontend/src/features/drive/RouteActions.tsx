import './drive.css'

import { ExternalLink, Navigation, Play } from 'lucide-react'

import type { Route } from '../../api/types'
import { googleMapsLink } from '../../lib/google-maps'
import { usePhone } from '../../lib/usePhone'

interface Props {
  route: Route
  locating: boolean
  onStart: () => void
  onPreview: () => void
}

export function RouteActions({ route, locating, onStart, onPreview }: Props) {
  const isPhone = usePhone()
  const blocked = route.exposure.miles.no_travel > 0
  return (
    <section className="route-actions" aria-label={`Drive route ${route.id}`}>
      {blocked ? (
        <p>Route {route.id} meets No Travel weather, so it can be previewed but not started.</p>
      ) : (
        <button className="button-main" onClick={onStart} disabled={locating}>
          <Navigation aria-hidden="true" fill="currentColor" />
          {locating ? 'Finding your location…' : `Start route ${route.id}`}
        </button>
      )}
      <div>
        <button className="button-quiet" onClick={onPreview}>
          <Play aria-hidden="true" fill="currentColor" /> Preview drive
        </button>
        <a
          className="button-quiet"
          href={googleMapsLink(route, isPhone)}
          target="_blank"
          rel="noreferrer"
          title="Google Maps does not check truck height or weight limits"
        >
          <ExternalLink aria-hidden="true" /> Google Maps
        </a>
      </div>
    </section>
  )
}
