import './pin-picker.css'

import { useQuery } from '@tanstack/react-query'
import { MapPin, X } from 'lucide-react'
import type { Map as MapLibre } from 'maplibre-gl'
import { useEffect, useState } from 'react'

import { nameSpot } from '../../api/client'
import type { LngLat, Place } from '../../api/types'
import { showUsa } from './usaMap'

const CLOSE_ENOUGH = 10 // zoom at which a spot on screen means something

export interface PinRequest {
  label: 'start' | 'destination'
  /** Where to begin: the place already searched for, if there is one. */
  near: Place | null
  done: (place: Place | null) => void
}

/** The pin stays in the middle and the map moves under it, so a finger never covers the spot. */
export function PinPicker({ map, request }: { map: MapLibre; request: PinRequest }) {
  const { label, near, done } = request
  const [spot, setSpot] = useState<LngLat | null>(null) // null while zoomed too far out

  useEffect(() => {
    if (near) map.jumpTo({ center: [near.lon, near.lat], zoom: 14.5 })
    else showUsa(map)
    const settle = () => {
      const { lng, lat } = map.getCenter()
      setSpot(map.getZoom() < CLOSE_ENOUGH ? null : [+lng.toFixed(5), +lat.toFixed(5)])
    }
    // A press goes to that spot, and closer in when the whole country is showing.
    const press = ({ lngLat }: { lngLat: { lng: number; lat: number } }) =>
      map.easeTo({ center: [lngLat.lng, lngLat.lat], zoom: Math.max(map.getZoom() + 2, 11) })
    settle()
    map.on('moveend', settle)
    map.on('click', press)
    return () => {
      map.off('moveend', settle)
      map.off('click', press)
    }
  }, [map, near])

  const { data, error, isFetching } = useQuery({
    queryKey: ['spot', spot],
    queryFn: ({ signal }) => nameSpot(spot!, signal),
    enabled: spot !== null,
    staleTime: Infinity,
  })
  const place = spot && !isFetching ? data : undefined

  return (
    <div className="pin-picker">
      <MapPin className="pin" aria-hidden="true" fill="var(--interstate)" stroke="#fff" />
      <div className="pin-card" role="dialog" aria-label={`Choose the ${label} on the map`}>
        <p aria-live="polite">
          {!spot ? (
            'Press the map, or zoom in, to get close to the spot'
          ) : error ? (
            error.message
          ) : place ? (
            <>
              <strong>{place.name}</strong>
              {place.detail}
            </>
          ) : (
            'Finding the address…'
          )}
        </p>
        <div>
          <button className="button-quiet" onClick={() => done(null)}>
            <X aria-hidden="true" /> Cancel
          </button>
          <button className="button-main" disabled={!place} onClick={() => place && done(place)}>
            Set {label} here
          </button>
        </div>
      </div>
    </div>
  )
}
