import type { LngLat, Route } from '../api/types'

export interface Track {
  positions: LngLat[]
  times: number[] // unix seconds, same length
}

/** The whole route with a time at every point, for placing the truck at any moment. */
export function buildTrack(route: Route): Track {
  const positions: LngLat[] = []
  const times: number[] = []
  route.checkpoints.forEach((checkpoint, i) => {
    const before = route.checkpoints[i - 1]
    const after = route.checkpoints[i + 1]
    const start = before ? (before.eta + checkpoint.eta) / 2 : checkpoint.eta
    const end = after ? (checkpoint.eta + after.eta) / 2 : checkpoint.eta
    const along = cumulative(checkpoint.path)
    const total = along[along.length - 1] || 1
    checkpoint.path.forEach((position, k) => {
      positions.push(position)
      times.push(start + ((end - start) * along[k]) / total)
    })
  })
  return { positions, times }
}

export function positionAt({ positions, times }: Track, moment: number): LngLat {
  let low = 0
  let high = times.length - 1
  if (moment <= times[low]) return positions[low]
  if (moment >= times[high]) return positions[high]
  while (high - low > 1) {
    const middle = (low + high) >> 1
    if (times[middle] <= moment) low = middle
    else high = middle
  }
  const t = (moment - times[low]) / (times[high] - times[low] || 1)
  const [a, b] = [positions[low], positions[high]]
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
}

function cumulative(path: LngLat[]): number[] {
  const shrink = Math.cos((path[0][1] * Math.PI) / 180)
  let total = 0
  return path.map(([lon, lat], i) => {
    if (i) total += Math.hypot((lon - path[i - 1][0]) * shrink, lat - path[i - 1][1])
    return total
  })
}
