/** A US road marker: the red and blue interstate shield, the US route shield, or a state oval. */
export function RoadShield({ road }: { road: string }) {
  const [system, number] = road.split('-')
  const long = number.length > 2
  return (
    <svg
      className="shield"
      viewBox="0 0 40 40"
      role="img"
      aria-label={system === 'I' ? `Interstate ${number}` : `${system} ${number}`}
    >
      {system === 'I' ? (
        <>
          <path
            d="M20 2c4 2.6 9 3.2 13 1 4 5 5.5 10 4.5 16C36 28 28 34.5 20 38 12 34.5 4 28 2.5 19 1.5 13 3 8 7 3c4 2.2 9 1.6 13-1Z"
            fill="#1b4b91"
            stroke="#fff"
            strokeWidth="1.8"
          />
          <path
            d="M5.6 6C9.5 7.4 15.5 7 20 4.5 24.5 7 30.5 7.4 34.4 6c1.2 1.8 2 3.7 2.5 5.6H3.1c.5-1.9 1.3-3.8 2.5-5.6Z"
            fill="#af1e2d"
          />
        </>
      ) : system === 'US' ? (
        <path
          d="M9 3c3.5 2 7.5 2 11 0 3.5 2 7.5 2 11 0l5 6c-2 4 2 8 1 14-1 7-10 8-17 14C13 31 4 30 3 23 2 17 6 13 4 9l5-6Z"
          fill="#fff"
          stroke="#1c2430"
          strokeWidth="2.2"
        />
      ) : (
        <ellipse cx="20" cy="20" rx="18" ry="14.5" fill="#fff" stroke="#1c2430" strokeWidth="2.2" />
      )}
      <text
        x="20"
        y={system === 'I' ? 27 : 25.5}
        fill={system === 'I' ? '#fff' : '#1c2430'}
        fontSize={long ? 13.5 : 16.5}
        fontWeight="800"
        textAnchor="middle"
      >
        {number}
      </text>
    </svg>
  )
}

export const RoadShields = ({ roads }: { roads: string[] }) => (
  <span className="shields">
    {roads.map((road) => (
      <RoadShield key={road} road={road} />
    ))}
  </span>
)
