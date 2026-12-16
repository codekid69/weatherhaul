import { type GeoJSONSource, type Map as MapLibre, Marker } from 'maplibre-gl'
import { useEffect, useRef } from 'react'

import type { Plan } from '../../api/types'
import type { Drive } from '../../lib/drive'
import { isLight } from '../../lib/device'
import { plannedTimeAt } from '../../lib/pace'
import type { Playhead } from '../../lib/playhead'
import { stretch } from '../../lib/road'
import type { FitControl } from '../map/FitControl'
import { fenceToUsa } from '../map/usaMap'

const TURN = 'turn-ahead'
const BUILDINGS = 'buildings-3d'
const HIDDEN_WHILE_DRIVING = ['checkpoint', 'route-hit']
const PLAYHEAD_EVERY = 250 // ms between heatmap updates

/** Takes over the map for a drive: tilted, heading up, close enough to see which road to take. */
export function useDriveMap(
  map: MapLibre | null,
  fitControl: FitControl,
  plan: Plan | undefined,
  drive: Drive | null,
  following: boolean,
  tilted: boolean,
  playhead: Playhead,
  onLookAround: () => void,
) {
  const isFollowing = useRef(following)
  useEffect(() => void (isFollowing.current = following), [following])
  const isTilted = useRef(tilted)
  useEffect(() => {
    isTilted.current = tilted
    if (map?.getLayer(BUILDINGS))
      map.setLayoutProperty(BUILDINGS, 'visibility', tilted ? 'visible' : 'none')
  }, [map, tilted])
  const lookAround = useRef(onLookAround)
  useEffect(() => void (lookAround.current = onLookAround))

  // A recheck brings a new plan mid-drive. The camera must not start over for it.
  const departure = useRef(0)
  useEffect(() => void (departure.current = plan?.trip.departure ?? 0), [plan])

  useEffect(() => {
    if (!map || !drive) return
    fitControl.lock()

    map.setMaxBounds(null) // a tilted view sees past the edge of the country
    for (const id of HIDDEN_WHILE_DRIVING) map.setLayoutProperty(id, 'visibility', 'none')
    for (const id of ['route-casing', 'route-risk']) map.setFilter(id, ['get', 'selected'])
    if (!isLight) addBuildings(map, isTilted.current)
    map.setSky(SKY)
    addTurnArrow(map)

    const puck = new Marker({
      element: puckElement(),
      rotationAlignment: 'map',
      pitchAlignment: 'map',
    })
      .setLngLat(drive.get().position)
      .addTo(map)

    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    const start = drive.get()
    const shown = { lon: start.position[0], lat: start.position[1], heading: start.heading }
    const center = map.getCenter()
    const view = { lon: center.lng, lat: center.lat, bearing: 0, zoom: map.getZoom(), pitch: 0 }
    let last = performance.now()
    let lastPlayhead = 0
    let arrowMile = -1
    let frame = 0

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw)
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      const { route } = drive
      const { position, heading, mile } = drive.get()

      // GPS reports about once a second. Easing toward each report keeps the truck gliding.
      const glide = calm ? 1 : 1 - Math.exp(-dt * (drive.source === 'gps' ? 3 : 14))
      shown.lon += (position[0] - shown.lon) * glide
      shown.lat += (position[1] - shown.lat) * glide
      shown.heading += angleBetween(shown.heading, heading) * glide
      puck.setLngLat([shown.lon, shown.lat]).setRotation(shown.heading)

      const next = route.directions.find((direction) => direction.mile > mile + 0.01)
      if (next && next.mile !== arrowMile) {
        arrowMile = next.mile
        map.getSource<GeoJSONSource>(TURN)?.setData(arrow(drive, next.mile))
      }

      if (isFollowing.current) {
        const ease = calm ? 1 : 1 - Math.exp(-dt * 2.6)
        const zoom = zoomFor((next?.mile ?? route.miles) - mile)
        view.lon += (shown.lon - view.lon) * Math.min(1, ease * 2.5)
        view.lat += (shown.lat - view.lat) * Math.min(1, ease * 2.5)
        view.bearing += angleBetween(view.bearing, shown.heading) * ease
        view.zoom += (zoom - view.zoom) * ease
        view.pitch += ((isTilted.current ? 52 : 0) - view.pitch) * ease
        const { clientHeight } = map.getContainer()
        map.jumpTo({
          center: [view.lon, view.lat],
          bearing: view.bearing,
          zoom: view.zoom,
          pitch: view.pitch,
          padding: { top: clientHeight * 0.4, bottom: 0, left: 0, right: 0 },
        })
      } else {
        // Pick up from wherever the driver has dragged the map to.
        const at = map.getCenter()
        Object.assign(view, {
          lon: at.lng,
          lat: at.lat,
          bearing: map.getBearing(),
          zoom: map.getZoom(),
          pitch: map.getPitch(),
        })
      }

      if (now - lastPlayhead > PLAYHEAD_EVERY) {
        lastPlayhead = now
        const moment = drive.source === 'gps' ? Date.now() / 1000 : plannedTimeAt(route, mile)
        playhead.set((moment - departure.current) / 3600)
      }
    }
    frame = requestAnimationFrame(draw)

    const dragged = (event: { originalEvent?: unknown }) => {
      if (event.originalEvent) lookAround.current()
    }
    map.on('dragstart', dragged)
    map.on('zoomstart', dragged)

    return () => {
      cancelAnimationFrame(frame)
      fitControl.unlock()
      map.off('dragstart', dragged)
      map.off('zoomstart', dragged)
      puck.remove()
      if (!map.style) return // the map itself is gone
      for (const id of [TURN, `${TURN}-casing`, BUILDINGS])
        if (map.getLayer(id)) map.removeLayer(id)
      map.removeSource(TURN)
      for (const id of HIDDEN_WHILE_DRIVING) map.setLayoutProperty(id, 'visibility', 'visible')
      for (const id of ['route-casing', 'route-risk']) map.setFilter(id, null)
      map.jumpTo({ pitch: 0, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 } })
      requestAnimationFrame(() => {
        if (!map.style) return
        map.resize()
        fenceToUsa(map)
        fitControl.fit()
      })
    }
  }, [map, drive, playhead, fitControl])
}

/** Closer as a turn comes up, so a junction fills the screen when it matters. */
const zoomFor = (milesToTurn: number) =>
  milesToTurn < 0.3 ? 16.4 : milesToTurn < 1 ? 15.2 : milesToTurn < 4 ? 13.8 : 12.6

/** The short way round, from -180 to 180. */
const angleBetween = (from: number, to: number) => ((((to - from) % 360) + 540) % 360) - 180

/** Haze toward the horizon, so a tilted map fades out instead of ending in a hard edge. */
const SKY = {
  'sky-color': '#a9d6ee',
  'horizon-color': '#eaf3f8',
  'fog-color': '#f1f5f6',
  'sky-horizon-blend': 0.7,
  'horizon-fog-blend': 0.6,
  'fog-ground-blend': 0.75,
}

function addBuildings(map: MapLibre, visible: boolean) {
  map.addLayer(
    {
      id: BUILDINGS,
      type: 'fill-extrusion',
      source: 'openmaptiles',
      'source-layer': 'building',
      minzoom: 14.5,
      layout: { visibility: visible ? 'visible' : 'none' },
      paint: {
        // Taller is slightly darker, so towers stand out from sheds. They rise as the map closes in.
        'fill-extrusion-color': [
          'interpolate',
          ['linear'],
          ['get', 'render_height'],
          0,
          '#e9ebee',
          40,
          '#d5dbe3',
          150,
          '#bcc6d3',
        ],
        'fill-extrusion-height': [
          'interpolate',
          ['linear'],
          ['zoom'],
          14.5,
          0,
          15.3,
          ['get', 'render_height'],
        ],
        'fill-extrusion-base': ['get', 'render_min_height'],
        'fill-extrusion-opacity': 0.7,
        'fill-extrusion-vertical-gradient': true,
      },
    },
    'route-casing', // under the route, so a tower never hides the road to take
  )
}

/** A white arrow painted on the road through the next turn, drawn above bridges and buildings. */
function addTurnArrow(map: MapLibre) {
  map.addSource(TURN, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
  const layout = { 'line-cap': 'round' as const, 'line-join': 'round' as const }
  const width = (scale: number) =>
    ['interpolate', ['exponential', 1.6], ['zoom'], 12, 2 * scale, 17, 11 * scale] as never
  map.addLayer({
    id: `${TURN}-casing`,
    type: 'line',
    source: TURN,
    layout,
    paint: { 'line-color': '#1c2430', 'line-width': width(1.55) },
  })
  map.addLayer({
    id: TURN,
    type: 'line',
    source: TURN,
    layout,
    paint: { 'line-color': '#ffffff', 'line-width': width(1) },
  })
}

const ARROW_BEFORE = 0.045 // miles
const ARROW_AFTER = 0.055

function arrow({ route }: Drive, mile: number) {
  const body = stretch(
    route.road,
    Math.max(0, mile - ARROW_BEFORE),
    Math.min(route.miles, mile + ARROW_AFTER),
  )
  const tip = body[body.length - 1]
  const back = stretch(route.road, mile, Math.min(route.miles, mile + ARROW_AFTER * 0.6)).at(-1)!
  const shrink = Math.cos((tip[1] * Math.PI) / 180)
  const [dx, dy] = [(tip[0] - back[0]) * shrink, tip[1] - back[1]]
  const wing = (side: number): [number, number] => [
    tip[0] + (-dx - side * dy) / shrink,
    tip[1] - dy + side * dx,
  ]
  return {
    type: 'Feature' as const,
    properties: {},
    geometry: {
      type: 'MultiLineString' as const,
      coordinates: [body, [wing(0.9), tip, wing(-0.9)]],
    },
  }
}

function puckElement() {
  const element = document.createElement('div')
  element.className = 'puck'
  element.innerHTML =
    '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22" fill="#fff"/><path d="M24 7 37 37 24 30.5 11 37z" fill="#1b4b91" stroke="#1b4b91" stroke-width="2" stroke-linejoin="round"/></svg>'
  return element
}
