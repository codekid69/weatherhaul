import { useQuery } from '@tanstack/react-query'

import { fetchRoadAhead } from '../../api/client'
import type { RoadAhead, Route } from '../../api/types'
import { stretch, writeLine } from '../../lib/road'

const WINDOW = 30 // miles asked for at a time
const WARN_WITHIN = 1.5 // miles

export interface Upcoming {
  speedLimit: number | null
  /** The next thing that answers "which road?" or needs a lower gear. */
  notice: { kind: 'bridge' | 'tunnel' | 'grade'; inMiles: number; grade: number } | null
}

/** Speed limit here and the next bridge, tunnel or steep grade. Empty while unknown. */
export function useRoadAhead(route: Route, mile: number, nextTurn: number): Upcoming {
  const page = Math.floor(mile / WINDOW)
  const here = usePage(route, page)
  usePage(route, page + 1) // fetched early, so crossing into it is seamless
  const offset = page * WINDOW

  let speedLimit: number | null = null
  let notice: Upcoming['notice'] = null
  for (const part of here ?? []) {
    const [from, to] = [part.from + offset, part.to + offset]
    if (to <= mile) continue
    if (from <= mile) speedLimit = part.speed_limit
    if (from - mile > WARN_WITHIN) break
    // At a junction even a short bridge settles the question of which road to take.
    const atJunction = part.level === 'bridge' && Math.abs(from - nextTurn) < 0.25
    const kind = atJunction ? 'bridge' : kindOf(part)
    if (kind && !notice) notice = { kind, inMiles: Math.max(0, from - mile), grade: part.grade }
  }
  return { speedLimit, notice }
}

/** Long enough to notice. Highways cross a short bridge every mile, and nobody needs telling. */
function kindOf({ from, to, level, grade }: RoadAhead) {
  if (level === 'tunnel') return 'tunnel'
  if (level === 'bridge' && to - from > 0.12) return 'bridge'
  return grade && to - from > 0.5 ? 'grade' : null
}

function usePage(route: Route, page: number) {
  const from = page * WINDOW
  return useQuery({
    queryKey: ['road-ahead', route.road, page],
    queryFn: ({ signal }) =>
      fetchRoadAhead(
        writeLine(stretch(route.road, from, Math.min(route.miles, from + WINDOW))),
        signal,
      ),
    enabled: from < route.miles - 0.2,
    staleTime: Infinity,
  }).data
}
