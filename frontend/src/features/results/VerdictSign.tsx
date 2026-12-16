import { Clock } from 'lucide-react'
import { useEffect, useRef } from 'react'

import type { Plan, Verdict } from '../../api/types'
import { calmerAlternative, explainChoice, routeName } from '../../lib/explain'
import { dayClock, duration, miles, weekdayClock } from '../../lib/format'

/** The recommendation as a road sign: guide green, warning yellow or stop red. */
interface Props {
  plan: Plan
  takeFocus: boolean
  onLeaveAt: (departure: number) => void
}

export function VerdictSign({ plan, takeFocus, onLeaveAt }: Props) {
  const later = plan.later_departure
  const heading = useRef<HTMLHeadingElement>(null)
  // The form that had focus is gone. Moving it here also reads the answer to screen readers.
  useEffect(() => {
    if (takeFocus) heading.current?.focus({ preventScroll: true })
  }, [takeFocus, plan])
  const [best] = plan.routes
  const arrival = best.checkpoints[best.checkpoints.length - 1].eta
  const blocked = best.exposure.miles.no_travel

  return (
    <section className={`sign sign-${plan.verdict}`} aria-label="Recommendation">
      {plan.verdict === 'stop' ? (
        <>
          <h2 ref={heading} tabIndex={-1}>
            Do not depart
          </h2>
          <p>
            Every route meets No Travel weather. Route {best.id} on {routeName(best)} has the least,{' '}
            {miles(blocked)}. Choose another departure time.
          </p>
        </>
      ) : (
        <>
          <h2 ref={heading} tabIndex={-1}>
            Take {routeName(best)}
          </h2>
          <p className="sign-facts">
            {duration(best.seconds)}, arrive {dayClock(arrival, plan.trip.destination_timezone)}
          </p>
          <p>
            {plan.verdict === 'caution' && `${cautions(plan)} `}
            {explainChoice(plan)} {calmerAlternative(plan)}
          </p>
        </>
      )}
      {later && (
        <button className="sign-action" onClick={() => onLeaveAt(later.departure)}>
          <Clock aria-hidden="true" />
          Leave {weekdayClock(later.departure, plan.trip.origin_timezone)} instead
          <small>{LATER[later.verdict]}</small>
        </button>
      )}
    </section>
  )
}

const LATER: Record<Verdict, string> = {
  go: 'Low or Moderate risk, no official warnings',
  caution: 'No more No Travel weather',
  stop: '',
}

function cautions({ routes: [best] }: Plan) {
  const { severe, high, no_data } = best.exposure.miles
  const risky = [
    severe > 0 && `${miles(severe)} of Severe`,
    high > 0 && `${miles(high)} of High`,
  ].filter(Boolean)
  const warnings = best.alerts.filter((alert) => alert.is_warning).map((alert) => alert.event)
  return [
    warnings.length > 0 && `${warnings.join(' and ')} in force on this route.`,
    risky.length > 0 && `Expect ${risky.join(' and ')} risk on the way.`,
    no_data > 0 && `${miles(no_data)} have no forecast.`,
  ]
    .filter(Boolean)
    .join(' ')
}
