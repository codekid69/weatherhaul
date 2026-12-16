import { type ReactNode, useCallback, useState } from 'react'
import { createPortal } from 'react-dom'

/** An element MapLibre can own, with React drawing inside it. */
export function usePortal() {
  const [element] = useState(() => document.createElement('div'))
  const render = useCallback((children: ReactNode) => createPortal(children, element), [element])
  return [element, render] as const
}
