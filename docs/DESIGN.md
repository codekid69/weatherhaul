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
- Rest breaks are an option, off by default, so ETAs start out as plain driving time. With them on, one
  driver stops for 30 minutes after 8 hours of driving and 10 hours after 11 (49 CFR 395.3). Weekly
  limits depend on hours already worked, which the app does not know. Trips over 11 hours suggest it.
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

## Official alerts

Sustained wind alone can miss real danger. While this was being built, I-80 west of Cheyenne had a High
Wind Warning in force, and the brief's table scored it Low. So the app also reads National Weather Service
watches, warnings and advisories:

- One request returns every road-related alert that touches the routes.
- An alert counts only if a checkpoint is inside its area while it is in force, at the truck's ETA.
- Alerts never change a risk level or the ranking, which follow the brief. A warning on the best route does
  turn the sign from green to yellow.
- If alerts cannot be checked, the plan still appears and says so.

## A better departure

If the verdict is not "go", the same routes are scored again for each of the next 24 hours, using forecasts
already downloaded. The first hour with a better verdict is offered on the sign.

## Three routes, every time

Public routing servers return one to three alternatives depending on the trip. Dallas to Houston
returns one. When there are fewer than three:

1. Take points beside the straight line between the two places and snap each to the nearest trunk road
   or motorway, in one request.
2. Skip points close to a road already in use.
3. Route through the rest, two at a time, until there are three distinct routes.

A route is rejected if it is over 1.4 times the fastest, shares over 85% of its road with a better
route, or doubles back on itself. If three sensible routes do not exist, the app shows fewer and says so.

Valhalla's truck profile is used where possible, with the loaded weight and a heavy cost on
border crossings, so Detroit to Buffalo goes through Ohio and not through customs. Its public server refuses
trips whose stops are over 1,500 km apart in a straight line. A detour that passes the limit is asked for
as two halves and joined. Trips that start over it use OSRM, with a notice that truck limits are not
applied. OSRM also takes over if Valhalla is down or finds no road open to trucks. One plan never mixes
engines, so travel times stay comparable. A detour that fails is skipped and the routes already found
are kept.

## Forecast sources and limits

Open-Meteo is the primary source. Its free tier allows 600 calls a minute, 5,000 an hour and 10,000 a
day. In testing, a few long trips in a row hit the limit, so each location appears to count as a call:

- Checkpoints across all routes share forecast cells, starting at 0.05 degrees (about 3.5 miles, close to
  the 3 km model behind US forecasts for the first two days). Cells
  grow when a trip needs more than 180, up to 0.5 degrees coast to coast. The results say how far apart
  the forecast points are.
- Forecasts are cached for 15 minutes in whole days, and plans for 10 minutes at the CDN.
- If Open-Meteo is busy, down or has no data for the trip, the US National Weather Service answers instead. It is coarser: rain
  and snow come as 6 hour totals, about 3 days ahead. The app names the source it used.

## Heatmap

The API sends the corridor (40 miles either side) as a regular grid with all 49 hours in one response.
The browser paints it to a canvas, blending between grid points and between hours.

- Checkpoint forecasts are blended in near the road, where they outweigh the coarser grid. The map and the
  checkpoint table then tell the same story, at no extra requests.
- Position work is done once. A frame is a single pass over the visible pixels, so dragging runs at
  60 frames a second with no network calls.
- Canvas rows follow the Mercator projection, so weather stays on the road it belongs to.
- MapLibre's own `heatmap` layer draws point density, which would show where samples are, not what the
  weather is.
- Wind blends from hour to hour. Rain and snow switch early in each hour, because a checkpoint uses the
  total for the hour being driven.
- The playhead lives outside React state, so moving it redraws the slider, heatmap and truck, not the page.
- Hour 0 is departure, so the slider lines up with the ETAs.

## Driving

- **Position.** GPS fixes are snapped to the route when within 0.1 miles, and eased between fixes. More than
  0.3 miles away counts as off route. More than 25 miles away, following makes no sense, so the app plays a
  preview and says why.
- **Risk at the real pace.** The heatmap already holds 48 hours of forecast for every checkpoint. The browser
  scores the checkpoints ahead again at the truck's average speed over the last two minutes, so a delay
  changes the warning at once, without a request.
- **Rechecks** plan again from the truck's position and heading. The heading matters: without it, a truck on
  I-25 can be placed on the street that crosses above it. If the same roads are still best the drive carries
  on with the newer forecast. Otherwise the better route is offered.
- **Flat or 3D.** Flat is the default because it is easiest to read at a glance. 3D adds buildings and a
  horizon, and is one press away.
- **Which road.** Near a junction the view closes in, the turn is drawn as an arrow on the road, and the app
  says when the route goes over a bridge or through a tunnel. Speed limits, bridges and tunnels come
  from Valhalla, 30 miles at a time. Its grades are left out: they reported 9% on flat city interstates.
- A route with No Travel miles can be previewed but not started.

## Dead zones and weak phones

A service worker (`frontend/sw.template.js`) stores the app on first visit. Map tiles and road data are used
from storage first, since they do not change. Plans, places and alerts try the network first and fall back to
the stored copy, and the app says when there is no connection. Storing the map along a route is a button and
not automatic, because it can be a lot of data.

With little memory, few cores, data saver on or a 3G connection, the map uses fewer pixels, skips 3D
buildings and tilts less. Directions, risk and alerts are the same.

Satellite and terrain start loading when the layer menu opens, and stay on the map once used, so switching is
immediate. They are requested one zoom level lower, which is a quarter of the tiles.

## The map

It covers only where the app works. The camera stops at the lower 48, everything outside is faded, and the
basemap's country, sea and foreign city labels are hidden. Water is blue, parks are green and interstates
stand out, as on the maps people already use. Yellow, orange and red are kept for weather.

## Motion

Motion shows cause and effect, and nothing moves on its own. The playhead and truck travel to a chosen
checkpoint on a critically damped spring that a drag can take over at any moment. Buttons respond on press.
With reduced motion set, changes are immediate.

## Left out on purpose

Live traffic: Esri, TomTom and others need an account, and the free road work feeds differ by state. Faking it
would be worse than leaving it out. Also accounts, saved trips, a database, fuel stops and spoken directions. The brief asks for correctness and clarity over extra
features, so anything added had to change what a driver would decide.
