import {
  type ExpressionSpecification,
  type GeoJSONSource,
  LngLatBounds,
  type Map as MapLibre,
  type MapLayerMouseEvent,
  Marker,
} from 'maplibre-gl'
import { useEffect, useRef } from 'react'

import type { Focus } from '../../App'
import type { Level, LngLat, Plan, Route } from '../../api/types'
import { routeName } from '../../lib/explain'
import { clock, duration } from '../../lib/format'
import { LEVEL_COLOR, LEVEL_LABEL } from '../../lib/risk'
import { firstLabelId } from './useMap'

const LINES = 'route-lines'
const POINTS = 'route-points'
const HIT_LAYER = 'route-hit'
const POINT_LAYER = 'checkpoint'

const riskColor: ExpressionSpecification = [
  'match',
  ['get', 'level'],
  ...Object.entries(LEVEL_COLOR).flat(),
  LEVEL_COLOR.no_data,
] as unknown as ExpressionSpecification

const whenSelected = (yes: number, no: number): ExpressionSpecification => [
  'case',
  ['get', 'selected'],
  yes,
  no,
]

/** Draws routes, checkpoints, arrival times and route badges, and reports clicks on them. */
export function useRouteLayers(
  map: MapLibre | null,
  plan: Plan | undefined,
  selected: Route | undefined,
  onSelect: (id: string) => void,
  onFocus: (focus: Focus | null) => void,
) {
  useEffect(() => {
    if (map) addLayers(map)
  }, [map])

  useEffect(() => {
    if (!map) return
    map.getSource<GeoJSONSource>(LINES)!.setData(lines(plan, selected?.id))
    map.getSource<GeoJSONSource>(POINTS)!.setData(points(plan, selected?.id))
  }, [map, plan, selected])

  // Frame the trip once per plan, not when another route is selected.
  useEffect(() => {
    if (!map || !plan) return
    const bounds = new LngLatBounds()
    plan.routes.forEach((r) =>
      r.checkpoints.forEach((c) => c.path.forEach((p) => bounds.extend(p))),
    )
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    map.resize() // the timeline has just taken space from the map
    const roomy = map.getContainer().clientWidth > 700
    const padding = roomy
      ? { top: 56, right: 56, bottom: 48, left: 120 }
      : { top: 130, right: 48, bottom: 24, left: 48 } // clear of the layer switch on a phone
    map.fitBounds(bounds, { padding, duration: calm ? 0 : 900 })
  }, [map, plan])

  const handlers = useRef({ onSelect, onFocus })
  useEffect(() => void (handlers.current = { onSelect, onFocus }))

  useEffect(() => {
    if (!map) return
    const clickPoint = (event: MapLayerMouseEvent) => {
      const { route, index } = event.features![0].properties
      event.preventDefault()
      handlers.current.onFocus({ routeId: route, checkpoint: index })
    }
    const clickLine = (event: MapLayerMouseEvent) => {
      if (!event.defaultPrevented) handlers.current.onSelect(event.features![0].properties.route)
    }
    const over = () => void (map.getCanvas().style.cursor = 'pointer')
    const out = () => void (map.getCanvas().style.cursor = '')
    map.on('click', POINT_LAYER, clickPoint)
    map.on('click', HIT_LAYER, clickLine)
    for (const layer of [POINT_LAYER, HIT_LAYER]) {
      map.on('mouseenter', layer, over)
      map.on('mouseleave', layer, out)
    }
    return () => {
      map.off('click', POINT_LAYER, clickPoint)
      map.off('click', HIT_LAYER, clickLine)
      for (const layer of [POINT_LAYER, HIT_LAYER]) {
        map.off('mouseenter', layer, over)
        map.off('mouseleave', layer, out)
      }
    }
  }, [map])

  useEffect(() => {
    if (!map || !plan) return
    const markers = plan.routes.map((route) => {
      const element = badge(route, route.id === selected?.id)
      element.addEventListener('click', (event) => {
        event.stopPropagation()
        handlers.current.onSelect(route.id)
      })
      return new Marker({ element, anchor: 'bottom', offset: [0, -8] })
        .setLngLat(loneliestPoint(route, plan.routes))
        .addTo(map)
    })
    return () => markers.forEach((marker) => marker.remove())
  }, [map, plan, selected])
}

function addLayers(map: MapLibre) {
  const empty = { type: 'FeatureCollection' as const, features: [] }
  map.addSource(LINES, { type: 'geojson', data: empty })
  map.addSource(POINTS, { type: 'geojson', data: empty })
  const below = firstLabelId(map)
  const layout = {
    'line-join': 'round' as const,
    'line-cap': 'round' as const,
    'line-sort-key': whenSelected(1, 0),
  }

  map.addLayer(
    {
      id: 'route-casing',
      type: 'line',
      source: LINES,
      layout,
      paint: {
        'line-color': '#1c2430',
        'line-width': whenSelected(9, 5),
        'line-opacity': whenSelected(1, 0.55),
      },
    },
    below,
  )
  map.addLayer(
    {
      id: 'route-risk',
      type: 'line',
      source: LINES,
      layout,
      paint: { 'line-color': riskColor, 'line-width': whenSelected(5.5, 3) },
    },
    below,
  )
  map.addLayer({
    id: HIT_LAYER,
    type: 'line',
    source: LINES,
    paint: { 'line-width': 22, 'line-opacity': 0 },
  })
  map.addLayer({
    id: POINT_LAYER,
    type: 'circle',
    source: POINTS,
    layout: { 'circle-sort-key': whenSelected(1, 0) },
    paint: {
      'circle-radius': [
        'interpolate',
        ['linear'],
        ['zoom'],
        ...[4, whenSelected(2.6, 1.8)],
        ...[7, whenSelected(5.5, 3.6)],
        ...[10, whenSelected(8, 6)],
      ] as unknown as ExpressionSpecification,
      'circle-color': riskColor,
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 4, 1, 7, 2],
    },
  })
  map.addLayer({
    id: 'checkpoint-eta',
    type: 'symbol',
    source: POINTS,
    // Other routes keep their dots. Their times would crowd out the route being read.
    filter: ['get', 'selected'],
    layout: {
      'text-field': ['get', 'label'],
      'text-font': ['Noto Sans Bold'],
      'text-size': 12,
      'text-variable-anchor': ['left', 'right', 'bottom', 'top'],
      'text-radial-offset': 0.9,
      'text-justify': 'auto',
      'symbol-sort-key': ['get', 'priority'], // riskier checkpoints win the space
    },
    paint: { 'text-color': '#1c2430', 'text-halo-color': '#ffffff', 'text-halo-width': 1.8 },
  })
}

function lines(plan: Plan | undefined, selectedId: string | undefined) {
  return {
    type: 'FeatureCollection' as const,
    features: (plan?.routes ?? []).flatMap((route) =>
      route.checkpoints.map(({ level, path }) => ({
        type: 'Feature' as const,
        properties: { route: route.id, level, selected: route.id === selectedId },
        geometry: { type: 'LineString' as const, coordinates: path },
      })),
    ),
  }
}

const PRIORITY: Record<Level, number> = {
  no_travel: 0,
  severe: 1,
  high: 2,
  moderate: 3,
  no_data: 4,
  low: 5,
}

function points(plan: Plan | undefined, selectedId: string | undefined) {
  return {
    type: 'FeatureCollection' as const,
    features: (plan?.routes ?? []).flatMap((route) =>
      route.checkpoints.map((checkpoint, index) => ({
        type: 'Feature' as const,
        properties: {
          route: route.id,
          index,
          selected: route.id === selectedId,
          level: checkpoint.level,
          priority: PRIORITY[checkpoint.level],
          label: clock(checkpoint.eta, checkpoint.timezone),
        },
        geometry: { type: 'Point' as const, coordinates: checkpoint.position },
      })),
    ),
  }
}

function badge(route: Route, selected: boolean) {
  const element = document.createElement('button')
  element.className = 'route-badge'
  element.dataset.selected = String(selected)
  const worst = LEVEL_LABEL[route.exposure.worst]
  element.setAttribute(
    'aria-label',
    `Route ${route.id}, ${routeName(route)}, ${duration(route.seconds)}, worst risk ${worst}`,
  )
  const id = document.createElement('b')
  id.textContent = route.id
  const time = document.createElement('span')
  time.textContent = duration(route.seconds)
  const dot = document.createElement('i')
  dot.style.background = LEVEL_COLOR[route.exposure.worst]
  element.append(id, time, dot)
  return element
}

/** Where a route is furthest from the others, so badges sit apart and point at the right road. */
function loneliestPoint(route: Route, all: Route[]): LngLat {
  const others = all.filter((r) => r !== route).flatMap((r) => r.checkpoints.map((c) => c.position))
  let best = route.checkpoints[Math.floor(route.checkpoints.length / 2)].position
  let bestGap = -1
  for (const { position } of route.checkpoints) {
    const gap = Math.min(
      Infinity,
      ...others.map(([lon, lat]) => Math.hypot(lon - position[0], lat - position[1])),
    )
    if (gap > bestGap && gap !== Infinity) [best, bestGap] = [position, gap]
  }
  return best
}
