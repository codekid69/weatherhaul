import type { CanvasSource, Map as MapLibre } from 'maplibre-gl'
import { useEffect, useMemo } from 'react'

import type { Plan } from '../../api/types'
import { type HeatmapLayer, HeatmapPainter } from '../../lib/heatmap'
import type { Playhead } from '../../lib/playhead'
import { firstLabelId } from './useMap'

const ID = 'weather'
export const ROUTES_BOTTOM_LAYER = 'route-casing'

/** Shows the corridor forecast and repaints it, at most once a frame, as the playhead moves. */
export function useHeatmap(
  map: MapLibre | null,
  plan: Plan | undefined,
  layer: HeatmapLayer,
  playhead: Playhead,
  opacity: number,
) {
  const painter = useMemo(
    () => plan && new HeatmapPainter(plan.heatmap, plan.thresholds, plan.routes),
    [plan],
  )

  useEffect(() => {
    if (!map || !painter) return
    map.addSource(ID, {
      type: 'canvas',
      canvas: painter.canvas,
      coordinates: painter.corners,
      animate: false,
    })
    map.addLayer(
      {
        id: ID,
        type: 'raster',
        source: ID,
        paint: {
          'raster-fade-duration': 0,
          'raster-opacity': 0,
          'raster-opacity-transition': { duration: 600, delay: 0 },
        },
      },
      map.getLayer(ROUTES_BOTTOM_LAYER) ? ROUTES_BOTTOM_LAYER : firstLabelId(map),
    )
    return () => {
      if (!map.style) return // the map itself is gone
      map.removeLayer(ID)
      map.removeSource(ID)
    }
  }, [map, painter])

  useEffect(() => {
    if (map && painter) map.setPaintProperty(ID, 'raster-opacity', opacity)
  }, [map, painter, opacity])

  const visible = opacity > 0
  useEffect(() => {
    if (!map || !painter || !visible) return
    const source = map.getSource<CanvasSource>(ID)!
    let frame = 0
    const paint = () => {
      frame = 0
      painter.paint(playhead.get(), layer)
      // A paused canvas source keeps its old texture. Play for one render to upload the new one.
      source.play()
      map.once('render', () => source.pause())
    }
    const schedule = () => {
      frame ||= requestAnimationFrame(paint)
    }
    schedule()
    const stop = playhead.subscribe(schedule)
    return () => {
      stop()
      cancelAnimationFrame(frame)
    }
  }, [map, painter, layer, playhead, visible])
}
