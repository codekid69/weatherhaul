import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { type KeyboardEvent, type ReactNode, useEffect, useState } from 'react'

import { searchPlaces } from '../../api/client'
import type { Place } from '../../api/types'

interface Props {
  id: string
  label: string
  icon: ReactNode
  value: Place | null
  error?: string
  onChange: (place: Place | null) => void
}

const fullName = (place: Place) => [place.name, place.detail].filter(Boolean).join(', ')

/** A search box that only accepts places from its list (ARIA combobox pattern). */
export function PlacePicker({ id, label, icon, value, error, onChange }: Props) {
  const [text, setText] = useState(value ? fullName(value) : '')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)

  // Follow changes from outside, such as the swap button.
  const [shown, setShown] = useState(value)
  if (value !== shown) {
    setShown(value)
    if (value) setText(fullName(value))
    else if (shown && text === fullName(shown)) setText('') // cleared by a swap, not by typing
  }

  const query = useDebounced(text.trim(), 200)
  const searching = open && !value && query.length >= 2
  const {
    data: places = [],
    isFetching,
    isError,
    isPlaceholderData,
  } = useQuery({
    queryKey: ['places', query.toLowerCase()],
    queryFn: ({ signal }) => searchPlaces(query, signal),
    enabled: searching,
    staleTime: Infinity,
    placeholderData: keepPreviousData,
  })
  const listId = `${id}-list`

  function choose(place: Place) {
    onChange(place)
    setText(fullName(place))
    setOpen(false)
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') setOpen(false)
    if (!searching || places.length === 0) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      setActive((active + step + places.length) % places.length)
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      if (isPlaceholderData || query !== text.trim()) return // the list is for an earlier word
      choose(places[active] ?? places[0])
    }
  }

  return (
    <div className="field place">
      <label htmlFor={id}>{label}</label>
      <span className="place-icon" aria-hidden="true">
        {icon}
      </span>
      <input
        id={id}
        role="combobox"
        aria-expanded={searching}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={searching && places[active] ? `${listId}-${active}` : undefined}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        autoComplete="off"
        spellCheck={false}
        autoCapitalize="words"
        enterKeyHint="search"
        placeholder="City, address or truck stop"
        value={text}
        onChange={(event) => {
          setText(event.target.value)
          setOpen(true)
          setActive(0)
          if (value) onChange(null)
        }}
        onFocus={(event) => {
          setOpen(true)
          event.target.select()
        }}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
      />
      {searching && (
        <ul id={listId} role="listbox" aria-label={`${label} suggestions`} className="suggestions">
          {places.map((place, i) => (
            <li
              key={fullName(place)}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onPointerEnter={() => setActive(i)}
              // Runs before the input loses focus, so the list is still there to click.
              onPointerDown={(event) => {
                event.preventDefault()
                choose(place)
              }}
            >
              {place.name}
              <small>{place.detail}</small>
            </li>
          ))}
          {places.length === 0 && (
            <li className="suggestions-note">
              {isFetching
                ? 'Searching…'
                : isError
                  ? 'Place search is not responding. Try again.'
                  : 'No match. Check the spelling or try a nearby town.'}
            </li>
          )}
        </ul>
      )}
      {error && (
        <p id={`${id}-error`} className="field-error">
          {error}
        </p>
      )}
    </div>
  )
}

function useDebounced<T>(value: T, delay: number): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return settled
}
