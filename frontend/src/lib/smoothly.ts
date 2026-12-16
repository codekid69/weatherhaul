import { flushSync } from 'react-dom'

/**
 * Cross-fade between two screens with the browser's own view transitions. Where they are missing,
 * or motion is turned down, the change is simply immediate.
 */
export function smoothly(update: () => void) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!document.startViewTransition || calm) return update()
  const transition = document.startViewTransition(() => flushSync(update))
  // Skipped when the window is resized or another one starts. The update itself still happens.
  transition.ready.catch(() => {})
  transition.finished.catch(() => {})
}
