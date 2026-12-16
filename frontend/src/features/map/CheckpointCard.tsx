import { CloudRain, Snowflake, Wind } from 'lucide-react'

import type { Checkpoint } from '../../api/types'
import { dayClock, pounds } from '../../lib/format'
import { formatReading, LEVEL_LABEL } from '../../lib/risk'

export function CheckpointCard({ checkpoint, loadLb }: { checkpoint: Checkpoint; loadLb: number }) {
  const { mile, eta, timezone, level, cause, load_rule, weather } = checkpoint
  return (
    <div className="checkpoint-card">
      <p className={`level level-${level}`}>{LEVEL_LABEL[level]}</p>
      <h4>
        Mile {Math.round(mile)}, {dayClock(eta, timezone)}
      </h4>
      {weather ? (
        <dl>
          <dt>
            <Wind aria-hidden="true" /> Wind
          </dt>
          <dd data-cause={cause === 'wind' || undefined}>
            {formatReading('wind', weather)} <small>gusts {Math.round(weather.gust)}</small>
          </dd>
          <dt>
            <CloudRain aria-hidden="true" /> Rain
          </dt>
          <dd data-cause={cause === 'rain' || undefined}>{formatReading('rain', weather)}</dd>
          <dt>
            <Snowflake aria-hidden="true" /> Snow
          </dt>
          <dd data-cause={cause === 'snow' || undefined}>{formatReading('snow', weather)}</dd>
        </dl>
      ) : (
        <p>No forecast for this place and time.</p>
      )}
      {load_rule && <p className="muted">Raised one level for a {pounds(loadLb)} load.</p>}
    </div>
  )
}
