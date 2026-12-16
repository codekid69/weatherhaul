import { Check, Download } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import type { Route } from '../../api/types'
import { canSaveOffline, offlineSizeMb, saveOffline } from '../../lib/offline'

type Status = 'idle' | 'done' | 'failed' | number // a number is progress, from 0 to 1

/** For the stretches with no signal. Asked for, not automatic: it can be a lot of data. */
export function SaveOffline({ route }: { route: Route }) {
  const [status, setStatus] = useState<Status>('idle')
  const abort = useRef<AbortController>(null)
  useEffect(() => () => abort.current?.abort(), [])
  if (!canSaveOffline()) return null

  async function save() {
    abort.current = new AbortController()
    const { signal } = abort.current
    setStatus(0)
    try {
      await saveOffline(route, setStatus, signal)
      setStatus('done')
    } catch {
      if (!signal.aborted) setStatus('failed')
    }
  }

  const busy = typeof status === 'number'
  return (
    <button
      className="button-quiet save-offline"
      onClick={() => void save()}
      disabled={busy || status === 'done'}
      style={{ '--done': busy ? status : status === 'done' ? 1 : 0 } as React.CSSProperties}
    >
      {status === 'done' ? <Check aria-hidden="true" /> : <Download aria-hidden="true" />}
      <span aria-live="polite">
        {busy
          ? `Saving ${Math.round(status * 100)}%`
          : status === 'done'
            ? 'Saved. This route works with no signal'
            : status === 'failed'
              ? 'Not all of it arrived. Try again'
              : `Save for no signal (about ${offlineSizeMb(route)} MB)`}
      </span>
    </button>
  )
}
