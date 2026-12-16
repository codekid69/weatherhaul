import type { Cause, Heatmap, LngLat, Route, Thresholds } from '../api/types'
import { isLight } from './device'
import { LEVEL_COLOR, LEVELS, severity } from './risk'

export type HeatmapLayer = 'risk' | Cause

const CAUSES: Cause[] = ['wind', 'rain', 'snow']
// Longest side of the canvas. The GPU smooths the rest, and a phone shows it smaller anyway.
const MAX_PIXELS = isLight ? 180 : innerWidth <= 860 ? 260 : 400
const NEIGHBOURS = 12 // forecasts blended into each pixel: 9 from the grid, 3 from the road
const ROAD_REACH_MILES = 14 // how far a checkpoint's own forecast outweighs the grid
const CORRIDOR_MILES = 40 // matches CORRIDOR_MI in the API
const MILES_PER_DEGREE = 69
const SHADES = 64 // colour table entries per risk level
const EDGE = 0.1 // share of a level spent blending into the one before it
const LAYER_ALPHA = [0.16, 0.5, 0.56, 0.6, 0.62] // Low stays faint so the map reads through

const mercator = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))
const latitude = (y: number) => (Math.atan(Math.exp(y)) * 360) / Math.PI - 90

/**
 * Paints the corridor forecast to a canvas that sits on the map.
 *
 * Everything that depends only on position is worked out once in the constructor. A frame is then
 * one pass over the visible pixels, which is what keeps the slider smooth.
 */
export class HeatmapPainter {
  readonly canvas = document.createElement('canvas')
  /** Corners for the map source: top left, top right, bottom right, bottom left. */
  readonly corners: [LngLat, LngLat, LngLat, LngLat]

  readonly #heatmap: Heatmap
  readonly #thresholds: Record<Cause, Thresholds>
  readonly #context: CanvasRenderingContext2D
  readonly #image: ImageData
  readonly #pixels: Uint32Array // offsets of the pixels inside the corridor
  readonly #opacity: Float32Array // 1 over the road, fading to 0 at the corridor edge
  readonly #nodes: Int32Array // the values around each pixel
  readonly #weights: Float32Array
  readonly #blended: Record<Cause, Float32Array>
  readonly #active: Cause[]

  constructor(heatmap: Heatmap, thresholds: Record<Cause, Thresholds>, routes: Route[]) {
    this.#heatmap = heatmap
    this.#thresholds = thresholds

    const east = heatmap.west + (heatmap.columns - 1) * heatmap.step
    const north = heatmap.south + (heatmap.rows - 1) * heatmap.step
    const top = mercator(north)
    const bottom = mercator(heatmap.south)
    this.corners = [
      [heatmap.west, north],
      [east, north],
      [east, heatmap.south],
      [heatmap.west, heatmap.south],
    ]

    // Rows are even in Mercator, not latitude, so the weather stays on the road it belongs to.
    const spanX = ((east - heatmap.west) * Math.PI) / 180
    const spanY = top - bottom
    const scale = MAX_PIXELS / Math.max(spanX, spanY)
    const width = Math.max(2, Math.round(spanX * scale))
    const height = Math.max(2, Math.round(spanY * scale))
    this.canvas.width = width
    this.canvas.height = height
    this.#context = this.canvas.getContext('2d')!
    this.#image = this.#context.createImageData(width, height)

    const toPixel = ([lon, lat]: LngLat): [number, number] => [
      ((lon - heatmap.west) / (east - heatmap.west)) * width,
      ((top - mercator(lat)) / spanY) * height,
    ]
    const middle = ((north + heatmap.south) / 2) * (Math.PI / 180)
    const pixelsPerMile = width / ((east - heatmap.west) * MILES_PER_DEGREE * Math.cos(middle))
    const mask = corridorMask(routes, toPixel, width, height, CORRIDOR_MILES * pixelsPerMile)

    const slot = new Int32Array(heatmap.rows * heatmap.columns).fill(-1)
    heatmap.nodes.forEach((node, i) => (slot[node] = i))

    const pixels: number[] = []
    for (let i = 0; i < mask.length; i++) if (mask[i] > 0) pixels.push(i)
    this.#pixels = Uint32Array.from(pixels)
    this.#opacity = Float32Array.from(pixels, (i) => mask[i])
    this.#nodes = new Int32Array(pixels.length * NEIGHBOURS).fill(-1)
    this.#weights = new Float32Array(pixels.length * NEIGHBOURS)

    const milesPerColumn = heatmap.step * MILES_PER_DEGREE * Math.cos(middle)
    const milesPerRow = heatmap.step * MILES_PER_DEGREE
    const road = heatmap.road_points.map(([lon, lat]) => ({
      x: (lon - heatmap.west) / heatmap.step,
      y: (lat - heatmap.south) / heatmap.step,
    }))
    pixels.forEach((pixel, n) => {
      const x = (((pixel % width) + 0.5) / width) * (heatmap.columns - 1)
      const lat = latitude(top - ((Math.floor(pixel / width) + 0.5) / height) * spanY)
      const y = (lat - heatmap.south) / heatmap.step
      let k = n * NEIGHBOURS
      const add = (node: number, weight: number) => {
        this.#nodes[k] = node
        this.#weights[k++] = weight
      }

      // Round falloff from the nine nearest grid points. Plain bilinear blending draws a lone
      // windy point as a diamond.
      for (let row = Math.round(y) - 1; row <= Math.round(y) + 1; row++) {
        for (let column = Math.round(x) - 1; column <= Math.round(x) + 1; column++) {
          const isInside = row >= 0 && column >= 0 && row < heatmap.rows && column < heatmap.columns
          const node = isInside ? slot[row * heatmap.columns + column] : -1
          add(node, Math.exp(-((column - x) ** 2 + (row - y) ** 2) / 0.36))
        }
      }

      // Near the road the checkpoints know better: they are closer together and what is scored.
      const near = road
        .map((point, i) => ({
          node: heatmap.nodes.length + i,
          miles: Math.hypot((point.x - x) * milesPerColumn, (point.y - y) * milesPerRow),
        }))
        .filter(({ miles }) => miles < ROAD_REACH_MILES * 2)
        .sort((a, b) => a.miles - b.miles)
        .slice(0, NEIGHBOURS - 9)
      for (const { node, miles } of near)
        add(node, 80 * Math.exp(-((miles / ROAD_REACH_MILES) ** 2) * 2.5))
    })

    const blank = () => new Float32Array(heatmap.nodes.length + heatmap.road_points.length)
    this.#blended = { wind: blank(), rain: blank(), snow: blank() }
    // Most trips are dry. Leaving out a cause that never reaches Moderate saves a third of a frame.
    this.#active = CAUSES.filter(
      (cause) =>
        cause === 'wind' ||
        heatmap[cause].some((hour) => hour.some((value) => (value ?? 0) >= thresholds[cause][0])),
    )
  }

  paint(hour: number, layer: HeatmapLayer) {
    const causes = layer === 'risk' ? this.#active : [layer]
    causes.forEach((cause) => this.#blendHours(cause, hour))

    const data = new Uint32Array(this.#image.data.buffer)
    const nodes = this.#nodes
    const weights = this.#weights
    for (let n = 0; n < this.#pixels.length; n++) {
      let worst = -1
      for (const cause of causes) {
        const values = this.#blended[cause]
        let sum = 0
        let total = 0
        for (let k = n * NEIGHBOURS; k < (n + 1) * NEIGHBOURS; k++) {
          const value = nodes[k] < 0 ? NaN : values[nodes[k]]
          if (value === value) {
            sum += value * weights[k]
            total += weights[k]
          }
        }
        if (total > 0) worst = Math.max(worst, severity(sum / total, this.#thresholds[cause]))
      }
      const color = worst < 0 ? 0 : COLORS[Math.min(COLORS.length - 1, Math.floor(worst * SHADES))]
      const alpha = Math.round((color >>> 24) * this.#opacity[n])
      data[this.#pixels[n]] = ((alpha << 24) | (color & 0xffffff)) >>> 0
    }
    this.#context.putImageData(this.#image, 0, 0)
  }

  /** The forecast is hourly. Blending neighbours makes the weather move instead of jump. */
  #blendHours(cause: Cause, hour: number) {
    const before = Math.floor(hour)
    const after = Math.min(before + 1, this.#heatmap.hours)
    const past = hour - before
    // Rain and snow are totals for the hour being driven, so they switch to that hour's value
    // early in it, as the checkpoints do. Wind changes evenly.
    const t = cause === 'wind' ? past : Math.min(1, past * 6)
    const [a, b] = [this.#heatmap[cause][before], this.#heatmap[cause][after]]
    const out = this.#blended[cause]
    for (let i = 0; i < out.length; i++) {
      const [from, to] = [a[i], b[i]]
      out[i] = from === null || to === null ? NaN : from + (to - from) * t
    }
  }
}

/** How visible each pixel is, solid near the road and fading out at the corridor edge. */
function corridorMask(
  routes: Route[],
  toPixel: (position: LngLat) => [number, number],
  width: number,
  height: number,
  reach: number,
): Float32Array {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.lineCap = context.lineJoin = 'round'

  const path = new Path2D()
  for (const route of routes) {
    let [lastX, lastY] = [NaN, NaN]
    for (const position of route.road.points) {
      const [x, y] = toPixel(position)
      if (Math.hypot(x - lastX, y - lastY) < 2) continue // closer than anyone can see
      if (Number.isNaN(lastX)) path.moveTo(x, y)
      else path.lineTo(x, y)
      ;[lastX, lastY] = [x, y]
    }
  }

  const STEPS = 10
  const mask = new Float32Array(width * height)
  for (let step = 1; step <= STEPS; step++) {
    context.clearRect(0, 0, width, height)
    context.lineWidth = reach * 2 * (1 - (0.35 * (step - 1)) / STEPS)
    context.stroke(path)
    const { data } = context.getImageData(0, 0, width, height)
    for (let i = 0; i < mask.length; i++) mask[i] += data[i * 4 + 3] / 255 / STEPS
  }
  return mask
}

/** Level colours with soft edges, so the heatmap and the checkpoints always agree. */
const COLORS = (() => {
  const stops = LEVELS.map((level, i) => {
    const hex = parseInt(LEVEL_COLOR[level].slice(1), 16)
    return [hex >> 16, (hex >> 8) & 255, hex & 255, LAYER_ALPHA[i] * 255]
  })
  return Uint32Array.from({ length: 4 * SHADES + 1 }, (_, i) => {
    const level = Math.min(4, Math.floor(i / SHADES))
    const into = (i / SHADES - level) / EDGE
    const t = level === 0 || level === 4 ? 1 : Math.min(1, 0.5 + into / 2)
    const before = stops[Math.max(0, level - 1)]
    const [r, g, b, a] = stops[level].map((c, k) => Math.round(before[k] + (c - before[k]) * t))
    return ((a << 24) | (b << 16) | (g << 8) | r) >>> 0 // little endian RGBA
  })
})()
