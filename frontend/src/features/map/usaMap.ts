import type { Map as MapLibre, StyleSpecification } from 'maplibre-gl'

import usa from './lower48.json'

const LOWER_48: [number, number, number, number] = [-125, 24.5, -66.5, 49.5]
const OUTSIDE = '#d3e4ee'
const WORLD = [
  [-180, -85],
  [180, -85],
  [180, 85],
  [-180, 85],
  [-180, -85],
]

/**
 * Land, water and roads as people know them from other maps. Yellow, orange and red are left out:
 * on this map they always mean weather.
 */
const COLORS: Record<string, [property: string, value: string | number]> = {
  background: ['background-color', '#f4f4f0'],
  water: ['fill-color', '#9fd3ea'],
  park: ['fill-color', '#c4e6c3'],
  landcover_wood: ['fill-color', '#d3ebd2'],
  landuse_residential: ['fill-color', '#ebebe8'],
  waterway: ['line-color', '#9fd3ea'],
  building: ['fill-color', '#e3e4e6'],
  highway_motorway_subtle: ['line-color', '#8fa6c4'],
  highway_motorway_inner: ['line-color', '#a6bad6'],
  highway_motorway_bridge_inner: ['line-color', '#a6bad6'],
  tunnel_motorway_inner: ['line-color', '#c5d0e0'],
  highway_motorway_casing: ['line-color', '#7089ac'],
  highway_motorway_bridge_casing: ['line-color', '#5a7396'],
  highway_major_subtle: ['line-color', '#cfd6df'],
  highway_major_casing: ['line-color', '#c3ccd8'],
  highway_minor: ['line-color', '#ffffff'],
}

/** Turns a world basemap into a map of the lower 48: roads and states up, everything else away. */
export function styleForTrucking(map: MapLibre) {
  const { layers } = map.getStyle() as StyleSpecification
  const firstLabel = layers.find((layer) => layer.type === 'symbol')?.id

  for (const { id, type } of layers) {
    const color = COLORS[id]
    if (color) map.setPaintProperty(id, color[0] as never, color[1] as never)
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
      paint: { 'fill-color': OUTSIDE, 'fill-opacity': 0.88 },
    },
    firstLabel,
  )
  map.addLayer(
    {
      id: 'state-borders',
      type: 'line',
      source: 'usa',
      filter: ['==', ['get', 'kind'], 'states'],
      paint: { 'line-color': '#a9b4c0', 'line-width': 1, 'line-dasharray': [4, 2] },
    },
    firstLabel,
  )
  map.addLayer(
    {
      id: 'usa-border',
      type: 'line',
      source: 'usa',
      filter: ['==', ['get', 'kind'], 'border'],
      paint: { 'line-color': '#8494a6', 'line-width': 1.2 },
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
