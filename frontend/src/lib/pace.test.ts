import { describe, expect, it } from 'vitest'

import type { Checkpoint, Plan, Route } from '../api/types'
import { hazardAhead, plannedPace, riskAt } from './pace'

// One place, 100 miles ahead. Calm, except for a gale from hour 2 to hour 4.
const wind = Array.from({ length: 49 }, (_, hour) => [hour >= 2 && hour <= 4 ? 50 : 10])
const still = wind.map(() => [0])
const plan = {
  heatmap: {
    nodes: [],
    road_points: [[-100, 40]],
    start: 0,
    hours: 48,
    wind,
    rain: still,
    snow: still,
  },
  thresholds: { wind: [25, 35, 45, 55], rain: [0.1, 0.25, 0.5, 1], snow: [0.5, 1, 2, 3] },
} as unknown as Plan
const route = {
  checkpoints: [
    { mile: 0, eta: 0, position: [-100, 40] },
    { mile: 100, eta: 2 * 3600, position: [-100, 40] },
  ] as Checkpoint[],
} as Route

it('reads the risk at any hour, and admits when there is no forecast', () => {
  expect(riskAt(plan, [-100, 40], 0)?.level).toBe('low')
  expect(riskAt(plan, [-100, 40], 3 * 3600)).toEqual({ level: 'severe', cause: 'wind' })
  expect(riskAt(plan, [-100, 40], 60 * 3600)).toBeNull()
})

describe('hazardAhead', () => {
  it('warns when this speed leads into the storm, and says how long to wait', () => {
    const hazard = hazardAhead(plan, route, 0, 0, 40) // there in 2.5 hours
    expect(hazard).toMatchObject({ level: 'severe', cause: 'wind', inMiles: 100, wait: 2 })
  })

  it('is quiet when a faster truck gets through first', () => {
    expect(hazardAhead(plan, route, 0, 0, 100)).toBeNull() // there in 1 hour
  })
})

it('knows the planned speed', () => {
  expect(plannedPace(route, 10)).toBe(50)
})
