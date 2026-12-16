import { Layers, Map as MapIcon, Mountain, Satellite, X } from 'lucide-react'
import { useEffect, useRef } from 'react'

import type { MapOptions } from '../../lib/map-options'

const BASES = [
  { id: 'map', label: 'Map', Icon: MapIcon },
  { id: 'satellite', label: 'Satellite', Icon: Satellite },
  { id: 'terrain', label: 'Terrain', Icon: Mountain },
] as const

const OVERLAYS = [
  { id: 'heatmap', label: 'Weather forecast', note: 'Along your routes' },
  { id: 'radar', label: 'Live radar', note: 'Rain and snow falling now' },
  { id: 'times', label: 'Arrival times', note: 'At each checkpoint' },
] as const

interface Props {
  options: MapOptions
  open: boolean
  onOpen: (open: boolean) => void
  onChange: (next: Partial<MapOptions>) => void
}

/** Everything the map can show, off to one side so the map itself stays clear. */
export function MapMenu({ options, open, onOpen, onChange }: Props) {
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const dismiss = (event: Event) => {
      if (
        event instanceof KeyboardEvent
          ? event.key === 'Escape'
          : !root.current?.contains(event.target as Node)
      )
        onOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', dismiss)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('keydown', dismiss)
    }
  }, [open, onOpen])

  return (
    <div className="map-menu" ref={root}>
      <button
        className="map-menu-button"
        aria-expanded={open}
        aria-label="Map layers"
        title="Map layers"
        onClick={() => onOpen(!open)}
      >
        {open ? <X aria-hidden="true" /> : <Layers aria-hidden="true" />}
      </button>
      {open && (
        <div className="map-menu-panel">
          <fieldset className="map-bases">
            <legend>Map type</legend>
            {BASES.map(({ id, label, Icon }) => (
              <label key={id}>
                <input
                  type="radio"
                  name="base"
                  checked={options.base === id}
                  onChange={() => onChange({ base: id })}
                />
                <span>
                  <Icon aria-hidden="true" />
                  {label}
                </span>
              </label>
            ))}
          </fieldset>
          <fieldset className="map-overlays">
            <legend>Show on the map</legend>
            {OVERLAYS.map(({ id, label, note }) => (
              <label key={id}>
                <span>
                  {label}
                  <small>{note}</small>
                </span>
                <input
                  type="checkbox"
                  role="switch"
                  checked={options[id]}
                  onChange={(event) => onChange({ [id]: event.target.checked })}
                />
              </label>
            ))}
          </fieldset>
        </div>
      )}
    </div>
  )
}
