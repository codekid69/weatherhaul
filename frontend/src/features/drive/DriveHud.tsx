import './drive.css'

import {
  ArrowUp,
  ArrowUpLeft,
  ArrowUpRight,
  CircleCheck,
  CloudRain,
  CornerUpLeft,
  CornerUpRight,
  FastForward,
  Flag,
  LocateFixed,
  type LucideIcon,
  Merge,
  Navigation,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Snowflake,
  Undo2,
  Waypoints,
  Wind,
  X,
} from 'lucide-react'
import { useEffect, useState, useSyncExternalStore } from 'react'

import type { Cause, Plan, Route, Turn } from '../../api/types'
import { useOnline } from '../../lib/device'
import type { Drive } from '../../lib/drive'
import { routeName } from '../../lib/explain'
import { ahead, clock, duration } from '../../lib/format'
import { type Hazard, hazardAhead, plannedPace, plannedTimeAt } from '../../lib/pace'
import { LEVEL_LABEL, LEVELS } from '../../lib/risk'
import { type Upcoming, useRoadAhead } from './useRoadAhead'

const TURN_ICON: Record<Turn, LucideIcon> = {
  depart: Navigation,
  straight: ArrowUp,
  left: CornerUpLeft,
  right: CornerUpRight,
  'slight-left': ArrowUpLeft,
  'slight-right': ArrowUpRight,
  'u-turn': Undo2,
  merge: Merge,
  roundabout: RotateCw,
  arrive: Flag,
}

const CAUSE_ICON: Record<Cause, LucideIcon> = { wind: Wind, rain: CloudRain, snow: Snowflake }

const OFF_ROUTE_MILES = 0.3
const SLOW_SHARE = 0.6 // of the planned speed, averaged over a couple of minutes

interface Props {
  drive: Drive
  plan: Plan
  /** Why this is a preview, when the driver asked for the real thing. */
  reason: string | null
  following: boolean
  /** A better route found since the truck left, and why it is better. */
  offer: { route: Route; why: string } | null
  recheck: { busy: boolean; at: number | null }
  tilted: boolean
  onTilt: (tilted: boolean) => void
  onRecenter: () => void
  onRecheck: () => void
  onSwitch: () => void
  onEnd: () => void
}

export function DriveHud(props: Props) {
  const { drive, plan, reason, following, offer, recheck } = props
  const { tilted, onTilt, onRecenter, onRecheck, onSwitch, onEnd } = props
  const { mile, offMiles, speed, pace } = useDriveState(drive)
  const { route, source } = drive
  const isPreview = source === 'preview'
  const isOnline = useOnline()
  useWakeLock()

  const nextIndex = route.directions.findIndex((direction) => direction.mile > mile + 0.01)
  const next = route.directions[nextIndex] ?? route.directions[route.directions.length - 1]
  const after = nextIndex >= 0 ? route.directions[nextIndex + 1] : undefined
  const arrived = mile >= route.miles - 0.05
  const isOff = offMiles > OFF_ROUTE_MILES
  const upcoming = useRoadAhead(route, mile, next.mile)

  const clockNow = useNow()
  const planned = plannedTimeAt(route, mile)
  const now = isPreview ? planned : clockNow
  const end = route.checkpoints[route.checkpoints.length - 1]
  const left = end.eta - planned
  const isSlow = !isPreview && mile > 0.5 && pace < plannedPace(route, mile) * SLOW_SHARE
  const isSpeeding =
    !isPreview && speed !== null && upcoming.speedLimit !== null && speed > upcoming.speedLimit + 5
  const hazard = hazardAhead(plan, route, mile, now, Math.max(pace, 1))
  const TurnIcon = isOff ? RotateCcw : TURN_ICON[next.turn]

  return (
    <div className="drive">
      <div className="drive-top">
        <div className="drive-sign" aria-live="polite">
          <TurnIcon aria-hidden="true" strokeWidth={2.6} />
          <div>
            {arrived ? (
              <strong>You have arrived</strong>
            ) : isOff ? (
              <>
                <strong>{ahead(offMiles)} off route</strong>
                <p>Return to the route, or get a new one from here</p>
              </>
            ) : (
              <>
                <strong>{ahead(next.mile - mile)}</strong>
                <p>{trimStop(next.text)}</p>
                {after && after.mile - next.mile < 0.5 && (
                  <p className="drive-then">Then {lowerFirst(trimStop(after.text))}</p>
                )}
              </>
            )}
          </div>
        </div>
        {!isOff && !arrived && <RoadNotice upcoming={upcoming} />}
        {!isOnline && (
          <p className="drive-banner">
            <strong>No connection.</strong> Directions and the forecast are saved and still guide
            you.
          </p>
        )}
        {offer && (
          <div className="drive-banner" role="alert">
            <p>
              <strong>Better route: {routeName(offer.route)}.</strong> {offer.why}
            </p>
            <button onClick={onSwitch}>
              <Waypoints aria-hidden="true" /> Switch to it
            </button>
          </div>
        )}
        {isSlow && !offer && (
          <p className="drive-banner">
            <strong>Slow road.</strong> You average {Math.round(pace)} mph where{' '}
            {Math.round(plannedPace(route, mile))} was planned.
          </p>
        )}
        {isPreview && <PreviewNote reason={reason} />}
      </div>

      <button
        className="drive-tilt"
        aria-label={tilted ? 'Switch to the flat map' : 'Switch to the 3D map'}
        onClick={() => onTilt(!tilted)}
      >
        {tilted ? '2D' : '3D'}
      </button>

      <div className="drive-side">
        {!following && (
          <button className="drive-recenter" onClick={onRecenter}>
            <LocateFixed aria-hidden="true" /> Recenter
          </button>
        )}
        <div className="drive-speeds">
          {upcoming.speedLimit !== null && (
            <div
              className="speed-limit"
              role="img"
              aria-label={`Speed limit ${upcoming.speedLimit}`}
            >
              <small>Speed limit</small>
              {upcoming.speedLimit}
            </div>
          )}
          {speed !== null && (
            <div className="speed-now" data-over={isSpeeding || undefined}>
              {Math.round(speed)}
              <small>{isSpeeding ? 'slow down' : isPreview ? 'planned mph' : 'mph'}</small>
            </div>
          )}
        </div>
      </div>

      <div className="drive-bottom">
        <WeatherAhead hazard={hazard} isPreview={isPreview} />
        <div className="drive-facts">
          <dl>
            <div>
              <dt>Arrive</dt>
              <dd>{clock(now + left, plan.trip.destination_timezone)}</dd>
            </div>
            <div>
              <dt>Time left</dt>
              <dd>{duration(left)}</dd>
            </div>
            <div>
              <dt>Distance</dt>
              <dd>{ahead(Math.max(0, route.miles - mile))}</dd>
            </div>
          </dl>
        </div>
        <div className="drive-buttons">
          {isPreview ? (
            <SpeedButton drive={drive} />
          ) : (
            <button onClick={onRecheck} disabled={recheck.busy}>
              <RefreshCw aria-hidden="true" data-busy={recheck.busy || undefined} />
              {recheck.busy
                ? 'Checking…'
                : isOff
                  ? 'New route from here'
                  : recheck.at
                    ? `Checked ${clock(recheck.at, localZone)}`
                    : 'Recheck weather'}
            </button>
          )}
          <button className="drive-end" onClick={onEnd}>
            <X aria-hidden="true" /> End
          </button>
        </div>
      </div>
    </div>
  )
}

const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone

/** Says it in full once, then steps back to a tag. The road deserves the attention. */
function PreviewNote({ reason }: { reason: string | null }) {
  const [short, setShort] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setShort(true), 7000)
    return () => clearTimeout(timer)
  }, [])
  if (short) return <p className="drive-tag">Preview</p>
  return (
    <p className="drive-banner">
      <strong>Preview.</strong> {reason ?? 'Real route and forecast, position not live.'}
    </p>
  )
}

function RoadNotice({ upcoming: { notice } }: { upcoming: Upcoming }) {
  if (!notice) return null
  const distance = notice.inMiles < 0.03 ? 'now' : `in ${ahead(notice.inMiles)}`
  const text = {
    bridge: `Your road goes over a bridge ${distance}`,
    tunnel: `Your road goes through a tunnel ${distance}`,
  }[notice.kind]
  return <p className="drive-notice">{text}</p>
}

function WeatherAhead({ hazard, isPreview }: { hazard: Hazard | null; isPreview: boolean }) {
  if (!hazard)
    return (
      <p className="drive-weather">
        <CircleCheck aria-hidden="true" style={{ color: 'var(--risk-low)' }} />
        Low weather risk at this speed, the rest of the way
      </p>
    )
  const { level, cause, inMiles, eta, wait, checkpoint } = hazard
  const CauseIcon = CAUSE_ICON[cause]
  const isBad = LEVELS.indexOf(level) >= 2
  return (
    <p className="drive-weather">
      <CauseIcon aria-hidden="true" style={{ color: `var(--risk-${level})` }} />
      <span>
        <strong>
          {LEVEL_LABEL[level]} {cause} in {ahead(inMiles)}
        </strong>{' '}
        at {clock(eta, checkpoint.timezone)}
        {!isPreview && ' if you keep this speed'}.
        {isBad &&
          (wait
            ? ` Stopping for ${wait} h would avoid the worst of it.`
            : ' It does not ease within 12 hours.')}
      </span>
    </p>
  )
}

const SPEEDS = [1, 4, 12]

function SpeedButton({ drive }: { drive: Drive }) {
  const [speed, setSpeed] = useState(drive.getSpeed)
  const faster = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]
  return (
    <button
      className="drive-speed"
      aria-label={`Preview speed ${speed} times, change to ${faster}`}
      onClick={() => {
        drive.setSpeed(faster)
        setSpeed(faster)
      }}
    >
      <FastForward aria-hidden="true" /> {speed}x
    </button>
  )
}

/** Signs have no full stops. */
const trimStop = (text: string) => text.replace(/\.$/, '')
const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1)

/** The drive moves every frame, but words only need to change a few times a second. */
function useDriveState(drive: Drive) {
  const [subscribe] = useState(() => (listener: () => void) => {
    let last = 0
    return drive.subscribe(() => {
      const now = performance.now()
      if (now - last < 200) return
      last = now
      listener()
    })
  })
  return useSyncExternalStore(subscribe, useSnapshot(drive))
}

/** useSyncExternalStore needs a value that is stable between notifications. */
function useSnapshot(drive: Drive) {
  const [snapshot] = useState(() => {
    let value = drive.get()
    let read = 0
    return () => {
      const now = performance.now()
      if (now - read >= 200) [value, read] = [drive.get(), now]
      return value
    }
  })
  return snapshot
}

function useNow() {
  const [now, setNow] = useState(() => Date.now() / 1000)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now() / 1000), 15_000)
    return () => clearInterval(timer)
  }, [])
  return now
}

/** Keep the screen on while driving, where the browser allows it. */
function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined
    let done = false
    const request = () =>
      navigator.wakeLock?.request('screen').then(
        (held) => (done ? void held.release() : (lock = held)),
        () => {}, // low battery, or the tab is hidden
      )
    const returned = () => document.visibilityState === 'visible' && request()
    void request()
    document.addEventListener('visibilitychange', returned)
    return () => {
      done = true
      document.removeEventListener('visibilitychange', returned)
      void lock?.release()
    }
  }, [])
}
