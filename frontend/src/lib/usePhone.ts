import { useSyncExternalStore } from 'react'

// Same breakpoint as the stylesheets.
const query = matchMedia('(max-width: 860px)')

const subscribe = (listener: () => void) => {
  query.addEventListener('change', listener)
  return () => query.removeEventListener('change', listener)
}

export const usePhone = () => useSyncExternalStore(subscribe, () => query.matches)
