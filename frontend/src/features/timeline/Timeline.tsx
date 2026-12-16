import { Pause, Play } from 'lucide-react'
import './timeline.css'

import { memo, useEffect, useRef, useState } from 'react'

import type { Plan, Route } from '../../api/types'
import { dayClock } from '../../lib/format'
import { Playhead, usePlayhead } from '../../lib/playhead'

const PLAYBACK_SECONDS = 10 // from one end to the other

interface Props {
  plan: Plan
  selected: Route
  playhead: Playhead
  onSelect: (id: string) => void
}

/** The 0 to 48 hour slider, over one strip per route showing when each stretch is driven. */
export function Timeline({ plan, selected, playhead, onSelect }: Props) {
  const hour = usePlayhead(playhead)
  const [zoomed, setZoomed] = useState(false)
  const tripHours = Math.ceil(Math.max(...plan.routes.map((route) => route.seconds)) / 3600)
  const canZoom = tripHours <= Playhead.MAX / 2 // a longer trip already fills the slider
  const span = zoomed && canZoom ? tripHours : Playhead.MAX
  const [playing, setPlaying] = usePlayback(playhead, span)
  const { departure, origin_timezone } = plan.trip
  const routes = [...plan.routes].sort((a, b) => a.id.localeCompare(b.id))

  return (
    <section className="timeline" aria-label="Forecast timeline">
      <div className="timeline-head">
        <button
          className="play"
          aria-label={playing ? 'Pause' : 'Play the forecast'}
          onClick={() => {
            if (!playing && hour >= span) playhead.set(0)
            setPlaying(!playing)
          }}
        >
          {playing ? (
            <Pause aria-hidden="true" fill="currentColor" />
          ) : (
            <Play aria-hidden="true" fill="currentColor" />
          )}
        </button>
        <p>
          <strong>{dayClock(departure + hour * 3600, origin_timezone)}</strong>
          <span className="muted">{statusAt(selected, departure, hour)}</span>
        </p>
        {canZoom && (
          <button
            className="button-quiet zoom"
            aria-pressed={zoomed}
            onClick={() => {
              if (!zoomed && hour > tripHours) playhead.glideTo(tripHours)
              setZoomed(!zoomed)
            }}
          >
            {zoomed ? 'Show 48 h' : 'Zoom to trip'}
          </button>
        )}
      </div>

      <div className="scrubber">
        <div className="lanes">
          {routes.map((route) => (
            <button
              key={route.id}
              tabIndex={-1}
              aria-hidden="true"
              className="lane"
              data-selected={route.id === selected.id || undefined}
              onClick={() => onSelect(route.id)}
            >
              <Lane route={route} departure={departure} span={span} />
            </button>
          ))}
        </div>
        <input
          type="range"
          min={0}
          max={span}
          step={span / 960}
          value={hour}
          aria-label="Hours after departure"
          aria-valuetext={`${Math.round(hour)} hours after departure, ${dayClock(departure + hour * 3600, origin_timezone)}`}
          onKeyDown={(event) => {
            const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key]
            if (!step) return
            event.preventDefault()
            setPlaying(false)
            playhead.set(Math.round(hour) + step)
          }}
          onChange={(event) => {
            setPlaying(false)
            playhead.set(Number(event.target.value))
          }}
        />
        <div className="ticks" aria-hidden="true">
          {ticksFor(span).map((tick) => (
            <span key={tick} style={{ left: `${(tick / span) * 100}%` }}>
              {tick === 0 ? 'Depart' : `${tick} h`}
            </span>
          ))}
        </div>
      </div>
    </section>
  )
}

interface LaneProps {
  route: Route
  departure: number
  span: number
}

/** Memoised: a long trip has hundreds of stretches, and the playhead moves every frame. */
const Lane = memo(function Lane({ route, departure, span }: LaneProps) {
  const at = (unix: number) => Math.min(100, ((unix - departure) / 3600 / span) * 100)
  return route.checkpoints.map((checkpoint, i) => {
    const before = route.checkpoints[i - 1]?.eta ?? checkpoint.eta
    const after = route.checkpoints[i + 1]?.eta ?? checkpoint.eta
    const left = at((before + checkpoint.eta) / 2)
    const right = at((checkpoint.eta + after) / 2)
    return (
      <span
        key={checkpoint.mile}
        style={{
          left: `${left}%`,
          width: `calc(${right - left}% + 0.5px)`,
          background: `var(--risk-${checkpoint.level})`,
        }}
      />
    )
  })
})

/** Round hours, close enough to read and far enough apart to fit. */
function ticksFor(span: number) {
  const step = [1, 2, 3, 6].find((hours) => span / hours <= 8) ?? 6
  return Array.from({ length: Math.floor(span / step) + 1 }, (_, i) => i * step)
}

function statusAt(route: Route, departure: number, hour: number) {
  if (hour === 0) return 'Departure'
  const hours = `${hour < 10 ? hour.toFixed(1) : Math.round(hour)} h after departure`
  const arrived = departure + hour * 3600 >= departure + route.seconds
  return arrived ? `${hours}, arrived` : hours
}

function usePlayback(playhead: Playhead, span: number) {
  const [playing, setPlaying] = useState(false)
  const frame = useRef(0)
  useEffect(() => {
    if (!playing) return
    let last = performance.now()
    const tick = (now: number) => {
      playhead.set(playhead.get() + ((now - last) / 1000) * (span / PLAYBACK_SECONDS))
      last = now
      if (playhead.get() >= span) setPlaying(false)
      else frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame.current)
  }, [playing, playhead, span])
  return [playing, setPlaying] as const
}
