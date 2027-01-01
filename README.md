# Thai Airspace Sim

A single-page web app that teaches Thai airspace around Bangkok by letting you fly a virtual aircraft through 3D airspace volumes. Pick **Easy Mode** to float anywhere like a hovercraft, or **Realistic Mode** for a second-order Mavic 3 quadrotor / fixed-wing flight model with battery, return-to-home, signal loss, AGL terrain, per-aircraft altitude warnings, and tiered CAAT geofence — advisory by default, with opt-in **Strict CAAT** enforcement. No build step — serve `index.html` over HTTP and go.

> **Educational visualization only. Not for flight planning. Data may be approximate or out of date. Consult CAAT and current AIP Thailand.**

## Run

Because the app loads `./data/airspaces.json` and ES module files via `import`, you need to serve it over HTTP rather than open the file directly (browsers block `fetch` from `file://` for security).

Pick one:

```sh
# Option A — Python 3
cd kuson_thailandairspace_sim
python3 -m http.server 8000
# open http://localhost:8000

# Option B — Node (with `serve`)
npx serve .

# Option C — VS Code: install "Live Server" extension, right-click index.html → "Open with Live Server"
```

That's it. No npm, no bundler, no Three.js install: `three@0.186.0` is vendored in `vendor/three/` (MIT, see its `LICENSE`), and the app loads nothing from other hosts unless you add a map or traffic service.

**Offline:** after one visit over `localhost` or https the browser keeps a copy of the app (`sw.js`), so it opens with no network. The copy is only used when the network fails. To remove it, use DevTools → Application → Storage → Clear site data.

## The common 3D map

The ground can be the common 3D map of Thailand ("Kuson Travel Thailand 3D", repo `kuson_bangkok`, folder `web/`): the whole country with its land, heights, water and roads, and detailed cities with their streets and buildings. It is not copied into this repo; the simulator reads it where it lies.

- **On your computer:** put `kuson_bangkok` beside this repo and run `python3 scripts/devserver.py`. It serves the map at `/common-map/`. `COMMON_MAP=/path/to/web` names another place.
- **On a web server:** publish `web/` next to the simulator and write its address in `common-map.json`, for example `{ "base": "./common-map/" }`. If the map is on another address, that server must allow it (CORS).
- **At will:** Menu → Advanced → World → **3D map of Thailand** switches the map, the detailed cities and the roads on and off. `?map=off` starts without it, `?map=PATH` uses another one. The **3D cities** button flies you to a city; a city added to the map appears there by itself.

Without a map the simulator draws its own ground, as before. The map is not in the offline copy. What is real: land and water, heights, roads, and the outlines of buildings, from the map's data. What is invented: field patterns, trees and waves close to the ground, facades, and city ground is level.

## Aircraft

Six models are built in code (`src/aircraft/`), at real size: Mavic 3, Cessna 172S, Learjet 35A, Boeing 777-300ER, an A320-class airliner (traffic only) and the Lotus saucer. The liveries are invented; no airline is shown. Propellers, control surfaces, flaps, gear and lamps move with the flight. `tools/look/` draws them for review; the reviews are in `docs/80-evidence/aircraft/`.

## Testing

Plain `node --test` (Node ≥ 22), no test framework installed into the repo:

```sh
node --test test/pathHeatmap/*.test.js   # Traffic-heat unit tests (grid math, store, bake, import)
node --test test/aircraft/*.test.js test/profile/*.test.js   # models (real sizes, no broken faces) and the side view
node --test test/data/*.test.js          # data/airspaces.json vs data/airspaces.schema.json
node --test test/e2e/*.test.mjs          # headless-browser smoke — boots the real app in Chromium
```

The e2e specs drive the actual app in headless Chromium (SwiftShader WebGL) via the Playwright **library** — if `playwright` isn't on your module path, point `PLAYWRIGHT_LIB` at its `index.mjs`. They need **no network**: every page request is served from the repository or aborted. Details in `test/e2e/README.md`.

## Flight modes

Press **`K`** to toggle between the two control philosophies. The HUD mode chip shows which is active.

| Mode | Feel | Applies to |
|---|---|---|
| **Easy Mode** (Hovercraft) | Free 6-DoF — fly in any direction, stop and hover anywhere, no stall, no inertia to fight. The default; best for exploring the volumes. | All presets |
| **Realistic Mode** | Second-order physics. **Drone** (Mavic 3) = tilt-to-translate quadrotor with actuator lag, inertia, and a full systems stack (battery, RTH, signal loss, geofence). **Airplane** (Cessna / Learjet / 777) = lift/drag/thrust with stall + energy trade, bank-to-turn. | Mavic 3 + fixed-wing |

The **UFO** (100× preset) always hovercrafts — it's the "warp around the country" view and ignores realism.

Aircraft also drift in a **wind field** (Realistic mode only); the minimap draws both your nose vector and your ground-track so you can see the crab angle.

## Controls

First run only: three coach cards (Fly → Look → Identify) appear once per browser when you first enter Explore — **Next (Enter)** / **Skip (Esc)**. Clear `localStorage` key `kuson.coach.v1` to see them again.

| Input | Action |
|---|---|
| Click on the scene | Capture mouse (pointer-lock) |
| Mouse | Look around (pointer-locked, or click-and-drag) · `Esc` releases lock |
| `1` … `5` | Select aircraft — **1** Mavic 3 · **2** Cessna 172 · **3** Learjet · **4** Boeing 777 · **5** UFO |
| `K` | Toggle **Easy Mode (Hovercraft) ↔ Realistic** |
| `W` / `A` / `S` / `D` | Easy/Drone: forward / strafe. Airplane: `W`/`S` throttle, `A`/`D` bank (ailerons) |
| `Q` / `E` | Descend / ascend (throttle in Drone mode). Airplane: `Q`/`E` pitch down/up |
| `Space` | Toggle hover (Drone / Easy — freezes position, mouse-look still works) |
| `Shift` / `Ctrl` | Boost (×, capped per preset) / precision (÷3 fine positioning) |
| `R` | **Return-to-Home** toggle (Drone mode only) — climb to 60 m AGL, fly to launch, land |
| `P` | Pause / resume (also the **Pause** button in the HUD) |
| `V` | Toggle 3rd-person chase cam (the start view) ↔ 1st person. The model is the selected aircraft (`1`–`5`) |
| `↓` / `←` / `→` | Down / left / right camera view (press again to return to forward) |
| `I` | Identify mode — center-ray pick; bottom cards list each volume with distance, and floating 3D labels appear. (Disabled during a tour.) |
| `J` | Toggle the altitude tape |
| `H` | Toggle the attitude indicator (artificial horizon) |
| `U` | Toggle units (metric ↔ aeronautical kt/ft/NM) |
| `M` | Toggle map-primary view (orthographic radar fills viewport; 3D scene becomes a small inset) |
| `+` / `-` | Zoom the radar in/out (alongside mouse scroll) |
| `T` | Toggle the info panel (routed through the View registry) |
| `?` / `C` | Open / close the grouped help card (Fly · Look · Instruments · Modes · Tour and Play); `Esc` closes it. It opens for 5 s after the start screen, hides during a tour and under identify cards. The View registry's **Controls hint** checkbox removes the `?` pill entirely |
| `F` | **Focus mode** — dim every airspace volume except the ones you're inside plus the current fly-to/tour/game target. Session-only; exits on mode change |
| `` ` `` (backquote) | Debug overlay (renderer stats + frame time) |
| `Esc` | One step at a time: dismiss confirm card → typing challenge → abort-mission confirm (wave) → close briefing/debrief → end-tour confirm. On a confirm card the buttons say what the keys do: **Continue (Esc)** / **Abort (Enter)** (or **End (Enter)** for a tour) |
| HUD 1× / … / 100× | Sim-speed multiplier — and the aircraft-preset row doubles as the `1`–`5` selector |

> **Note on key choices:** the standard drone convention `R` = Return-to-Home is used (the playbook's draft `H` was already the horizon toggle), and `K` toggles Easy↔Realistic (`M` was already map-primary). Both are shown in the in-app help.

**Gamepad** (Realistic mode): plug in an Xbox-style controller and the sticks fly the aircraft (Mode 2 default — left stick throttle/yaw, right stick pitch/roll; Mode 1 selectable in Settings). A configurable **deadzone** hides stick drift and **expo** softens the center. Mouse sensitivity, deadzone, expo, and stick mode all live in the Settings panel and persist to `localStorage`.

**Airplane specifics:** always moving forward — can't stop or reverse. `W`/`S` throttle between the per-preset minimum and cruise; below ~1.05× stall speed the nose drops and you lose altitude. Minimum speeds: Cessna 130 km/h, Learjet 240 km/h, B777 370 km/h.

### HUD, instruments & tours

| Element | What it does |
|---|---|
| Start screen | The real scene with the chosen aircraft in it. `←` / `→` or the pictures choose the aircraft; the choice is kept (`kuson.aircraft.v1`). |
| **Ahead** (bottom) | The airspace from the side: terrain, every volume along your nose, the 90 m drone limit and your path at the present climb. The heading says what you enter next and how far away it is. The button changes the distance (3 to 160 km). |
| Aircraft pictures (bottom right) | Same as keys `1` to `5`. |
| **Menu** (top right) | Legend, rules, airspaces, tours and settings. Closed on a first visit; the choice is kept. |
| Altitude tape (`J`, or **Altitude** button) | Auto-zooming vertical bar glued to the HUD's right edge — red dashed **90 m AGL** drone limit (CAAT, terrain-relative), a brown ground line, ticks every 100 m / 1 000 m, and reference bands for drone / heli ops / GA / jet climb / airliner cruise. Rescales as you climb (200 m near the deck → 45 km at FL400). |
| Attitude indicator (`H`, or **Horizon** button) | Artificial horizon — transparent face with a faint contrast wash, rotates with bank, slides with pitch, yellow aircraft-symbol bars + bezel bank scale. |
| Battery / LINK / NEXT chips | Realistic Drone HUD — battery %, radio-link bars, and a predictive "→ AIRSPACE in Ns · floor/ceil" chip when you're heading toward a volume. |
| Altitude warnings | Each aircraft has an **operational** (service ceiling) and **regulated** (legal) limit. The advisor shows a single banner + a chip on the altitude tape: amber *approaching* a ceiling, red *over* it (`OUT OF REGULATED RANGE — descend to …`). Edit per-aircraft limits in Settings → **Altitude limits**. Warnings always show; they don't push you down (see CAAT toggle). |
| **CAAT: OFF/ON** toggle (HUD, bottom of telemetry) | Strict CAAT enforcement. **Default OFF** = advisory only, so the tour and jets fly unrestricted. **ON** = the Mavic 3 is held to 90 m above ground everywhere and no-fly zones snap you back. Persists across reloads. |
| Settings → **Ground detail** | Tile-zoom preset: Low (z10) / Med (z12) / High (z12) / Ultra (z13) / **Auto** (alt-adaptive). |
| Panel → **VIEW** section | Show/hide every HUD and panel element (20 checkboxes with key hints, persisted), per-mode tabs (Auto/Freestyle/Learning/Game), **Reset layout**, and a **Theme** select — Classic / Daylight / NVG / Amber reskin the whole interface incl. the canvas instruments. |
| Panel → **ADVANCED** group | World / Traffic / Flight settings live under one collapsed **Advanced** head (P0-B8); the panel opens Info (Legend · Rules · Airspaces) first, then Tour. Each group's open state is remembered. |
| Panel → **ADVANCED → WORLD** toggles (B11) | **Interior fade** (volume fills drop to 15% while you're inside — the world stays readable in a CTR), **Declutter** (labels/beacons/rings fade by range + altitude), **Terrain shading** (hillshade relief on tiles), **Enhanced graphics** (night bloom on city lights). All default ON; turning them off restores the pre-Facelift render exactly. |
| Game / tour interface | During a SCRAMBLE/INTERCEPT wave the explore UI (panel, warp chips, history, identify) hides automatically and restores exactly on exit; per-mode visibility is editable in VIEW's mode tabs. Warp, undo and identify keys are blocked mid-wave. |
| Night (Time of day → Night) | Data-generated city-light carpet (3,160 points across 42 cities), 1,200-star sky, moon opposite the sun, and gated bloom — all fade with the day/night cycle. |
| **▶ FLIGHT HISTORY** strip | Collapsible (default collapsed) — a count badge; expand for the last 100 course/location/mode/preset/RTH/boundary changes (newest first). A camera view change is **not** logged. Undo/redo jumps between logged points. |
| Panel → **Express tour (~5 min)** | Guided Bangkok takeoff → capital-region CTR/TMA/R/P/D highlights → Welcome to Explore, with a slow camera orbit at each stop. |
| Panel → **Full country tour (~22 min)** | Nationwide rotorcraft-relevant volumes (major airports, royal zones, islands, training areas, rules recap). |
| Panel → **🛸 Play — Sky Guardian** | Opens the Sky Guardian briefing from Explore at any time (same as **3** on the start screen). Cancel / `Esc` on the briefing returns to Explore; the debrief's **Back to Explore** does the same after a wave. |
| **Skip stop** / **End tour** (overlay) | Advance or exit the tour. Ending a tour (button, `Esc` → End, or the finale) shows a **Tour ended** card: **Return to Bangkok** · **Explore here** (`Esc`) · **Play — Sky Guardian** |

Explore starts as the **1× Mavic 3** on the Chao Phraya at Pak Nam (13.598°N 100.592°E, 75 m AMSL), just outside the VTR1 circle and looking at its wall. At 1× the Mavic cruises ~50 km/h; use the sim-speed buttons (up to 100×, the UFO) to cross the 300 km area faster, with `Shift` boost on top (capped per preset). A Sky Guardian wave switches to the UFO by itself and puts your preset back when you leave the game.

## Drone systems (Realistic Mode)

When you fly the Mavic 3 in Realistic Mode, a full CAAT-flavoured systems stack comes alive (`src/failures.js`, `src/terrain.js`):

- **Battery** — drains by activity (hover ~22 min, cruise ~28 min, max-throttle ~15 min to empty); HUD chip goes green → yellow → red; resets on a 2 s ground contact ("battery swap").
- **Return-to-Home** — auto-engages below 25 % battery or after 3 s of signal loss, or manually with `R`. State machine: ascend to 60 m AGL → fly to launch → descend → land.
- **Signal loss** — link quality falls with distance from launch (zero at ~10 km); random dropouts below 50 % freeze pilot input, and >3 s of contiguous loss triggers RTH.
- **AGL terrain** — ground elevation comes from a 30 arc-sec SRTM-baked grid (`data/terrain.bin`), so the altitude tape's 90 m limit and the geofence ceiling are height-above-ground, not above sea level. Fly over Doi Inthanon (2 565 m) at 2 600 m AMSL and the AGL chip reads ~40 m.
- **Tiered geofence** — three CAAT-style tiers surface as a single prioritized banner: *advisory* (within 5 NM of a CTR/TMA), *authorisation* (inside Class D/TMA), and *no-fly* (Prohibited or military CTR). Hidden military zones still register. **By default these are advisory only** (warnings, no physical enforcement) so the Airspace Tour and non-drone aircraft fly freely — operator decision, so the tour never gets "kicked back." Turn on the **CAAT** toggle to make enforcement real: the Mavic 3 is held to 90 m above ground everywhere (not only in controlled airspace) and no-fly zones snap the aircraft back to its last safe position.

## What you see

- **Ground:** zoom-9 base grid plus zoom-12 detail tiles (Medium) that follow the aircraft (`DynamicGround` in `src/ground.js`). The basemap is drawn in the browser from bundled terrain and province outlines, so no map service is contacted; to use your own XYZ tiles, paste the template under Settings → World → "Own map tiles" (ADR-0003). Also: bolder province boundaries and prominence-tinted city beacon halos. Bangkok (13.7563°N, 100.5018°E) is at the origin.
- **Sky:** the three.js `Sky` shader (Rayleigh/Mie scattering) with a sun disc, **re-centred on the camera every frame** so the blue dome always surrounds you (no black void when you fly far out). Vivid blue up to ~60 km AMSL, fading to space-black by ~100 km.
- **Airspaces:** continuous **translucent extruded walls** with a floor→ceiling colour gradient and outline rings — not wireframe cages. Optional 3D sprite labels. Colored by category — red CTR, orange TMA, yellow Class D, solid-red Prohibited, purple Restricted, deep-orange Danger. Prohibited and Restricted also differ by pattern, so colour is not the only sign: a tape along the floor and ceiling lines with slanted bars (prohibited, live firing) or upright ticks (restricted). The radar shows hatch and dots.
- **Cities & provinces:** Thai city beacons and a muted province-boundary overlay for spatial orientation.
- **Compass:** N/S/E/W marker poles at ±200 km.
- **HUD (top-left):** lat/lon, **Province** (offline lookup), AMSL + AGL altitude, heading compass, speed, vertical speed, wind, battery/link/next chips, mode chip, inside-airspace chips, the collapsible flight-history strip, and the **CAAT** toggle.
- **Alerts:** a single prioritized banner (no-fly > authorisation > RTH > over-regulated > over-operational > approaching > advisory) with lower-priority alerts shown as chips beneath it — one banner at a time, never a stack.
- **Minimap (bottom-left):** top-down radar with optional basemap underlay, FOV cone, range rings, baked airspace polygons, nose + ground-track vectors. Toggles above the minimap.
- **Air traffic + Traffic heat (panel → TRAFFIC / Display options):** optional overlay (default off). The default feed is **simulated** and makes no request. To show real traffic, pick **My receiver** and give the `http(s)` URL of your tar1090/readsb `aircraft.json` (the receiver must send CORS headers; a page served over https can only reach an https receiver). The community feeds (airplanes.live, adsb.fi, adsb.lol, OpenSky) remain selectable, but their terms are non-commercial and using them is your responsibility. Photos, airline logos and routes come from third parties (planespotters, avs.io, adsbdb) and are off until you tick them. **Traffic heat** records positions into a time-bucketed density grid (IndexedDB), with view presets (1h/6h/24h/7d/all/custom), 2D radar underlay + 3D ground heat plane, and browser or sidecar writer — alt bins stored for future stacked viz.
- **Educational panel (top-right):** **Airspace Tour Guide**, legend, Thailand drone rules summary, settings (mouse/gamepad/ground detail), and a clickable list of every airspace with an 8-direction compass-rose to view it from any cardinal vantage.
- **Tour overlay (bottom-center):** scripted narration, progress bar, skip/end controls.

## Projection & simplifications

This is a flat-earth, equirectangular projection scaled by `cos(13.7563°)` for longitude — accurate to a fraction of a percent within the ~300 km area we care about, *not* suitable for anything bigger.

- **Terrain** is now a 30 arc-sec SRTM-baked elevation grid (`data/terrain.bin`, built by `scripts/bake_terrain.py` from AWS Terrain Tiles) covering 5.6–20.5°N × 97.3–105.7°E. AGL is computed against it. (Earlier phases treated AGL = AMSL on a flat plane.)
- Polygons that the AIP defines with *arc segments* (e.g. Kanchanaburi/Suphan Buri/Hua Hin training areas) are approximated as straight-line polygons — flagged with `"approximate": true` in `data/airspaces.json` and marked **approx** in the UI.
- Airspace volumes use vertical prisms (the lower/upper altitudes); circular zones are tessellated to 64-gons.

## Airspace data — sourced vs. approximate

Sources: AIP Thailand ENR 2.1 (FIR/UIR/TMA, 2021-08-12 AIRAC) and ENR 5.1 (Prohibited/Restricted/Danger, 2020-11-05 AIRAC) at <https://aip.caat.or.th/>.

### Sourced from AIP (boundaries authoritative)

| ID | Name | Boundary type |
|---|---|---|
| VTBD-CTR | Bangkok Control Zone (35 NM around VTBD ARP) | Circle, exact |
| VTBD-TMA | Bangkok Terminal Control Area (50 NM around VTBD ARP) | Circle, exact |
| KPS-CTR | Kamphaeng Saen Control Zone (25 NM around KPS TACAN) | Circle, exact |
| VTBP-CTR | Hua Hin (VTBP) Control Zone (10 NM around HHN DVOR/DME) | Circle, exact |
| VTP4 | Muang Kom prohibited | Polygon, exact |
| VTP7 | Sattahip Naval Base prohibited | Circle, exact |
| VTR1 | Bangkok City restricted | Circle, exact |
| VTR2 | Chitralada Palace restricted | Circle, exact |
| VTR11 | Ko Hin Chalam (Sattahip) restricted | Circle, exact |
| VTR13 | Ko Samet (Rayong) restricted | Circle, exact |
| VTR80 | Srapathum Palace restricted | Circle, exact |
| VTD21-1 | Sattahip Bay Area 1 (Danger) | Polygon, exact |

### Approximate (flagged in UI)

| ID | Name | Why approximated |
|---|---|---|
| VTBU-CTR | U-Tapao (Rayong/Pattaya) Control Zone | Approximate CTR centered on VTBU ARP — verify with current AD 2.VTBU. **Note:** VTBU is U-Tapao, ~140 km SE of Bangkok — well within the 300 km Phase 1 ring. (Khon Kaen is VTUK, not VTBU.) |
| VTBU-TMA | U-Tapao Terminal Area | Approximate, not from a primary source in the scope we pulled |
| VTR8 | Kamphaeng Saen Jettison polygon | Vertices interpreted from DDMMSS, please re-verify |
| VTD16-1 | Ratchaburi Area 1 (Danger) | Coastline-following segment approximated as straight line |
| VTD17 | Kanchanaburi (Danger) | AIP defines with a 45 NM arc around BKK VOR — approximated as polygon |
| VTD18 | Suphan Buri (Danger) | Same arc approximation |
| VTD20 | Hua Hin civil training (Danger) | Coastal + arc segment approximated |

## How to add an airspace

Open `data/airspaces.json` and append an entry to the `airspaces` array. Minimum fields:

```json
{
  "id": "VTR99",
  "name": "Example Airspace",
  "shortName": "Example",
  "category": "Restricted",
  "class": "R",
  "lowerFt": 0,
  "upperFt": 5000,
  "lowerRef": "GND",
  "upperRef": "AMSL",
  "shape": "circle",
  "center": [13.5, 100.5],
  "radiusNM": 5,
  "approximate": false,
  "source": "AIP ENR 5.1 (YYYY-MM-DD)",
  "description": "Short blurb shown in the UI."
}
```

For a polygon, use `"shape": "polygon"` and `"points": [[lat, lon], ...]` in decimal degrees.

Categories the renderer knows about: `CTR` (red), `TMA` (orange), `Class D` (yellow), `Prohibited` (solid red, higher opacity), `Restricted` (purple), `Danger` (deep orange).

Set `approximate: true` whenever you've interpolated arcs into polygons, dropped a coastline-following segment, or otherwise simplified — the UI marks these with an `approx` badge so a reader knows not to trust them.

## File layout

```
kuson_thailandairspace_sim/
├── index.html          # entry — UI shell, importmap, styles
├── src/
│   ├── main.js         # Three.js scene, render loop, bootstrap, DPR adapt, touch gate
│   ├── drone.js        # flight controls, aircraft models, mode dispatch, systems wiring
│   ├── aircraft/       # the six models and their moving parts
│   ├── commonMap/      # the common 3D map as ground: country, cities, on/off
│   ├── hangar.js / dock.js / profile.js / look.css  # aircraft chooser, bottom strip, side view, look
│   ├── physics.js      # QuadrotorModel + FixedWingModel (second-order flight models)
│   ├── modes.js        # FlightMode enum + Easy/Realistic resolution
│   ├── simMode.js      # SimMode state machine (free/flyingTo/touring/paused/replay)
│   ├── failures.js     # battery, return-to-home, radio link, tiered geofence
│   ├── terrain.js      # SRTM-baked AGL lookup (loads data/terrain.bin)
│   ├── wind.js         # wind field for ground-track crab
│   ├── input.js        # deadzone / expo / gamepad polling
│   ├── airspace.js     # JSON loader, translucent wall meshes, AABB point-in-volume, predict
│   ├── identify.js     # analytical ray-vs-prism center pick
│   ├── ground.js       # dynamic ground tiles + minimap tile cache
│   ├── basemap.js / basemapField.js / proceduralTile.js   # tile source + locally drawn basemap
│   ├── sky.js          # three.js Sky shader + sun (camera-following dome)
│   ├── cities.js / provinces.js  # Thai city beacons (halos) + province overlay
│   ├── coords.js       # lat/lon ↔ world XZ (equirectangular + cos(lat) scale)
│   ├── simState.js     # Strict-CAAT flag + isStrictCaat() seam
│   ├── ceilings.js     # per-aircraft op/reg altitude ceilings + overrides
│   ├── altitudeAdvisor.js  # per-preset ceiling warning state machine
│   ├── alerts.js       # single-banner alert priority queue
│   ├── flyto.js / tourGuide.js / flightHistory.js  # fly-to ({ok,reason}), tours, event-log + undo
│   ├── geolocation.js / geocode.js               # start location, HUD Province label
│   ├── provinceLookup.js                         # offline point-in-polygon Province lookup
│   └── ui.js           # HUD, minimap (offscreen-baked), panel, settings, instruments, alerts
├── data/
│   ├── airspaces.json  # the airspace catalog (sourced + approximate)
│   ├── terrain.bin     # 30 arc-sec SRTM elevation grid (Uint16) + terrain.json metadata
│   ├── airspaceTour.json
│   └── provinces.geojson
├── scripts/
│   ├── build_airspaces.py  # AIP → airspaces.json
│   └── bake_terrain.py     # AWS Terrain Tiles → terrain.bin
├── README.md · spec.md
└── LICENSE             # MIT
```

## Audience

Built for a Bangkok-based hobbyist or teenager learning what those colored shapes on aeronautical charts actually mean, and what CAAT drone rules feel like in practice. English UI. Focused on Bangkok and the ~300 km around it; terrain coverage extends nationwide.

## Pricing and tiers

The app is free in the browser; one licence key unlocks Full. Prices and tiers are fixed by [ADR-0002](docs/40-decisions/ADR-0002-launch-pricing.md); the full page is [docs/PRICING.md](docs/PRICING.md).

| Tier | Price | Includes |
|---|---|---|
| **Free** | ฿0 | Explore (whole catalog, Easy mode), Express tour, Legend, Rules card, Identify, MIN/PRO HUD, Sky Guardian CADET wave 1 |
| **Full** | **฿349 one-time in Thailand · US$9.99 elsewhere** | Full country tour, Sky Guardian PILOT/ACE and next waves, Realistic flight model + gamepad, Daylight/NVG/Amber themes, traffic-heat recorder, your own live-traffic feed, airspace data refreshes for 12 months |
| **Education site licence** | ฿6 000–15 000 per site per year | Full for every seat, instructor pack, offline tiles, priority refresh, THB invoice |

Activate a key from the footer chip **Free · Unlock Full** (paste, then **Activate**) or by opening `?licence=<key>`. Keys are verified offline with the Ed25519 public key in `src/licence.js` and stored only in your browser (`kuson.licence.v1`). The repository stays MIT; self-hosting is allowed, and the gate is an honour-system gate for self-hosters. Issuing keys: `docs/70-ops/RUNBOOK-licence.md`.

## Privacy

No accounts, analytics or cookies, and nothing is sent anywhere unless you turn on a map or traffic service. Details: [PRIVACY.md](PRIVACY.md).

## Disclaimer

**Educational visualization only. Not for flight planning. Data may be approximate or out of date. Consult CAAT and current AIP Thailand.**

## License

The Anuphan font in `vendor/anuphan/` is under the SIL Open Font License; icon outlines are from Lucide (ISC).

MIT — see `LICENSE`.
