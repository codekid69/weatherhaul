import './drive.css'

import { Navigation, Play } from 'lucide-react'

import type { Route } from '../../api/types'
import { googleMapsLink } from '../../lib/google-maps'
import { usePhone } from '../../lib/usePhone'
import { SaveOffline } from './SaveOffline'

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
          <GoogleMapsPin /> Google Maps
        </a>
      </div>
      <SaveOffline key={route.id + route.miles} route={route} />
    </section>
  )
}

/** Google's own pin, so the button is recognised for where it goes. */
const GoogleMapsPin = () => (
  <svg className="maps-pin" viewBox="0 0 92.3 132.3" aria-hidden="true">
    <path
      fill="#1a73e8"
      d="M60.2 2.2C55.8.8 51 0 46.1 0 32 0 19.3 6.4 10.8 16.500l21.8 18.300L60.2 2.200z"
    />
    <path
      fill="#ea4335"
      d="M10.8 16.500C4.1 24.5 0 34.9 0 46.100c0 8.7 1.7 15.7 4.6 22l28-33.3-21.8-18.300z"
    />
    <path
      fill="#4285f4"
      d="M46.2 28.500c9.8 0 17.7 7.9 17.7 17.7 0 4.3-1.6 8.3-4.2 11.4 0 0 13.9-16.6 27.5-32.7-5.6-10.8-15.3-19-27-22.700L32.6 34.800c3.3-3.8 8.1-6.3 13.6-6.3"
    />
    <path
      fill="#fbbc04"
      d="M46.2 63.800c-9.8 0-17.7-7.9-17.7-17.7 0-4.3 1.5-8.3 4.1-11.300l-28 33.300c4.8 10.6 12.8 19.2 21 29.900l34.1-40.500c-3.3 3.9-8.1 6.3-13.5 6.3"
    />
    <path
      fill="#34a853"
      d="M59.1 109.200c15.4-24.1 33.3-35 33.3-63 0-7.7-1.9-14.9-5.2-21.300L25.6 98c2.6 3.4 5.3 7.3 7.9 11.3 9.4 14.5 6.8 23.1 12.8 23.100s3.4-8.7 12.8-23.2"
    />
  </svg>
)
