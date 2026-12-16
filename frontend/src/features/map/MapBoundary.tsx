import { Component, type ReactNode } from 'react'

/**
 * The map is a separate download. If it fails, on a weak signal or just after a new release, the
 * trip form and the results must carry on without it.
 */
export class MapBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="map-failed">
        <p>The map did not load. Your routes and results still work.</p>
        <button className="button-quiet" onClick={() => location.reload()}>
          Reload
        </button>
      </div>
    )
  }
}
