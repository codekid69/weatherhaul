import { describe, expect, it } from 'vitest'

import type { Plan, Route } from '../api/types'
import * as explain from './explain'

// Durations use non-breaking spaces. Plain ones keep the expectations readable.
const plain = (text: string | null) => text && text.replaceAll('\u00a0', ' ')
const explainChoice = (p: Plan) => plain(explain.explainChoice(p))
const calmerAlternative = (p: Plan) => plain(explain.calmerAlternative(p))

const route = (id: string, hours: number, noTravel = 0) =>
  ({ id, seconds: hours * 3600, exposure: { miles: { no_travel: noTravel } } }) as Route
const plan = (decided_by: Plan['decided_by'], ...routes: Route[]) =>
  ({ decided_by, routes, compared_with: routes[1]?.id ?? null }) as Plan

it('says what safety costs in time', () => {
  expect(explainChoice(plan('no_travel_miles', route('A', 5), route('B', 4, 70)))).toBe(
    '70 fewer No Travel miles than route B, for 1 h more driving.',
  )
})

it('says when time settled it', () => {
  expect(explainChoice(plan('travel_time', route('A', 4), route('B', 4.5)))).toBe(
    'Weather risk is about the same as route B, and this is 30 min faster.',
  )
})

it('copes with a single route', () => {
  expect(explainChoice(plan(null, route('A', 4)))).toMatch(/only sensible route/)
})

describe('calmerAlternative', () => {
  const withRisk = (r: Route, average: number, bad = 0) =>
    ({
      ...r,
      exposure: { average, miles: { no_travel: bad, severe: 0, high: 0, no_data: 0 } },
    }) as Route
  const best = withRisk(route('A', 6.8), 0.11)

  it('names a calmer route that was passed over', () => {
    expect(calmerAlternative(plan('travel_time', best, withRisk(route('C', 9), 0.05)))).toBe(
      'Route C is slightly calmer but takes 2 h 12 min longer.',
    )
  })

  it('stays quiet when no route is calmer', () => {
    expect(calmerAlternative(plan('travel_time', best, withRisk(route('B', 9), 0.2)))).toBeNull()
  })

  it('never calls a route with No Travel miles calmer', () => {
    expect(
      calmerAlternative(plan('travel_time', best, withRisk(route('C', 9), 0.05, 10))),
    ).toBeNull()
  })
})
