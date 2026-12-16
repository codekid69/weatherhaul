import './timeline.css'

import { memo, useEffect, useRef, useState } from 'react'

import type { Plan, Route } from '../../api/types'
import { dayClock } from '../../lib/format'
import { Playhead, usePlayhead } from '../../lib/playhead'

const HOURS_PER_SECOND = 5 // playback speed
const TICKS = [0, 6, 12, 18, 24, 30, 36, 42, 48]

interface Props {
  plan: Plan
  selected: Route
  playhead: Playhead
  onSelect: (id: string) => void
}

/** The 0 to 48 hour slider, over one strip per route showing when each stretch is driven. */
export function Timeline({ plan, selected, playhead, onSelect }: Props) {
  const hour = usePlayhead(playhead)
  const [playing, setPlaying] = usePlayback(playhead)
  const { departure, origin_timezone } = plan.trip
  const routes = [...plan.routes].sort((a, b) => a.id.localeCompare(b.id))

  return (
    <section className="timeline" aria-label="Forecast timeline">
      <div className="timeline-head">
        <button
          className="play"
          aria-label={playing ? 'Pause' : 'Play the forecast'}
          onClick={() => {
            if (!playing && hour >= Playhead.MAX) playhead.set(0)
            setPlaying(!playing)
          }}
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d={playing ? 'M5 4h3.5v12H5zM11.5 4H15v12h-3.5z' : 'M6 3.5 16.5 10 6 16.5z'} />
          </svg>
        </button>
        <p>
          <strong>{dayClock(departure + hour * 3600, origin_timezone)}</strong>
          <span className="muted">{statusAt(selected, departure, hour)}</span>
        </p>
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
              <Lane route={route} departure={departure} />
            </button>
          ))}
        </div>
        <input
          type="range"
          min={0}
          max={Playhead.MAX}
          step={0.05}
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
          {TICKS.map((tick) => (
            <span key={tick} style={{ left: `${(tick / Playhead.MAX) * 100}%` }}>
              {tick === 0 ? 'Depart' : `${tick} h`}
            </span>
          ))}
        </div>
      </div>
    </section>
  )
}

/** Memoised: a long trip has hundreds of stretches, and the playhead moves every frame. */
const Lane = memo(function Lane({ route, departure }: { route: Route; departure: number }) {
  const at = (unix: number) => Math.min(100, ((unix - departure) / 3600 / Playhead.MAX) * 100)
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

function statusAt(route: Route, departure: number, hour: number) {
  if (hour === 0) return 'Departure'
  const hours = `${hour < 10 ? hour.toFixed(1) : Math.round(hour)} h after departure`
  const arrived = departure + hour * 3600 >= departure + route.seconds
  return arrived ? `${hours}, arrived` : hours
}

function usePlayback(playhead: Playhead) {
  const [playing, setPlaying] = useState(false)
  const frame = useRef(0)
  useEffect(() => {
    if (!playing) return
    let last = performance.now()
    const tick = (now: number) => {
      playhead.set(playhead.get() + ((now - last) / 1000) * HOURS_PER_SECOND)
      last = now
      if (playhead.get() >= Playhead.MAX) setPlaying(false)
      else frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame.current)
  }, [playing, playhead])
  return [playing, setPlaying] as const
}
