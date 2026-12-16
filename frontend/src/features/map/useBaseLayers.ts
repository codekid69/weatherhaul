import type { Map as MapLibre, RasterTileSource } from 'maplibre-gl'
import { useEffect } from 'react'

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

/** Satellite and terrain go under the roads, so the routes and road numbers stay readable. */
export function useBaseLayers(map: MapLibre | null, { base, radar }: MapOptions) {
  useEffect(() => {
    if (!map || base === 'map') return
    const { tiles, maxzoom } = PICTURES[base]
    map.addSource('picture', {
      type: 'raster',
      tiles: [tiles],
      tileSize: 256,
      maxzoom,
      attribution: USGS_CREDIT,
    })
    const firstRoad = map.getStyle().layers.find(({ id }) => /^(tunnel|highway)_/.test(id))?.id
    map.addLayer({ id: 'picture', type: 'raster', source: 'picture' }, firstRoad)
    return () => {
      if (!map.style) return
      map.removeLayer('picture')
      map.removeSource('picture')
    }
  }, [map, base])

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
