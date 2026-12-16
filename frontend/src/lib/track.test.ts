import { expect, it } from 'vitest'

import type { Checkpoint, Route } from '../api/types'
import { buildTrack, positionAt } from './track'

const checkpoint = (eta: number, path: [number, number][]) => ({ eta, path }) as Checkpoint

// Due north: 0 to 1 degree in the first hour, 1 to 2 in the next.
const track = buildTrack({
  checkpoints: [
    checkpoint(0, [[0, 0], [0, 0.5]]),
    checkpoint(3600, [[0, 0.5], [0, 1.5]]),
    checkpoint(7200, [[0, 1.5], [0, 2]]),
  ],
} as Route) // prettier-ignore

it.each([
  [-10, 0],
  [0, 0],
  [1800, 0.5],
  [3600, 1],
  [7200, 2],
  [99999, 2],
])('places the truck after %s seconds', (moment, latitude) => {
  expect(positionAt(track, moment)[1]).toBeCloseTo(latitude)
})
