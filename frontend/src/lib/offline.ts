import { fetchRoadAhead } from '../api/client'
import type { LngLat, Route } from '../api/types'
import { pointAt, stretch, writeLine } from './road'

export const ROAD_WINDOW = 30 // miles of road data asked for at a time

const TILES = 'https://tiles.openfreemap.org/planet'
const AT_ONCE = 8
const AVERAGE_TILE_MB = 0.02 // measured along one 560 mile route

/** Every map tile needed to drive a route: the way there, and close up around each turn. */
function tilesFor(route: Route): string[] {
  const tiles = new Set<string>()
  const add = (zoom: number, [lon, lat]: LngLat) => {
    const n = 2 ** zoom
    const x = Math.floor(((lon + 180) / 360) * n)
    const sin = Math.sin((lat * Math.PI) / 180)
    const y = Math.floor((0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * n)
    tiles.add(`${zoom}/${x}/${y}`)
  }
  for (let mile = 0; mile <= route.miles; mile += 0.8) {
    const point = pointAt(route.road, mile)
    for (const zoom of [5, 6, 7, 8, 9, 10, 11, 12, 13]) add(zoom, point)
  }
  for (const { mile } of route.directions)
    for (let near = mile - 0.8; near <= mile + 0.4; near += 0.2)
      add(14, pointAt(route.road, Math.min(route.miles, Math.max(0, near))))
  return [...tiles]
}

export const offlineSizeMb = (route: Route) =>
  Math.max(1, Math.round(tilesFor(route).length * AVERAGE_TILE_MB))

export const canSaveOffline = () => Boolean(navigator.serviceWorker?.controller)

/**
 * Downloads the map and road data along a route. The service worker stores what passes through it,
 * so fetching is all this has to do. The plan itself is stored already.
 */
export async function saveOffline(
  route: Route,
  onProgress: (share: number) => void,
  signal: AbortSignal,
) {
  const { tiles } = (await (await fetch(TILES, { signal })).json()) as { tiles: string[] }
  const jobs = tilesFor(route).map((tile) => {
    const [z, x, y] = tile.split('/')
    const url = tiles[0].replace('{z}', z).replace('{x}', x).replace('{y}', y)
    return () => fetch(url, { signal })
  })
  const pages: (() => Promise<unknown>)[] = []
  for (let from = 0; from < route.miles - 0.2; from += ROAD_WINDOW)
    pages.push(() => fetchRoadAhead(roadWindow(route, from), signal))

  let done = 0
  let failed = 0
  const total = jobs.length + pages.length
  const run = async (queue: (() => Promise<unknown>)[]) => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      await job().catch(() => failed++)
      signal.throwIfAborted()
      onProgress(++done / total)
    }
  }
  // Road data goes one at a time: that server asks to be used gently.
  await Promise.all([run(pages), ...Array.from({ length: AT_ONCE }, () => run(jobs))])
  if (failed > total * 0.05) throw new Error('Too much of the map did not arrive')
}

export const roadWindow = (route: Route, from: number) =>
  writeLine(stretch(route.road, from, Math.min(route.miles, from + ROAD_WINDOW)))
