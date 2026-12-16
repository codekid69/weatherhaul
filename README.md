# Weatherhaul

Weather-aware truck routing. Enter a trip and a load, and it compares three real routes against the
weather the truck will meet at each point on the way, then says which to take and why.

**Live app: https://weatherhaul.vercel.app**

No account or API key needed. On a calm day, try "Dallas to Houston" on the start screen. It runs a
simulated storm, clearly labelled, through the same routing, risk and ranking code.

![Weatherhaul routing a truck around a storm](docs/screenshot.png)

## How it works

1. **Routes.** Three distinct routes from Valhalla's truck profile, or OSRM when the two ends are
   over 930 miles apart.
2. **Checkpoints.** One every 10, 25 or 50 miles, each with its own arrival time.
3. **Weather.** The forecast for that place at that hour, from Open-Meteo with the US National Weather
   Service as backup.
4. **Risk.** The wind, rain, snow and load rules from the brief. The worst condition decides.
5. **Recommendation.** Fewest Severe miles, then fewest High miles, then lowest average risk, then
   shortest time. Average risks within 0.1 (on a 0 to 4 scale) count as equal, so a faster route can
   win over a marginally calmer one. The app says when it does that.

The map shows every route with its risk, ETAs and checkpoints over a heatmap of the corridor. The
slider moves that forecast and the truck from 0 to 48 hours.

[docs/DESIGN.md](docs/DESIGN.md) explains each decision the brief left open, such as band edges and
where No Travel ranks.

## Run it

Needs [uv](https://docs.astral.sh/uv/) and Node 22 or newer. There are no keys or environment variables
to set.

```sh
uv sync
uv run python backend/manage.py runserver      # API on :8000

cd frontend
npm install
npm run dev                                    # app on :5173
```

## Test it

```sh
uv run pytest                                  # rules, ETAs, ranking, providers, API
uv run ruff check .

cd frontend
npm test                                       # risk scale, truck position, wording
npm run e2e                                    # real browser, desktop and phone
BASE_URL=https://weatherhaul.vercel.app npm run e2e
```

## Where things are

```
backend/planner/
  domain/       pure rules and geometry, no I/O: risk, checkpoints, ranking, route, corridor
  providers/    one module per outside service: routing, weather, places
  service.py    the steps above, in order
  forms.py      input validation
  presenters.py JSON output
frontend/src/
  features/     trip-form, results, map, timeline
  lib/          heatmap painter, risk scale, playhead, formatting
api/index.py    Vercel entry point for Django
```

Django is stateless, with no database: every answer is computed from live routes and forecasts.

## Limits

- Routing and weather use free public services with fair-use limits. For production, host Valhalla and
  use a paid weather plan. Each is behind one provider class.
- ETAs are driving time without rest breaks.
- This is a planning aid. Follow road closures, posted limits and your carrier's rules.

## Credits

Routes by [Valhalla](https://valhalla.github.io/valhalla/) and [OSRM](https://project-osrm.org/), run by
FOSSGIS. Weather by [Open-Meteo](https://open-meteo.com/) (CC BY 4.0) and the
[US National Weather Service](https://www.weather.gov/). Places by [Photon](https://photon.komoot.io/).
Map by [OpenFreeMap](https://openfreemap.org/), data © [OpenStreetMap](https://www.openstreetmap.org/copyright)
contributors.
