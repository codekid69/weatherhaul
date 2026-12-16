import './map.css'

import { type Map as MapLibre, Marker, Popup } from 'maplibre-gl'
import { useEffect, useMemo, useRef, useState } from 'react'

import type { Focus } from '../../App'
import type { Plan, Route } from '../../api/types'
import type { Drive } from '../../lib/drive'
import type { HeatmapLayer } from '../../lib/heatmap'
import type { MapOptions } from '../../lib/map-options'
import type { Playhead } from '../../lib/playhead'
import { buildTrack, positionAt } from '../../lib/track'
import { useDriveMap } from '../drive/useDriveMap'
import { CheckpointCard } from './CheckpointCard'
import { LayerSwitch } from './LayerSwitch'
import { PinPicker, type PinRequest } from './PinPicker'
import { MapMenu } from './MapMenu'
import { useBaseLayers } from './useBaseLayers'
import { useHeatmap } from './useHeatmap'
import { useMap } from './useMap'
import { usePortal } from './usePortal'
import { useRouteLayers } from './useRouteLayers'

const CARD_ROOM = 270 // pixels a checkpoint card needs above its point

interface Props {
  plan?: Plan
  selected?: Route
  focus: Focus | null
  layer: HeatmapLayer
  playhead: Playhead
  dimmed: boolean
  drive: Drive | null
  pinRequest: PinRequest | null
  following: boolean
  onLookAround: () => void
  options: MapOptions
  changeOptions: (next: Partial<MapOptions>) => void
  onLayerChange: (layer: HeatmapLayer) => void
  onSelect: (id: string) => void
  onFocus: (focus: Focus | null) => void
}

export default function TripMap(props: Props) {
  const { plan, selected, focus, layer, playhead, dimmed, onLayerChange, onSelect, onFocus } = props
  const { pinRequest, drive, following, onLookAround, options, changeOptions } = props
  const container = useRef<HTMLDivElement>(null)
  const { map, fitControl, failed } = useMap(container)

  // Up close the risk is on the road itself, so the wash around it steps back.
  useHeatmap(map, plan, layer, playhead, options.heatmap ? (drive ? 0.35 : 1) : 0)
  const [menuOpen, setMenuOpen] = useState(false)
  useBaseLayers(map, options, menuOpen)
  useRouteLayers(map, fitControl, plan, selected, onSelect, onFocus)
  useTruck(map, plan, selected, playhead)
  useDriveMap(map, fitControl, plan, drive, following, options.tilted, playhead, onLookAround)

  useEffect(() => {
    const visible = options.times && !drive ? 'visible' : 'none'
    map?.setLayoutProperty('checkpoint-eta', 'visibility', visible)
  }, [map, options.times, drive])

  const focused =
    focus && plan?.routes.find((r) => r.id === focus.routeId)?.checkpoints[focus.checkpoint]
  const popup = usePopup(map, focused?.position, () => onFocus(null))

  return (
    <div className="map-shell" data-dimmed={dimmed || undefined}>
      <div ref={container} className="map" />
      {failed && (
        <p className="map-message">
          The map could not load. Route results in the panel are still correct.
        </p>
      )}
      {map && pinRequest && <PinPicker map={map} request={pinRequest} />}
      <MapMenu options={options} open={menuOpen} onOpen={setMenuOpen} onChange={changeOptions} />
      {plan && options.heatmap && (
        <LayerSwitch
          value={layer}
          thresholds={plan.thresholds}
          simulated={plan.trip.simulated}
          onChange={onLayerChange}
        />
      )}
      {focused && plan && popup(<CheckpointCard checkpoint={focused} loadLb={plan.trip.load_lb} />)}
    </div>
  )
}

/** A marker that drives the selected route as the playhead moves. */
function useTruck(
  map: MapLibre | null,
  plan: Plan | undefined,
  route: Route | undefined,
  playhead: Playhead,
) {
  const track = useMemo(() => route && buildTrack(route), [route])
  const departure = plan?.trip.departure
  useEffect(() => {
    if (!map || !track || departure === undefined) return
    const element = document.createElement('div')
    element.className = 'truck'
    element.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 6h11v9H2zM14 9h4l3 3v3h-7z"/><circle cx="6.5" cy="17" r="2"/><circle cx="17.5" cy="17" r="2"/></svg>'
    const marker = new Marker({ element })
    const move = () => marker.setLngLat(positionAt(track, departure + playhead.get() * 3600))
    move()
    marker.addTo(map)
    const stop = playhead.subscribe(move)
    return () => {
      stop()
      marker.remove()
    }
  }, [map, track, departure, playhead])
}

function usePopup(
  map: MapLibre | null,
  position: [number, number] | undefined,
  onClose: () => void,
) {
  const [element, portal] = usePortal()
  const close = useRef(onClose)
  useEffect(() => void (close.current = onClose))

  const [lon, lat] = position ?? []
  useEffect(() => {
    if (!map || lon === undefined || lat === undefined) return
    const popup = new Popup({
      offset: 14,
      focusAfterOpen: false,
      closeOnClick: false,
      maxWidth: '280px',
    })
      .setLngLat([lon, lat])
      .setDOMContent(element)
      .addTo(map)
    const closed = () => close.current()
    popup.on('close', closed)
    // Keep the whole card in view, clear of the controls above it.
    const { x, y } = map.project([lon, lat])
    const { clientWidth, clientHeight } = map.getContainer()
    const fits = x > 150 && x < clientWidth - 150 && y > CARD_ROOM && y < clientHeight - 20
    if (!fits) map.easeTo({ center: [lon, lat], offset: [0, Math.min(90, clientHeight / 5)] })
    return () => {
      popup.off('close', closed)
      popup.remove()
    }
  }, [map, element, lon, lat])
  return portal
}
