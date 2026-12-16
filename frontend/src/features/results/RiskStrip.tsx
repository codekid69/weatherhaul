import type { Route } from '../../api/types'
import { LEVEL_LABEL } from '../../lib/risk'

/** A route drawn as one straight road, coloured by the risk of each stretch. */
export function RiskStrip({ route }: { route: Route }) {
  return (
    <div
      className="risk-strip"
      role="img"
      aria-label={`Worst risk ${LEVEL_LABEL[route.exposure.worst]}, origin on the left`}
    >
      {mergeStretches(route).map(({ level, miles }, i) => (
        <span key={i} style={{ flexGrow: miles, background: `var(--risk-${level})` }} />
      ))}
    </div>
  )
}

function mergeStretches({ checkpoints, miles }: Route) {
  const stretches: { level: string; miles: number }[] = []
  checkpoints.forEach((checkpoint, i) => {
    const start = i ? (checkpoints[i - 1].mile + checkpoint.mile) / 2 : 0
    const end = checkpoints[i + 1] ? (checkpoint.mile + checkpoints[i + 1].mile) / 2 : miles
    const last = stretches[stretches.length - 1]
    if (last?.level === checkpoint.level) last.miles += end - start
    else stretches.push({ level: checkpoint.level, miles: end - start })
  })
  return stretches
}
