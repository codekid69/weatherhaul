import { expect, it } from 'vitest'

import type { Plan, Route } from '../api/types'
import { explainChoice } from './explain'

const route = (id: string, hours: number, noTravel = 0) =>
  ({ id, seconds: hours * 3600, exposure: { miles: { no_travel: noTravel } } }) as Route
const plan = (decided_by: Plan['decided_by'], ...routes: Route[]) =>
  ({ decided_by, routes }) as Plan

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
