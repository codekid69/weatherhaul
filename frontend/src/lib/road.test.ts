import { describe, expect, it } from 'vitest'

import { headingAt, locate, pointAt, readRoad, type Road, stretch, writeLine } from './road'

// One degree north, then one degree east, at the equator: about 69 miles each.
const road: Road = {
  points: [
    [0, 0],
    [0, 1],
    [1, 1],
  ],
  miles: [0, 69, 138],
}

it('reads the encoded line and scales it to the stated length', () => {
  const read = readRoad('_p~iF~ps|U_ulLnnqC_mqNvxq`@', 1000)
  expect(read.points).toEqual([
    [-120.2, 38.5],
    [-120.95, 40.7],
    [-126.453, 43.252],
  ])
  expect(read.miles[2]).toBeCloseTo(1000)
})

it('finds points and headings along the way', () => {
  expect(pointAt(road, 34.5)).toEqual([0, 0.5])
  expect(pointAt(road, 999)).toEqual([1, 1])
  expect(headingAt(road, 10)).toBeCloseTo(0)
  expect(headingAt(road, 100)).toBeCloseTo(90, 0)
  expect(headingAt(road, 138)).toBeCloseTo(90, 0)
})

it('cuts stretches that join', () => {
  const [a, b] = [stretch(road, 0, 50), stretch(road, 50, 138)]
  expect(a.at(-1)).toEqual(b[0])
  expect(b).toContainEqual([0, 1])
  expect(b.at(-1)).toEqual([1, 1])
})

describe('locate', () => {
  it('snaps a position to the road', () => {
    const { mile, offMiles } = locate(road, [0.01, 0.5])
    expect(mile).toBeCloseTo(34.5, 0)
    expect(offMiles).toBeCloseTo(0.69, 1)
  })

  it('reports how far away someone elsewhere is', () => {
    expect(locate(road, [77.2, 28.6]).offMiles).toBeGreaterThan(1000)
  })
})

it('writes a line it can read back', () => {
  const points: [number, number][] = [
    [-104.98, 39.74],
    [-104.97, 39.7],
    [-104.99, 39.65],
  ]
  expect(readRoad(writeLine(points), 1).points).toEqual(points)
})
