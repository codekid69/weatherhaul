# Design decisions

Where the brief left a choice open, this is what was chosen and why.

## Risk

1. **Bands include their lower edge.** 25.0 mph is Moderate, 45.0 is Severe, 55.0 is No Travel. Rain
   and snow write No Travel as ">", so exactly 1.00 in/hr of rain is still Severe.
2. **Load limits are strict.** Exactly 30,000 lb does not trigger the ">30,000 lb" rule.
3. **The worst condition decides.** A checkpoint's level is the worst of wind (after load rules),
   rain and snow.
4. **Wind means sustained wind.** Gusts are shown but not scored, because the table says "wind".
5. **Scores use the numbers on screen.** Wind is rounded to 0.1 mph and rain and snow to 0.01 in/hr
   before scoring, so 24.96 mph is never shown as "25.0, Low".
6. **No forecast is never Low.** Checkpoints past the forecast are "No data", counted separately, and
   they hold a route back when routes are compared.

## Arrival times and weather

- ETAs come from each road segment's own travel time, not a trip average. A slow first hour moves
  every later checkpoint, and with it the forecast hour used.
- Rain and snow forecasts are totals for the hour that ends at each timestamp, so arriving at 14:20
  uses the 15:00 value. Wind is interpolated between hours.
- The departure field is a clock reading at the origin, whatever zone the browser is in. Arrival times
  are shown in each checkpoint's own zone.
- ETAs are driving time. Hours-of-service breaks are not modelled, and the app says so.
- Each checkpoint speaks for the road up to halfway to its neighbours. That is how miles per risk
  level are counted.

## Recommendation

Criteria in order, each one only separating routes the previous ones left equal:

| | Criterion | Counts as equal within |
|---|---|---|
| 1 | Fewest No Travel miles | 1 mile |
| 2 | Fewest Severe miles | 1 mile |
| 3 | Fewest miles without a forecast | 1 mile |
| 4 | Fewest High miles | 1 mile |
| 5 | Lowest average risk, weighted by distance (Low 0 to No Travel 4) | 0.1 |
| 6 | Shortest travel time | |

2, 4, 5 and 6 are the brief's list. No Travel goes first because driving it can never be better than
Severe. Unknown weather goes before High because it could turn out to be worse. The tolerances exist because the brief also asks to balance risk against time: on a live
Cheyenne to Salt Lake City run, strict ordering chose a route 2 hours longer to save an average risk of
0.06. When a slightly calmer route is passed over, the sign names it and the time it would cost. Setting
`tolerance=0` on `average_risk` in `domain/ranking.py` restores strict order.

If even the best route has No Travel miles, the app says "Do not depart".

## Three routes, every time

Public routing servers return one to three alternatives depending on the trip. Dallas to Houston
returns one. When there are fewer than three:

1. Take points beside the straight line between the two places and snap each to the nearest trunk road
   or motorway, in one request.
2. Skip points close to a road already in use.
3. Route through the rest, two at a time, until there are three distinct routes.

A route is rejected if it is over 1.4 times the fastest, shares over 85% of its road with a better
route, or doubles back on itself. If three sensible routes do not exist, the app shows fewer and says so.

Valhalla's truck profile is used where possible, with the loaded weight. Its public server refuses
trips whose stops are over 1,500 km apart in a straight line. A detour that passes the limit is asked for
as two halves and joined. Trips that start over it use OSRM, with a notice that truck limits are not
applied. OSRM also takes over if Valhalla is down or finds no road open to trucks. One plan never mixes
engines, so travel times stay comparable. A detour that fails is skipped and the routes already found
are kept.

## Forecast sources and limits

Open-Meteo is the primary source. Its free tier allows 600 calls a minute, 5,000 an hour and 10,000 a
day. In testing, a few long trips in a row hit the limit, so each location appears to count as a call:

- Checkpoints across all routes share forecast cells, starting at 0.1 degrees (about 7 miles). Cells
  grow when a trip needs more than 180, up to 0.5 degrees coast to coast. The results say how far apart
  the forecast points are.
- Forecasts are cached for 15 minutes in whole days, and plans for 10 minutes at the CDN.
- If Open-Meteo is busy, down or has no data for the trip, the US National Weather Service answers instead. It is coarser: rain
  and snow come as 6 hour totals, about 3 days ahead. The app names the source it used.

## Heatmap

The API sends the corridor (40 miles either side) as a regular grid with all 49 hours in one response.
The browser paints it to a canvas, blending between grid points and between hours.

- Position work is done once. A frame is a single pass over the visible pixels, so dragging runs at
  60 frames a second with no network calls.
- Canvas rows follow the Mercator projection, so weather stays on the road it belongs to.
- MapLibre's own `heatmap` layer draws point density, which would show where samples are, not what the
  weather is.
- Wind blends from hour to hour. Rain and snow switch early in each hour, because a checkpoint uses the
  total for the hour being driven.
- The playhead lives outside React state, so moving it redraws the slider, heatmap and truck, not the page.
- Hour 0 is departure, so the slider lines up with the ETAs.

## Left out on purpose

Accounts, saved trips, a database, fuel and hours-of-service scheduling. The brief asks for
correctness and clarity over extra features.
