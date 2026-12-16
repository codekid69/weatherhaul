import { useQuery } from '@tanstack/react-query'

import { fetchExamples } from '../../api/client'
import type { Example } from '../../api/types'

const COUNT = 4

/** Real trips, roughest official weather first, so there is always something worth looking at. */
export function Examples({ onChoose }: { onChoose: (example: Example) => void }) {
  const { data, isError } = useQuery({
    queryKey: ['examples'],
    queryFn: ({ signal }) => fetchExamples(signal),
    staleTime: 5 * 60 * 1000,
  })
  if (isError) return null // the form above works without them
  const hasRoughWeather = data?.some((example) => example.alert)

  return (
    <section className="examples" aria-busy={!data}>
      <h2>{hasRoughWeather ? 'Rough weather right now' : 'Try a live trip'}</h2>
      {data
        ? data.map((example) => (
            <button
              key={example.origin.name + example.destination.name}
              type="button"
              onClick={() => onChoose(example)}
            >
              {example.origin.name} to {example.destination.name}
              <small data-alert={example.alert ? '' : undefined}>
                {example.alert ?? 'No alerts'}
              </small>
            </button>
          ))
        : // Same height as the real rows, so nothing moves under a finger when they arrive.
          Array.from({ length: COUNT }, (_, i) => <div key={i} className="example-loading" />)}
    </section>
  )
}
