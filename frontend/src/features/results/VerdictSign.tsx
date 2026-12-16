import { useEffect, useRef } from 'react'

import type { Plan } from '../../api/types'
import { calmerAlternative, explainChoice, routeName } from '../../lib/explain'
import { dayClock, duration, miles } from '../../lib/format'

/** The recommendation as a road sign: guide green, warning yellow or stop red. */
export function VerdictSign({ plan, takeFocus }: { plan: Plan; takeFocus: boolean }) {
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
    </section>
  )
}

function cautions({ routes: [best] }: Plan) {
  const { severe, high, no_data } = best.exposure.miles
  const risky = [
    severe > 0 && `${miles(severe)} of Severe`,
    high > 0 && `${miles(high)} of High`,
  ].filter(Boolean)
  return [
    risky.length > 0 && `Expect ${risky.join(' and ')} risk on the way.`,
    no_data > 0 && `${miles(no_data)} have no forecast.`,
  ]
    .filter(Boolean)
    .join(' ')
}
