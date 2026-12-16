import {
  AttributionControl,
  Map,
  type Map as MapLibre,
  NavigationControl,
  setWorkerUrl,
} from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { type RefObject, useEffect, useState } from 'react'

import { isLight } from '../../lib/device'
import { FitControl } from './FitControl'
import { fenceToUsa, showUsa, styleForTrucking } from './usaMap'

setWorkerUrl(workerUrl)

const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron'

/** Creates the map once and hands it over when its style is ready for layers. */
export function useMap(container: RefObject<HTMLDivElement | null>) {
  const [map, setMap] = useState<MapLibre | null>(null)
  const [fitControl] = useState(() => new FitControl())
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!hasWebGl()) return
    const instance = new Map({
      container: container.current!,
      style: STYLE_URL,
      center: [-96, 38.5],
      zoom: 3.6,
      renderWorldCopies: false,
      pixelRatio: Math.min(devicePixelRatio, isLight ? 1.25 : 2), // more costs more than it shows
      maxTileCacheSize: isLight ? 60 : 300,
      fadeDuration: isLight ? 0 : 200,
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
    })
    showUsa(instance)
    fenceToUsa(instance)
    instance.on('resize', () => fenceToUsa(instance))
    instance.touchZoomRotate.disableRotation()
    instance.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    instance.addControl(fitControl, 'top-right')
    instance.addControl(
      new AttributionControl({
        compact: true,
        customAttribution:
          'Weather <a href="https://open-meteo.com/">Open-Meteo</a> and <a href="https://www.weather.gov/">NWS</a>, routes Valhalla',
      }),
      'bottom-right',
    )
    instance.on('load', () => {
      // The credits open by default. On a phone they would hide the route, so start them closed.
      const credits = container.current?.querySelector('.maplibregl-ctrl-attrib')
      if (innerWidth <= 860) credits?.classList.remove('maplibregl-compact-show')
      styleForTrucking(instance)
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
  }, [container, fitControl])

  return { map, fitControl, failed: failed || !hasWebGl() }
}

let webGl: boolean | undefined
const hasWebGl = () => (webGl ??= Boolean(document.createElement('canvas').getContext('webgl2')))

/** New layers go under the first label, so place names stay readable. */
export const firstLabelId = (map: MapLibre) =>
  map.getStyle().layers.find((layer) => layer.type === 'symbol')?.id
