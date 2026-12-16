import type { Cause, Plan } from '../../api/types'
import type { HeatmapLayer } from '../../lib/heatmap'
import { LEVEL_LABEL, LEVELS } from '../../lib/risk'

const LAYERS: { id: HeatmapLayer; label: string }[] = [
  { id: 'risk', label: 'Risk' },
  { id: 'wind', label: 'Wind' },
  { id: 'rain', label: 'Rain' },
  { id: 'snow', label: 'Snow' },
]

interface Props {
  value: HeatmapLayer
  thresholds: Plan['thresholds']
  simulated: boolean
  onChange: (layer: HeatmapLayer) => void
}

export function LayerSwitch({ value, thresholds, simulated, onChange }: Props) {
  return (
    <div className="layer-switch">
      <div role="radiogroup" aria-label="Weather layer" className="layer-tabs">
        {LAYERS.map(({ id, label }) => (
          <button key={id} role="radio" aria-checked={id === value} onClick={() => onChange(id)}>
            {label}
          </button>
        ))}
      </div>
      <ul className="legend">
        {LEVELS.map((level, i) => {
          const range = value === 'risk' ? null : rangeOf(value, thresholds[value], i)
          if (range === '') return null // a load rule removed this level
          return (
            <li key={level}>
              <i style={{ background: `var(--risk-${level})` }} />
              {LEVEL_LABEL[level]}
              {range && <span>{range}</span>}
            </li>
          )
        })}
      </ul>
      {simulated && <p className="simulated">Simulated storm, not a forecast</p>}
    </div>
  )
}

function rangeOf(cause: Cause, starts: number[], level: number) {
  const from = starts[level - 1]
  const to = starts[level]
  if (from === to) return ''
  const unit = cause === 'wind' ? ' mph' : ' in/hr'
  if (from === undefined) return `under ${to}${unit}`
  if (to === undefined) return cause === 'wind' ? `${from}${unit} and up` : `over ${from}${unit}`
  return `${from} to ${to}`
}
