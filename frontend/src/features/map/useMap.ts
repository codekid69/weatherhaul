import {
  AttributionControl,
  Map,
  type Map as MapLibre,
  NavigationControl,
  setWorkerUrl,
} from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { type RefObject, useEffect, useState } from 'react'

setWorkerUrl(workerUrl)

const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron'
const LOWER_48: [number, number, number, number] = [-125, 24.5, -66.5, 49.5]

/** Creates the map once and hands it over when its style is ready for layers. */
export function useMap(container: RefObject<HTMLDivElement | null>) {
  const [map, setMap] = useState<MapLibre | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!hasWebGl()) return
    const instance = new Map({
      container: container.current!,
      style: STYLE_URL,
      bounds: LOWER_48,
      fitBoundsOptions: { padding: 20 },
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
    })
    instance.touchZoomRotate.disableRotation()
    instance.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    instance.addControl(
      new AttributionControl({
        compact: true,
        customAttribution:
          '<a href="https://open-meteo.com/">Weather by Open-Meteo</a> | Routes by Valhalla and OSRM',
      }),
      'bottom-right',
    )
    instance.on('load', () => {
      // The credits open by default. On a phone they would hide the route, so start them closed.
      const credits = container.current?.querySelector('.maplibregl-ctrl-attrib')
      if (innerWidth <= 860) credits?.classList.remove('maplibregl-compact-show')
      setMap(instance)
    })
    const slow = setTimeout(() => !instance.isStyleLoaded() && setFailed(true), 20_000)
    instance.once('load', () => {
      clearTimeout(slow)
      setFailed(false)
    })
    return () => {
      clearTimeout(slow)
      setMap(null)
      instance.remove()
    }
  }, [container])

  return { map, failed: failed || !hasWebGl() }
}

let webGl: boolean | undefined
const hasWebGl = () => (webGl ??= Boolean(document.createElement('canvas').getContext('webgl2')))

/** New layers go under the first label, so place names stay readable. */
export const firstLabelId = (map: MapLibre) =>
  map.getStyle().layers.find((layer) => layer.type === 'symbol')?.id
