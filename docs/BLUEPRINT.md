# Weatherhaul: blueprint

A truck driver enters origin, destination, departure and load. The app compares three real
routes against the weather the truck will actually meet, hour by hour, and says which to take.

Priorities come from the brief: 40% route/weather/risk logic, 40% UI/map/heatmap smoothness,
15% code quality, 5% docs. "Prioritize correctness and clarity over extra features."

## Done means

| Brief | Accepted when |
|---|---|
| Origin, destination, departure, load | Place search, date/time in the origin's local zone, load in lb, inline validation |
| 3 routes from a routing API | 3 distinct drivable routes on every test trip. Fewer only if the roads offer fewer, and the UI says so |
| Weather every 10/25/50 mi at ETA | User picks the interval. Each checkpoint uses the forecast for its own arrival hour |
| Risk and load rules | Every threshold and both sides of every boundary are unit tested |
| Recommendation | Severe miles, then High miles, then average risk, then time. The UI shows why it won |
| Map | Routes, checkpoints, risk, ETAs and summaries, all linked on hover and click |
| Heatmap, 0 to 48 h slider | Dragging makes no network calls and holds 60 fps on a laptop |
| Hosted, repo, docs | Opens logged out; README explains every decision |

## Rule decisions (the brief leaves these open)

1. **Boundaries.** Bands are half-open: 25.0 mph is Moderate, 45.0 is Severe, 55.0 is No Travel.
   Rain and snow "No Travel" are written as strictly greater, so 1.00 in/hr rain is Severe.
2. **Load limits are strict.** Exactly 30,000 lb does not trigger the ">30,000 lb" rule.
3. **Checkpoint level** = worst of wind (after load rules), rain, snow.
4. **Wind** = sustained 10 m wind. Gusts are shown, not scored, because the table says "wind".
5. **No Travel** is missing from the preference list. It ranks above Severe: fewest No Travel miles
   first. If even the best route has No Travel miles, the verdict is "Do not depart", not "Recommended".
6. **Miles per level.** A checkpoint owns the road up to halfway to each neighbour.
7. **Average risk** is distance weighted, Low 0 to No Travel 4. Compared at one decimal and miles at
   whole miles, so travel time can break near ties instead of never being reached.
8. **No forecast is never Low.** Checkpoints past the 16 day horizon are "No data" and counted.
9. **Rain/snow are hour-ending sums** in the source, so an arrival at 14:20 uses the 15:00 value.
   Wind is interpolated between hours.
10. **Slider hour 0 is departure**, so it lines up with ETAs.
11. **ETAs are driving time** with no rest breaks. Stated in the UI.

## Architecture

```
React + TypeScript + MapLibre  --GET /api/places, /api/plan-->  Django (stateless, no database)
                                                                  |- routing:  Valhalla truck, OSRM over 930 mi
                                                                  |- weather:  Open-Meteo
                                                                  '- places:   Photon
```

Backend `planner/`
- `domain/` pure functions, no I/O: `risk.py`, `checkpoints.py`, `ranking.py`, `geo.py`
- `providers/` one client per outside API: `routing.py`, `weather.py`, `places.py`
- `service.py` orchestrates; `serializers.py` validates; `views.py` is thin

Frontend `src/`: `api/`, `features/trip-form`, `features/routes`, `features/map`, `features/timeline`, `lib/`

## Three routes, reliably

Tested 16 Dec 2026: Valhalla and OSRM return 1 to 3 alternatives depending on the trip
(Dallas to Houston returns 1). So:
1. Ask for the engine's own alternatives.
2. If fewer than 3 are distinct, offset the midpoint sideways, snap it to a highway
   (`min_road_class: trunk`) and route through it.
3. Reject candidates over 1.4x the fastest time, over 85% overlap with a kept route, or that double back.

One plan never mixes engines, so travel times stay comparable.

## Weather budget

Open-Meteo free tier: 600 locations a minute per IP. Checkpoints across routes share forecast cells;
the cell size grows with the trip to stay under 200 cells, plus at most 150 for the heatmap grid.
Cells are cached in memory and the plan response is cached at the CDN for 10 minutes.

## Heatmap

A regular grid over the corridor (about 35 mi either side), all 49 hours sent in one response. The
browser paints it to a canvas with bilinear blending and time interpolation. MapLibre's built-in
`heatmap` layer is a point density layer and would show data density, not weather, so it is not used.
Layers: risk, wind, rain, snow.

## Interface

Subject: the interstate. Type is Overpass, the open descendant of Highway Gothic.
- Verdict is a road sign: guide green for go, warning yellow for caution, red for do not depart.
- Timeline: one strip per route on a shared hours-from-departure axis, coloured by risk. The heatmap
  slider is the playhead across all three, and a truck marker moves on the map with it.
- Everything else stays quiet. Interstate blue for actions, light map so weather colours carry.

```
+--------------+------------------------------------+
| trip form    |                                    |
| verdict sign |               map                  |
| 3 routes     |                        [layers]    |
| checkpoints  +------------------------------------+
|              | 0h ====|====== 48h  3 strips       |
+--------------+------------------------------------+
```
Phone: map on top, form and results below, timeline pinned under the map.

## Delivery

Plan, deploy skeleton, domain logic with tests, providers, API, UI, e2e on the live URL, review, README.
Out of scope: accounts, saved trips, database, fuel, hours-of-service scheduling.

## Known risks

| Risk | Answer |
|---|---|
| Free demo servers slow or down | Timeouts, one retry, clear message; provider classes are swappable |
| Calm weather makes the app look empty | A clearly labelled simulated storm, same engine, so rules can be seen working |
| Trip too long for truck engine | OSRM with a visible note that truck restrictions are not applied |
