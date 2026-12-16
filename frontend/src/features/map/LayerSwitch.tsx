import { CloudRain, type LucideIcon, ShieldAlert, Snowflake, Wind } from 'lucide-react'

import type { Cause, Plan } from '../../api/types'
import type { HeatmapLayer } from '../../lib/heatmap'
import { LEVEL_LABEL, LEVELS } from '../../lib/risk'

const LAYERS: { id: HeatmapLayer; label: string; Icon: LucideIcon }[] = [
  { id: 'risk', label: 'Risk', Icon: ShieldAlert },
  { id: 'wind', label: 'Wind', Icon: Wind },
  { id: 'rain', label: 'Rain', Icon: CloudRain },
  { id: 'snow', label: 'Snow', Icon: Snowflake },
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
      <fieldset className="layer-tabs">
        <legend className="visually-hidden">Weather layer</legend>
        {LAYERS.map(({ id, label, Icon }) => (
          <label key={id}>
            <input type="radio" name="layer" checked={id === value} onChange={() => onChange(id)} />
            <span>
              <Icon aria-hidden="true" />
              {label}
            </span>
          </label>
        ))}
      </fieldset>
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
