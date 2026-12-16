import type { Map as MapLibre, StyleSpecification } from 'maplibre-gl'

import usa from './lower48.json'

const LOWER_48: [number, number, number, number] = [-125, 24.5, -66.5, 49.5]
const OUTSIDE = '#dde3e9'
const WORLD = [
  [-180, -85],
  [180, -85],
  [180, 85],
  [-180, 85],
  [-180, -85],
]

/** Turns a world basemap into a map of the lower 48: roads and states up, everything else away. */
export function styleForTrucking(map: MapLibre) {
  const { layers } = map.getStyle() as StyleSpecification
  const firstLabel = layers.find((layer) => layer.type === 'symbol')?.id

  for (const { id, type } of layers) {
    if (id.startsWith('highway_motorway')) {
      const isCasing = id.endsWith('casing')
      if (!isCasing && !id.endsWith('subtle')) continue
      map.setPaintProperty(id, 'line-color', isCasing ? '#93a7bf' : '#a9bacd')
    }
    // Ours are drawn below: these start too late and stop at the coast.
    const isHidden = /^(boundary_|label_country|water_name)/.test(id)
    if (isHidden) map.setLayoutProperty(id, 'visibility', 'none')
    if (id === 'label_state') map.setLayerZoomRange(id, 3.4, 9)
    if (id === 'highway-shield-us-interstate') map.setLayerZoomRange(id, 7, 24)
    if (type === 'symbol' && id.startsWith('label_')) {
      const area = { type: 'Polygon' as const, coordinates: [usa.labelArea] }
      const own = map.getFilter(id)
      map.setFilter(id, ['all', ...(own ? [own] : []), ['within', area]] as never)
    }
  }

  map.addSource('usa', {
    type: 'geojson',
    data: {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { kind: 'outside' },
          geometry: { type: 'Polygon', coordinates: [WORLD, ...usa.outline] },
        },
        {
          type: 'Feature',
          properties: { kind: 'states' },
          geometry: { type: 'MultiLineString', coordinates: usa.stateBorders },
        },
        {
          type: 'Feature',
          properties: { kind: 'border' },
          geometry: { type: 'MultiLineString', coordinates: usa.outline },
        },
      ],
    },
  })
  map.addLayer(
    {
      id: 'outside-usa',
      type: 'fill',
      source: 'usa',
      filter: ['==', ['get', 'kind'], 'outside'],
      paint: { 'fill-color': OUTSIDE, 'fill-opacity': 0.93 },
    },
    firstLabel,
  )
  map.addLayer(
    {
      id: 'state-borders',
      type: 'line',
      source: 'usa',
      filter: ['==', ['get', 'kind'], 'states'],
      paint: { 'line-color': '#c3ccd5', 'line-width': 1 },
    },
    firstLabel,
  )
  map.addLayer(
    {
      id: 'usa-border',
      type: 'line',
      source: 'usa',
      filter: ['==', ['get', 'kind'], 'border'],
      paint: { 'line-color': '#a3afbc', 'line-width': 1 },
    },
    firstLabel,
  )
}

export const showUsa = (map: MapLibre) => map.fitBounds(LOWER_48, { padding: 20 })

/**
 * Stops the map at the country: no zooming out past it, no dragging away from it.
 *
 * The limits are the view that just fits the lower 48 in the current container, so they are worked
 * out again whenever the container changes size.
 */
export function fenceToUsa(map: MapLibre) {
  if (!map.getContainer().clientWidth) return // hidden behind the form on a phone
  map.setMinZoom(0)
  map.setMaxBounds(null)
  const fit = map.cameraForBounds(LOWER_48, { padding: 12 })
  if (fit?.zoom === undefined || !fit.center) return
  const { lng, lat } = fit.center as { lng: number; lat: number }
  const world = 512 * 2 ** fit.zoom
  const { clientWidth, clientHeight } = map.getContainer()
  const halfX = (clientWidth / world / 2) * SLACK
  const halfY = (clientHeight / world / 2) * SLACK
  const x = (lng + 180) / 360
  const y = 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI)
  const toLng = (value: number) => value * 360 - 180
  const toLat = (value: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * value))) * 180) / Math.PI
  map.setMaxBounds([toLng(x - halfX), toLat(y + halfY), toLng(x + halfX), toLat(y - halfY)])
  map.setMinZoom(fit.zoom)
}

const SLACK = 1.06 // a little give, so trips that end on a coast can be centred
