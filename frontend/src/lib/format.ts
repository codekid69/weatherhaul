const formatters = new Map<string, Intl.DateTimeFormat>()

function formatter(timeZone: string, options: Intl.DateTimeFormatOptions) {
  const key = timeZone + JSON.stringify(options)
  let found = formatters.get(key)
  if (!found)
    formatters.set(key, (found = new Intl.DateTimeFormat('en-US', { timeZone, ...options })))
  return found
}

/** "2:40 PM" */
export const clock = (unix: number, timeZone: string) =>
  formatter(timeZone, { hour: 'numeric', minute: '2-digit' }).format(unix * 1000)

/** "Thu 2:40 PM CST" */
export const dayClock = (unix: number, timeZone: string) =>
  formatter(timeZone, {
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  })
    .format(unix * 1000)
    .replace(',', '')

/** "Sat 10:51 AM" */
export const weekdayClock = (unix: number, timeZone: string) =>
  formatter(timeZone, { weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(unix * 1000)

/** "CST" */
export function zoneName(timeZone: string, at = new Date()) {
  const parts = formatter(timeZone, { timeZoneName: 'short' }).formatToParts(at)
  return parts.find((part) => part.type === 'timeZoneName')?.value ?? timeZone
}

/** "3 h 48 min" */
export function duration(seconds: number) {
  const minutes = Math.round(Math.abs(seconds) / 60)
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (!hours) return `${rest} min`
  return rest ? `${hours} h ${rest} min` : `${hours} h`
}

export const miles = (value: number) =>
  `${value > 0 && value < 1 ? '<1' : Math.round(value).toLocaleString('en-US')} mi`

export const pounds = (value: number) => `${value.toLocaleString('en-US')} lb`

/** A clock reading in a zone, in the form a datetime-local input uses. */
export function inputTime(date: Date, timeZone: string) {
  const parts = Object.fromEntries(
    formatter(timeZone, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  )
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`
}
