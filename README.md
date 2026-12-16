<p align="center">
  <img src="frontend/public/icon-192.png" width="96" alt="Weatherhaul logo: a road with a lightning bolt for its centre line">
</p>

<h1 align="center">Weatherhaul</h1>

<p align="center">
  Weather-aware truck routing. It compares three real routes against the weather the truck will meet at
  each point on the way, says which to take and why, and then guides the drive.
</p>

<p align="center">
  <a href="https://weatherhaul.vercel.app"><strong>Open the live app</strong></a>
  &nbsp;|&nbsp;
  <a href="docs/DESIGN.md">Design decisions</a>
  &nbsp;|&nbsp;
  <a href="https://github.com/codekid69/weatherhaul/actions/workflows/checks.yml"><img src="https://github.com/codekid69/weatherhaul/actions/workflows/checks.yml/badge.svg" alt="Checks"></a>
</p>

![Three routes from Denver to Amarillo scored against live weather](docs/screenshot.png)

**Try it in one click.** The start screen suggests real trips, with the roughest official weather in the
country first. Nothing to sign up for and no API keys.

## The brief, point by point

| Asked for | What it does |
|---|---|
| Origin, destination, departure, load weight | Search a city, address or truck stop, use your location, or set an exact pin on the map. Time is read on the origin's clock |
| 3 route options from a routing API | Valhalla's truck profile with the loaded weight and a 13 ft 6 in height. Public engines often return only one or two, so the app [finds the rest](docs/DESIGN.md#three-routes-every-time) |
| Weather every 10, 25 or 50 miles at the truck's ETA | Each checkpoint uses the forecast for its own place and arrival hour |
| Risk from the wind, rain, snow and load rules | The tables exactly as given, tested on both sides of every limit |
| Recommend the best route | Fewest Severe miles, fewest High miles, lowest average risk, shortest time. The sign says what decided it |
| Routes, checkpoints, risk, ETAs and summaries on a map | All linked: choose a checkpoint and the map, the truck and the forecast move to that moment |
| Heatmap along the corridor, 0 to 48 hour slider | Painted in the browser at 60 frames a second, with no network calls while dragging |

## Beyond the brief

Each of these changes what a driver would decide.

- **Official alerts.** National Weather Service warnings, matched to where and when the truck passes. They
  sit beside the score and never change it.
- **A better departure.** When the forecast is bad, the first hour in the next day that improves it.
- **Driving mode.** Follows the truck by GPS on a flat or 3D map, with turn-by-turn directions, an arrow on
  the junction, speed limits, and notice of bridges
  and tunnels. Away from the route it plays
  a labelled preview of the same drive.
- **Weather at your speed.** On the road, risk ahead is worked out again from the truck's real pace: "Severe
  wind in 96 mi at 6:42 AM if you keep this speed. Stopping for 2 h would avoid the worst of it."
- **Live rechecks.** Every ten minutes, or on request, it plans again from the truck's position. A better
  route is offered and never taken without asking.
- **Map layers.** Satellite, terrain and live radar, off until wanted.
- **No signal needed.** The app, the planned trip, its directions and forecast open without a connection.
  "Save for no signal" also stores the map along the route, about 10 MB for 550 miles.
- **Light mode.** On a weak phone or a slow connection the map draws less and downloads less, by itself.
- **Rest breaks**, as an option, so long trips show legal arrival times.
- **Open in Google Maps**, holding to the same route.

![Driving mode on a phone: directions, speed limit and the weather ahead](docs/driving.png)

## How it fits together

```mermaid
flowchart LR
  subgraph Browser
    UI["React + TypeScript"] --- Map["MapLibre"]
  end
  UI --> API["Django, stateless"]
  API --> R["Routes and directions<br>Valhalla, then OSRM"]
  API --> W["Forecasts<br>Open-Meteo, then NWS"]
  API --> A["Alerts<br>National Weather Service"]
  API --> P["Places<br>Photon"]
  Map --> T["Tiles: OpenFreeMap,<br>USGS imagery, NWS radar"]
```

| Endpoint | Returns |
|---|---|
| `GET /api/plan` | Routes, checkpoints, risk, recommendation, alerts and the heatmap grid |
| `GET /api/places` | Place suggestions with their time zones |
| `GET /api/spot` | The address at a dropped pin or GPS position |
| `GET /api/examples` | Sample trips, roughest current weather first |
| `GET /api/road-ahead` | Speed limits, bridges and tunnels along a stretch of road |

```
backend/planner/
  domain/        rules and geometry as pure functions, no I/O
  providers/     one module per outside service
  service.py     one trip, start to finish: read this first
  forms.py       input validation
  presenters.py  JSON output
frontend/src/
  features/      trip-form, results, map, timeline, drive
  lib/           heatmap painter, risk scale, road geometry, pace, wording
api/index.py     Vercel entry point for Django
```

There is no database. Every answer is computed from live routes and forecasts, so there is nothing to
store, migrate or keep in sync.

## Run it

You need [uv](https://docs.astral.sh/uv/) and Node 22 or newer. There are no keys or environment variables.

```sh
uv sync
uv run python backend/manage.py runserver     # API on :8000

cd frontend
npm install
npm run dev                                   # app on :5173
```

## Test it

```sh
uv run pytest && uv run ruff check .          # rules, ETAs, ranking, rest, alerts, providers, API

cd frontend
npm test                                      # risk scale, road geometry, pace, wording
npm run e2e                                   # a real browser, desktop and phone
BASE_URL=https://weatherhaul.vercel.app npm run e2e
```

Backend tests replace the network, so they are fast and do not depend on today's weather. Browser tests run
against live services.

For checking the rules on a calm day, "Simulate a storm" under "More options" swaps the forecast for a
made-up one. It is off by default and labelled wherever it shows. Routing, ETAs, risk and ranking stay real.

## Decisions worth knowing

The brief leaves some choices open. [docs/DESIGN.md](docs/DESIGN.md) covers them all. The main ones:

- **No Travel ranks above Severe.** The preference list does not mention it. If even the best route has
  some, the app says "Do not depart".
- **Near ties go to the faster route.** Average risks within 0.1, on a 0 to 4 scale, count as equal. The
  app says when a slightly calmer route was passed over.
- **Missing weather is never Low.** It shows as "No data" and counts against a route.
- **Gusts are shown, not scored.** The table says "wind", so sustained wind decides.

## Limits

- It covers the lower 48 states.
- **No live traffic.** There is no free nationwide feed without an account. While driving, the app notices
  when the truck is well below the planned speed. Google Maps, one tap away, shows traffic.
- Routing and weather come from free public services with fair-use limits. If one is busy, another takes
  over, and the app names the source it used. For production, host Valhalla and use a paid weather plan.
- Trips over 930 miles end to end use general road routing, with a notice to check truck restrictions.
- Bridge clearances are only as good as OpenStreetMap. This is a planning aid: follow posted signs,
  closures and your carrier's rules.

## Credits

Routes by [Valhalla](https://valhalla.github.io/valhalla/) and [OSRM](https://project-osrm.org/), run by
FOSSGIS. Weather by [Open-Meteo](https://open-meteo.com/) (CC BY 4.0) and the
[US National Weather Service](https://www.weather.gov/). Radar from the NWS through
[Iowa State University](https://mesonet.agron.iastate.edu/). Places by
[Photon](https://photon.komoot.io/). Map by [OpenFreeMap](https://openfreemap.org/), data ©
[OpenStreetMap](https://www.openstreetmap.org/copyright) contributors. Imagery by the
[US Geological Survey](https://www.usgs.gov/). State borders from the US Census Bureau through
[us-atlas](https://github.com/topojson/us-atlas). Icons by [Lucide](https://lucide.dev/).
