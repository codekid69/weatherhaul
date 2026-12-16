import type { Cause, Level, Thresholds, Weather } from '../api/types'

/** Mildest first. */
export const LEVELS: Level[] = ['low', 'moderate', 'high', 'severe', 'no_travel']

export const LEVEL_LABEL: Record<Level, string> = {
  low: 'Low',
  moderate: 'Moderate',
  high: 'High',
  severe: 'Severe',
  no_travel: 'No Travel',
  no_data: 'No data',
}

/** Kept in step with the --risk-* tokens. Canvas and WebGL cannot read CSS variables. */
export const LEVEL_COLOR: Record<Level, string> = {
  low: '#2f9e6b',
  moderate: '#f2c230',
  high: '#ee7b26',
  severe: '#cf2e3c',
  no_travel: '#5a1c69',
  no_data: '#98a2b0',
}

/**
 * Where a value sits on the risk scale: the whole part is the level index, the fraction is the
 * progress to the next one. Load rules can give two levels the same start, which skips a level.
 */
export function severity(value: number, starts: Thresholds): number {
  let level = 0
  while (level < 4 && value >= starts[level]) level++
  if (level === 4) return 4
  const from = level === 0 ? 0 : starts[level - 1]
  return level + (value - from) / (starts[level] - from)
}

const UNIT: Record<Cause, string> = { wind: 'mph', rain: 'in/hr', snow: 'in/hr' }

export function formatReading(kind: Cause, weather: Weather): string {
  const value = weather[kind]
  return `${kind === 'wind' ? Math.round(value) : value.toFixed(2)} ${UNIT[kind]}`
}
