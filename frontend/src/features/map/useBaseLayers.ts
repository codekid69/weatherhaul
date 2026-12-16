import type { Map as MapLibre, RasterTileSource } from 'maplibre-gl'
import { useEffect } from 'react'

import { isLight } from '../../lib/device'
import type { MapOptions } from '../../lib/map-options'
import { firstLabelId } from './useMap'

const USGS = 'https://basemap.nationalmap.gov/arcgis/rest/services'
const USGS_CREDIT = 'Imagery <a href="https://www.usgs.gov/">USGS</a>'
const RADAR_TILES =
  'https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/nexrad-n0q-900913/{z}/{x}/{y}.png'
const RADAR_REFRESH = 5 * 60 * 1000

const PICTURES = {
  satellite: { tiles: `${USGS}/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}`, maxzoom: 16 },
  terrain: { tiles: `${USGS}/USGSShadedReliefOnly/MapServer/tile/{z}/{y}/{x}`, maxzoom: 13 },
}

type Picture = keyof typeof PICTURES

/**
 * Satellite and terrain go under the roads, so the routes and road numbers stay readable.
 *
 * A picture stays on the map once used, only hidden, so going back to it is instant. Opening the
 * menu starts loading them unseen (`warm`), before one is chosen.
 */
export function useBaseLayers(map: MapLibre | null, { base, radar }: MapOptions, warm: boolean) {
  useEffect(() => {
    if (!map) return
    const wanted = Object.keys(PICTURES) as Picture[]
    for (const id of wanted) {
      const isShown = id === base
      if ((isShown || (warm && !isLight)) && !map.getLayer(id)) addPicture(map, id)
      if (!map.getLayer(id)) continue
      map.setLayoutProperty(id, 'visibility', isShown || warm ? 'visible' : 'none')
      map.setPaintProperty(id, 'raster-opacity', isShown ? 1 : 0)
    }
    // Dark names disappear against a photograph.
    const [text, halo] = base === 'satellite' ? ['#ffffff', '#10161d'] : ['#1c2430', '#ffffff']
    for (const { id, type } of map.getStyle().layers) {
      if (type !== 'symbol' || !id.startsWith('label_')) continue
      map.setPaintProperty(id, 'text-color', text)
      map.setPaintProperty(id, 'text-halo-color', halo)
      map.setPaintProperty(id, 'text-halo-width', base === 'satellite' ? 1.6 : 1.2)
    }
  }, [map, base, warm])

  useEffect(() => {
    if (!map || !radar) return
    const fresh = () => `${RADAR_TILES}?${Math.floor(Date.now() / RADAR_REFRESH)}`
    map.addSource('radar', {
      type: 'raster',
      tiles: [fresh()],
      tileSize: 256,
      maxzoom: 9,
      attribution: 'Radar <a href="https://mesonet.agron.iastate.edu/">NWS via Iowa State</a>',
    })
    const below = map.getLayer('route-casing') ? 'route-casing' : firstLabelId(map)
    map.addLayer(
      { id: 'radar', type: 'raster', source: 'radar', paint: { 'raster-opacity': 0.7 } },
      below,
    )
    const timer = setInterval(
      () => map.getSource<RasterTileSource>('radar')?.setTiles([fresh()]),
      RADAR_REFRESH,
    )
    return () => {
      clearInterval(timer)
      if (!map.style) return
      map.removeLayer('radar')
      map.removeSource('radar')
    }
  }, [map, radar])
}

function addPicture(map: MapLibre, id: Picture) {
  const { tiles, maxzoom } = PICTURES[id]
  map.addSource(id, {
    type: 'raster',
    tiles: [tiles],
    // These come as 256 pixel tiles. Asking for one zoom level less means a quarter of the
    // requests, which matters most on a tilted map that sees far into the distance.
    tileSize: 512,
    maxzoom,
    attribution: USGS_CREDIT,
  })
  const firstRoad = map.getStyle().layers.find((layer) => /^(tunnel|highway)_/.test(layer.id))?.id
  map.addLayer(
    { id, type: 'raster', source: id, paint: { 'raster-opacity': 0, 'raster-fade-duration': 120 } },
    firstRoad,
  )
}
