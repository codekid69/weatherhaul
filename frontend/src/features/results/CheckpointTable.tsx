import { CloudRain, Snowflake, Wind } from 'lucide-react'
import { useEffect, useRef } from 'react'

import type { Focus } from '../../App'
import type { Checkpoint, Route } from '../../api/types'
import { clock, dayClock, zoneName } from '../../lib/format'
import { LEVEL_LABEL } from '../../lib/risk'

interface Props {
  route: Route
  focus: Focus | null
  onFocus: (focus: Focus | null) => void
}

export function CheckpointTable({ route, focus, onFocus }: Props) {
  const body = useRef<HTMLTableSectionElement>(null)
  const active = focus?.routeId === route.id ? focus.checkpoint : -1

  // Bring a checkpoint clicked on the map into view, without moving rows already visible.
  useEffect(() => {
    if (active >= 0) body.current?.rows[active]?.scrollIntoView({ block: 'nearest' })
  }, [active])

  return (
    <section className="checkpoints">
      <h3>Checkpoints on route {route.id}</h3>
      <table>
        <thead>
          <tr>
            <th>Mile</th>
            <th>Arrive</th>
            <th>
              <Wind aria-hidden="true" /> Wind
            </th>
            <th>
              <CloudRain aria-hidden="true" /> Rain
            </th>
            <th>
              <Snowflake aria-hidden="true" /> Snow
            </th>
            <th>Risk</th>
          </tr>
        </thead>
        <tbody ref={body}>
          {route.checkpoints.map((checkpoint, i) => (
            <tr
              key={checkpoint.mile}
              aria-current={i === active || undefined}
              onClick={() => onFocus(i === active ? null : { routeId: route.id, checkpoint: i })}
            >
              <td>
                <button aria-label={`Show mile ${Math.round(checkpoint.mile)} on the map`}>
                  {Math.round(checkpoint.mile)}
                </button>
              </td>
              <td title={dayClock(checkpoint.eta, checkpoint.timezone)}>
                {clock(checkpoint.eta, checkpoint.timezone)}
                {zoneChanged(route.checkpoints, i) && (
                  <small> {zoneName(checkpoint.timezone, new Date(checkpoint.eta * 1000))}</small>
                )}
              </td>
              <Reading checkpoint={checkpoint} />
              <td>
                <span className={`level level-${checkpoint.level}`}>
                  {LEVEL_LABEL[checkpoint.level]}
                </span>
                {checkpoint.load_rule && <small className="load-note">raised by load</small>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function Reading({ checkpoint: { weather, cause } }: { checkpoint: Checkpoint }) {
  if (!weather) return <td colSpan={3}>No forecast for this place and time</td>
  return (
    <>
      <td data-cause={cause === 'wind' || undefined}>{weather.wind.toFixed(1)}</td>
      <td data-cause={cause === 'rain' || undefined}>{amount(weather.rain)}</td>
      <td data-cause={cause === 'snow' || undefined}>{amount(weather.snow)}</td>
    </>
  )
}

const amount = (value: number) => (value < 0.005 ? '0' : value.toFixed(2))

const zoneChanged = (all: Checkpoint[], i: number) =>
  i === 0 || zoneName(all[i].timezone) !== zoneName(all[i - 1].timezone)
