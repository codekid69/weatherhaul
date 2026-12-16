import { describe, expect, it } from 'vitest'

import type { Thresholds } from '../api/types'
import { severity } from './risk'

const WIND: Thresholds = [25, 35, 45, 55]

describe('severity', () => {
  it.each([
    [0, 0],
    [24.9, 0],
    [25, 1],
    [30, 1],
    [35, 2],
    [54.9, 3],
    [55, 4],
    [90, 4],
  ])('puts %s mph in level %s', (mph, level) => {
    expect(Math.floor(severity(mph, WIND))).toBe(level)
  })

  it('rises evenly inside a level', () => {
    expect(severity(30, WIND)).toBeCloseTo(1.5)
  })

  it('skips levels that a load rule removed', () => {
    const over40000: Thresholds = [25, 35, 35, 45]
    expect(severity(34.9, over40000)).toBeLessThan(2)
    expect(Math.floor(severity(35, over40000))).toBe(3)
    expect(severity(45, over40000)).toBe(4)
  })
})
