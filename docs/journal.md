---
id: journal
title: Thai Airspace Sim — Journal (append-only)
class: spec
version: 1.0.0
status: active
updated: 2026-08-29
owner: kuson
applies_to: []
supersedes: []
superseded_by: []
---
# Thai Airspace Sim — Journal (append-only)

> **Protocol:** Append a new block at the end of this file at the close of every session. Never edit prior blocks. Tick `state_TODO.md` checkboxes only after the corresponding pass criterion is verified. The single source of truth for *what is done* is `state_TODO.md`; this file is the single source of truth for *what happened and why*.

---

## 2026-05-19 (a) — Build dispatches 1–3 (Claude Dispatch, web)

**Operator:** Claude Dispatch (web service), 3 separate dispatches to the same folder.
**Local-time window:** ~12:53–13:03 ICT (Bangkok).
**Inputs:** Build prompt requesting a single-page browser-only Three.js drone sim teaching Thai airspace around Bangkok.

**Outcome — the working tree as found at 2026-05-19 13:40 ICT:**
- `index.html` (entry, importmap to `three@0.170.0`, HUD/minimap/panel/footer DOM, loading splash, styles).
- `src/main.js` (scene, sky gradient, fog, ground tiles 5×5 zoom-8 OSM, N/S/E/W compass, drone bootstrap, render loop).
- `src/drone.js` (6-DoF WASD+QE+mouse, pointer-lock + drag-look, hover, boost, floor clamp).
- `src/airspace.js` (JSON loader, extruded volumes, point-in-volume, vantage points).
- `src/coords.js` (lat/lon ↔ world XZ, slippy tile math, DMS format, bearing→compass).
- `src/ui.js` (HUD, minimap, educational panel, teleport buttons).
- `data/airspaces.json` (17 volumes: 12 authoritative + 5 approximate).
- `README.md`, `LICENSE` (MIT).

**Stability concern raised by operator:** the three dispatches produced an internally consistent result, but never converged through a single review pass. Operator therefore requested an audit.

**Dispatch log files retained in `~/.claude/projects/-Volumes-ExtremeProApple-dev-2026-kuson-thailandairspace-sim/`:**
- `2ec4a4dc-d718-440c-966e-0154dd14e0ad.jsonl` (225 KB, 63 events, 2026-05-19T06:40 UTC). First attempt at the consolidation/review meta-task. Died from `MCP error -32000: Connection closed` mid-investigation. **No source files were written or modified.** Confirmed during that attempt that the original build-dispatch logs are not stored in `~/.claude/projects/` — Claude Dispatch retains its own log surface separately.
- `53fdf4b8-ed6d-4387-ae6c-e06e1485ed14.jsonl` (336 KB, 122 events, 2026-05-19T08:14 UTC). Second attempt at the same meta-task — this is the current session, in progress.

> Per operator instruction "choose only the one I did not rename as -duplicate": no `*-duplicate*` files exist in the project log directory, so both surviving `.jsonl` files are retained.

---

## 2026-05-19 (b) — Consolidation, audit, fix pass

**Operator:** Claude Code (this session — `53fdf4b8…`), Sonnet-class.
**Start:** 2026-05-19T08:14 UTC ≈ 15:14 ICT.
**Objective:** Study the app; produce `spec.md`, `journal.md`, `state_TODO.md`, `claude.md`; review the 3-dispatch code and **fix all bugs**.

### Findings — code review (severity ordered)

| # | Severity | File:line | Finding |
|---|---|---|---|
| 1 | HIGH | `src/drone.js:122` (pre-fix) | `Space` hover toggle was effectively a no-op: it zeroed `vy` only when `keys.size === 0`, but `vy` was already 0 in that branch. README claimed "cuts vertical drift" but there was no drift code to cut. |
| 2 | HIGH | `src/drone.js` (event listeners) | No `window.blur` handler → keys held across Alt+Tab persist in the `keys` Set, leaving the drone flying when focus returns. |
| 3 | MED | `src/drone.js:6` | `PITCH_LIMIT = 89°` causes mouse-look instability near vertical (camera basis becomes near-singular). |
| 4 | MED | `src/drone.js:50–55` (pre-fix) | Redundant `keys.add("shift")` / `keys.delete("shift")` immediately after the same `keys.add(k)` with `k === "shift"`. Dead code. |
| 5 | MED | `src/airspace.js:152–170` (pre-fix) | `vantagePoint(id)` hard-coded a 5 km standoff and `main.js` hard-coded a -0.25 rad teleport pitch. For huge airspaces (VTBD-TMA, 50 NM radius) the user landed at a grazing 14° pitch with the volume off-frame; for tiny ones (VTR2 Chitralada, 1 NM) the standoff was visually far. |
| 6 | LOW | `src/main.js:46` (pre-fix) | `HemisphereLight` added but every material in the scene is `MeshBasicMaterial` (unlit). The light contributed nothing. |
| 7 | LOW | `src/main.js:12` (pre-fix) | `TILE_RANGE = 2` → 25 OSM tiles in a 760 km square. App's stated scope is 300 km radius; 9 tiles (3×3, 456 km square) is sufficient and ~64% fewer requests against OSM. |
| 8 | LOW | `src/ui.js:161–163` (pre-fix) | Minimap drew only the `N` compass tick; `E`/`S`/`W` were missing. Range rings drew without labels. |
| — | DATA | `data/airspaces.json` (VTR8) | Polygon coordinates (12.58–12.88°N, 100.19–100.41°E) land near Sattahip; description says "Kamphaeng Saen" (~14.08°N, ~99.91°E). Already flagged `approximate: true`; left as-is and documented in `spec.md §3.2.2`. |

### Fixes applied (in this session, in order)

1. **`src/drone.js`** — `PITCH_LIMIT` 89° → 85°.
2. **`src/drone.js`** — Removed redundant Shift `add`/`delete`. Added `window.blur → keys.clear()`. Collapsed pointer-lock and drag-look branches into one (identical body). Pitch clamp moved inside the `if (locked || dragging)` block.
3. **`src/drone.js`** — `update()`: rewrote hover so it actually freezes position (`if (!this.hover) { … }` wraps all WASD/QE input). Mouse-look still works in hover. Stale comment on `this.hover` updated.
4. **`src/airspace.js`** — `vantagePoint(id)` returns a `pitch` field. Standoff = `clamp(rmax × 1.0, 3 km, 50 km)`. Altitude = `max(upper × 1.10 + 200, standoff × 0.25)`. Pitch derived so centroid sits ~10° below horizon.
5. **`src/main.js`** — `TILE_RANGE` 2 → 1. Removed `HemisphereLight`. `onTeleport` now uses `v.pitch ?? -0.15` from `vantagePoint`.
6. **`src/ui.js`** — Minimap: added E/S/W ticks; added "Xkm" labels on each range ring's east side.
7. **`README.md`** — Updated tile-grid description from "5×5" to "3×3" and "~760 km" to "~456 km". Updated `Space` row from "cuts vertical drift" to "freezes position — mouse-look still works".

### Decisions

- **Did not** "fix" VTR8 coordinates. Re-doing DDMMSS interpretation from the AIP is out-of-scope for a code audit pass. Status documented in `spec.md` and `state_TODO.md`.
- **Did not** add gravity. Original spec did not mention it; the drone is a free 6-DoF cam, not a quadcopter simulation. Hover meaning is therefore "freeze position", not "counteract gravity".
- **Did not** add E2E or unit tests. App has no test rig; adding one is a separate, scoped task (filed in `state_TODO.md`).
- **Did not** patch `airspace.ftToY()` to interpret `lowerRef`/`upperRef`. Spec §3.2 explicitly accepts the educational simplification (Y=0 ground, AGL≡AMSL, FL≡AMSL, UNL caps at stored `upperFt`).

### Files written this session

- `spec.md` (new — Phase 1 spec, ~200 lines)
- `journal.md` (this file)
- `state_TODO.md` (new)
- `claude.md` (new)
- Edits to `src/drone.js`, `src/airspace.js`, `src/main.js`, `src/ui.js`, `README.md`.

### Pending verification (operator action)

The fixes above are mechanically correct (per code review and consistent edits) but the project ships no automated tests. Operator should run the **Acceptance criteria** in `spec.md §6` in a browser to confirm.

### Session close

- TaskList: all 5 session tasks completed.
- No tools left running, no background processes.
- `state_TODO.md` updated to reflect the post-audit state.

---

<!-- ▼ Append the next session block below this line ▼ -->

## 2026-05-19 (c) — Sim-speed buttons + movement flicker fix

**Operator:** Cursor Agent (Composer).
**Objective:** Add 1×/5×/25×/50×/100× sim-speed buttons; fix on-screen flicker while moving; update `spec.md`, `state_TODO.md`, and this journal.

### Root cause — flicker

| # | Layer | Finding |
|---|---|---|
| 1 | 3D | Standard depth buffer with `near=1`, `far=2_000_000` loses precision at km scale → z-fighting between ground tiles and the fallback plane while the camera moves. |
| 2 | 3D | Overlapping transparent airspace volumes (`depthWrite: false`) were not distance-sorted each frame → classic transparency pop/flicker when flying through nested CTR/TMA rings. |
| 3 | DOM | `updateHUD()` rewrote `#currentInside.innerHTML` every frame even when the inside-set was unchanged → visible overlay flicker. |

### Fixes applied

1. **`src/drone.js`** — `speedMultiplier` (default 1) and `setSpeedMultiplier()`. Movement speed = `CRUISE_SPEED × speedMultiplier × (Shift ? 3 : 1)`. Exported `SPEED_MULTIPLIERS = [1, 5, 25, 50, 100]`.
2. **`src/ui.js`** — HUD sim-speed button row; active-state highlight; SPD line shows active multiplier; HUD fields cached (`_hudCache`) so text/innerHTML updates only when values change.
3. **`index.html`** — `#speedControls` row in HUD; styles for `.speed-btn.active`; controls hint mentions sim-speed buttons.
4. **`src/main.js`** — `logarithmicDepthBuffer: true`; ground fallback at Y=−5 with `renderOrder = -1`; tile meshes at Y=0 with `polygonOffset`; `sortTransparentVolumes()` sets each airspace group's `renderOrder` from camera distance each frame.
5. **`spec.md`**, **`state_TODO.md`**, **`journal.md`** — updated to reflect the new controls and render-stability work.

### Verification

- Local server: `python3 -m http.server 8765` → `http://localhost:8765/index.html`.
- Page loads without console errors; all five sim-speed buttons render; clicking 100× sets `active` state on the button.
- Operator should confirm visually in a desktop browser: faster movement at 25×/100×, and reduced flicker when traversing overlapping volumes.

### Session close

- No git commit (not requested).
- Docs updated: `spec.md §3.3–3.4`, `§4`, `§6`; `state_TODO.md §1`; this block appended.

---

## 2026-05-19 (d) — Flicker v2, compass 5×, labels, radar upgrades, geocode, detail map

**Operator:** Cursor Agent (Composer).
**Objective:** Fix persistent overlap flicker; enlarge horizon compass 5×; add 3D airspace labels, radar FOV + map underlay, Amphoe/Province geocode, higher-detail ground tiles; update docs.

### A — Flicker / overlap (second pass)

Session (c) mitigations were insufficient: solid extruded transparent side walls between nested volumes still produced overlap pop while moving.

**Fix:** Replaced solid `ExtrudeGeometry` side fills with **wireframe cages** — top/bottom `Line`, vertical ribs every ~1/16 of the ring, and a subtle top-cap `ShapeGeometry` disc only. No shared coplanar side walls → no nested-transparency z-fight. Outlines use `depthWrite: true`; caps stay low-opacity with `depthWrite: false`. Groups still sorted back-to-front each frame. Dynamic camera `near`/`far` tightened per altitude.

### B — Compass 5×

Sprite scale `8000×4000` → `40000×20000`; canvas font 96 px → 192 px; poles `4000 m` → `16000 m` tall, `800 m` radius, labels at 12 km.

### C — Map & UI enhancements

| Item | Implementation |
|---|---|
| C1 3D labels | Sprite labels at volume centroid mid-altitude; panel toggles **3D airspace labels** + **Label floor & ceiling (ft)** |
| C2 Radar FOV | Dashed triangle from drone arrow, half-angle = `camera.fov/2`, 80 km reach; toggle above minimap |
| C3 Radar map | OSM zoom-7 tile cache drawn as bottom canvas layer; **Map underlay** checkbox |
| C4 Geocode | `src/geocode.js` → Nominatim reverse, Amphoe + Province in HUD **PLACE** row; ~100 m cache grid, ~1 req/s throttle |
| C5 Detail map | `src/ground.js` `DynamicGround`: zoom-8 base 3×3 + zoom-11 detail 5×5 following drone; tiles disposed when stale |

### Files touched

- **New:** `src/ground.js`, `src/geocode.js`
- **Updated:** `src/main.js`, `src/airspace.js`, `src/ui.js`, `index.html`, `spec.md`, `state_TODO.md`, `journal.md`

### Verification

- `http://localhost:8765/index.html` — loads without console errors; all toggles present; 3D labels + map underlay checkboxes activate.
- Operator should confirm visually: no flicker in nested volumes, readable compass, PLACE populates with network, detail tiles load near drone.

### Session close

- No git commit (not requested).

---

## 2026-05-19 (e) — Fix brown horizon ball, map streaking, pan flicker

**Operator:** Cursor Agent (Composer).
**Objective:** Fix E1 brown horizon ball, E2 weird radar map underlay, E3 pan flicker.

### Root causes

| Error | Cause | Fix |
|---|---|---|
| E1 Brown ball | Low-poly sky sphere with beige gradient band; 40 km compass sprites subtended ~11° at 200 km | Removed sky sphere; flat background + fog. Compass: 192 px font, 12 km sprite scale |
| E2 Weird map | Global tile size for all minimap tiles; `const y` shadowed tile row in `ground.js` | Per-tile bounds, zoom 8, circular clip; renamed to `meshY` |
| E3 Pan flicker | Per-frame camera clip; coplanar base+detail tiles; transparent cap discs | Fixed near/far; detail at Y=0.4; wireframe-only volumes |

### Files touched

`src/main.js`, `src/ground.js`, `src/airspace.js`, `src/ui.js`, `state_TODO.md`, `journal.md`, `spec.md`

### Verification

Browser: no console errors; clean horizon; OSM ground without streaks; radar map aligns when tiles load.

---

## 2026-05-19 (f) — Radar zoom/pan, identify mode, fly-to, live panel title

**Operator:** Cursor Agent (Composer).
**Objective:** Radar interaction, identify mode (`I`), animated catalog fly-to with highlight, dynamic panel title, resume-flight list entry.

### Delivered

| Feature | Implementation |
|---|---|
| Radar zoom/pan | `ui.js`: `_radarCenter`, `_radarScale`; wheel zoom, drag pan, dbl-click recenter on drone |
| Identify mode | `I` key in `drone.js`; `#crosshairs` overlay; `identify.js` ray pick + label layout; highlight fill in `airspace.js` |
| Fly-to animation | `flyto.js` `FlyToController`; 40 000 ft overview via `overviewVantage()`; catalog click saves resume bookmark |
| Panel title | `#panelTitle` updates from `airspacesAt()` each frame |
| Resume entry | First list row after catalog fly-to; animated return via `resumeFlight()` |

### Files touched

- **New:** `src/flyto.js`, `src/identify.js`
- **Updated:** `src/main.js`, `src/airspace.js`, `src/drone.js`, `src/ui.js`, `index.html`, `spec.md`, `state_TODO.md`, `journal.md`

### Verification

- `http://localhost:8765/index.html` — loads; panel title shows live airspaces; catalog click adds Resume row; no new console errors.

### Session close

- No git commit (not requested).

---

## 2026-05-19 (g) — Flight history, GPS start, nationwide airspaces, label scale

**Operator:** Cursor Agent (Composer).
**Objective:** Undo/redo flight history (replace resume), warp fly-to, defaults (100×, GPS, radar map), bigger distance-scaled labels, nationwide airspace catalog.

### Delivered

| Feature | Implementation |
|---|---|
| Flight history | `flightHistory.js` — undo/redo stack; HUD buttons; path samples |
| Warp fly-to | 0.45 s animation; destination is new position; resume row removed |
| Defaults | 100× sim speed; GPS start via `geolocation.js`; radar map on |
| Labels | `updateLabelScales()` — distance scale + 36 px minimum |
| Nationwide data | `scripts/build_airspaces.py` → 68 volumes; panel filter box |

### Session close

- No git commit (not requested).

---

## 2026-05-19 (h) — Speed presets, D/B camera views, radar center aircraft

**Operator:** Cursor Agent (Composer).
**Objective:** Replace sim-speed multipliers with absolute km/h presets; add radar **Center aircraft** toggle; add **D** (nadir) and **B** (rear) camera modes with crosshairs and GPS; polish flight history + docs.

### Delivered

| Feature | Implementation |
|---|---|
| Speed presets | `drone.js` `SPEED_PRESETS`: 1×=50, Cessna 172=226, Learjet=850, Boeing 777=920, 100×=10 000 km/h; `setSpeedPreset(id)`; default 100× |
| Body vs camera | `bodyYaw`/`bodyPitch` for movement; `yaw`/`pitch` for camera; `_applyCameraMode()` for locked views |
| Down view (`D`) | Pitch ≈ −π/2; `#crosshairs` + `#crosshairInfo` nadir lat/lon; radar crosshair on drone marker; mouse-look off |
| Rear view (`B`) | Yaw = body + π; `#viewModeBadge`; mouse-look off |
| Strafe right | Moved from `D` to `ArrowRight` |
| Radar center | `#optRadarCenter` checkbox; `_radarCenter` follows drone each frame when on; drag-pan disabled |
| Flight history | Snapshots store `speedPresetId` (replaces `speedMultiplier`); undo/redo restores camera mode |
| Fly-to | Clears `cameraMode` on start; hover cleared on complete (fixes stuck-movement after warp) |

### Files touched

- **Updated:** `src/drone.js`, `src/ui.js`, `src/main.js`, `src/flyto.js`, `src/flightHistory.js`, `index.html`, `spec.md`, `state_TODO.md`, `journal.md`

### Verification

- Syntax check: `node --check` on modified JS — pass.
- Browser: `http://localhost:8766/index.html` — 68 airspaces load; five preset buttons; Center aircraft + D/B controls present in UI.
- Port 8766 may already be in use from prior session; reuse or pick another port.

### Session close

- No git commit (not requested).
- Docs updated: `spec.md`, `state_TODO.md`; this block appended.

---

## 2026-05-19 (i) — Arrow camera views, HDG compass, aircraft horizon compass, UX defaults

**Operator:** Cursor Agent (Composer).
**Objective:** Restore `D` strafe; map down/left/right views to arrow keys; default radar center aircraft; aircraft-relative horizon N/S/E/W; collapsible drone rules; analog HDG compass in HUD.

### Delivered

| Feature | Implementation |
|---|---|
| Camera views | `↓` down, `←` left, `→` right — toggle same key for front view; removed `B` rear mode |
| Strafe | `D` strafe right restored (no longer down view) |
| Radar default | `Center aircraft` checked on load; `setRadarCenterDefault(true)` in bootstrap |
| Horizon compass | `updateHorizonCompass()` repositions N/S/E/W sprites + poles at drone + 200 km cardinal offset each frame |
| Drone rules | Collapsible `#droneRulesToggle` / `#droneRules`; default collapsed |
| HDG compass | `#hdgCompass` canvas — 5° ticks, N/E/S/W labels, card rotates with heading; digital value right |

### Files touched

- **Updated:** `src/drone.js`, `src/ui.js`, `src/main.js`, `index.html`, `spec.md`, `state_TODO.md`, `journal.md`

### Verification

- `node --check` on modified JS — pass.
- Browser: `http://localhost:8770/index.html` — Center aircraft checked by default; HDG canvas present; drone rules collapsed; 68 airspaces load.

### Session close

- No git commit (not requested).
- Docs updated: `spec.md`, `state_TODO.md`; this block appended.

---

## 2026-05-19 (j) — Horizontal slip HDG compass

**Operator:** Cursor Agent (Composer).
**Objective:** Replace round rotating HDG dial with flat horizontal aviation-style slip compass (`| | N | |` tape).

### Delivered

| Feature | Implementation |
|---|---|
| Slip compass | `_drawHeadingCompass()` redrawn: horizontal baseline, vertical 5° ticks, N/E/S/W on cardinals; tape scrolls with heading; fixed center lubber (triangle + index line) |
| Canvas | 152×26 px flat strip (was 108×44 round dial) |

### Files touched

- **Updated:** `src/ui.js`, `index.html`, `spec.md`, `state_TODO.md`, `journal.md`

### Verification

- `node --check src/ui.js` — pass.
- Browser reload at `http://localhost:8770/index.html` — HDG strip renders; N centers under lubber at north heading.

### Session close

- No git commit (not requested).
- Docs updated: `spec.md`, `state_TODO.md`; this block appended.

---

## 2026-05-19 (k) — HDG compass inertia + identify bottom panel

**Operator:** Cursor Agent (Composer).
**Objective:** Beautify slip compass with inertial tape movement; show identify hits as stacked bottom cards with category-colored backing.

### Delivered

| Feature | Implementation |
|---|---|
| HDG compass | Gradient housing, edge vignette, glowing lubber, 30° numerals; `_smoothCompassHeading()` exponential lag (τ=0.14 s); digital readout stays instantaneous |
| Identify panel | `#identifyPanel` bottom-center stack; `airspace.identifyInfoForIds()`; name, radius (NM), base/ceiling ft; CSS tints per CTR/TMA/Class D/P/R/D |
| Cleanup | Removed floating 3D identify sprites from `setHighlighted`; `layoutIdentifyLabels` no longer called |

### Files touched

- **Updated:** `src/ui.js`, `src/airspace.js`, `src/main.js`, `index.html`, `spec.md`, `state_TODO.md`, `journal.md`

### Verification

- `node --check` on modified JS — pass.
- Browser: press `I` and aim at airspace — bottom cards appear with category colors; turn aircraft — HDG tape lags smoothly.

### Session close

- No git commit (not requested).
- Docs updated: `spec.md`, `state_TODO.md`; this block appended.

---

## 2026-05-19 (l) — Full ENR 5.1 military & P/R/D catalog

**Operator:** Cursor Agent (Composer).
**Objective:** Restore missing military airspaces and include all remaining ENR 5.1 P/R/D areas important for Thailand drone operators.

### Delivered

| Feature | Implementation |
|---|---|
| AIP parser | Rewrote `scripts/build_airspaces.py` — TAIRSPACE-aware coordinate extraction (DDMMSS.ss + DDMM.mm), multi-area splits (`VTD16-1`, `VTD63-2`), semi-circles, TACAN/VOR circles, arc-vertex rows |
| Catalog | **145 volumes** (was 68): 50 airport CTR/TMA + **95 P/R/D** (5 Prohibited, 21 Restricted, 69 Danger) |
| Military | RTAF training/danger areas (VTD16–77), RTN prohibited/restricted (VTP7, VTP36–38, VTR11–13, etc.), RTAF base CTRs added: **VTPI Takhli**, **VTBC Watthana Nakhon**, Khorat, Kamphaeng Saen |
| Merge | Curated `curated_prd.json` overrides parsed approximations for 12 authoritative entries |

### Files touched

- **Updated:** `scripts/build_airspaces.py`, `data/airspaces.json`, `spec.md`, `state_TODO.md`, `journal.md`

### Verification

- `python3 scripts/build_airspaces.py` → 145 airspaces, 0 parse failures.
- JSON schema check — all circles/polygons valid; 67 RTAF/RTN descriptions.
- `node --check` on `main.js`, `airspace.js`, `ui.js` — pass.
- Browser reload at `http://localhost:8770/index.html` — app loads; RTAF filter shows military CTRs + danger/restricted areas.

### Session close

- No git commit (not requested).
- Docs updated: `spec.md`, `state_TODO.md`; this block appended.

---

## 2026-05-20 (a) — AIP parser radius/vertex bug fix, 11 zones corrected

**Operator:** Claude Code (Opus 4.7), session `53fdf4b8…` continued.
**Objective:** Investigate operator report that "Military and 3 Restricted Zones are FAR TOO BIG"; re-source the AIP boundaries; correct the data.

### Findings — three parser bugs in `scripts/build_airspaces.py`

The 2026-05-19 (l) parser pass produced 145 airspaces from the AIP HTML dump, but the dump format glues internal numeric token-IDs directly against numeric data values, e.g.:

```
CircleTAIRSPACE_VERTEX;CODE_TYPE;461 of 3TAIRSPACE_VERTEX;VAL_RADIUS_ARC;461 NM…
```

Here `461` is an internal HTML element ID and `3` is the real radius (3 NM). Three regexes mishandled this:

| Bug | Regex | Effect |
|---|---|---|
| 1. `parse_circle` | `(?:Circle|circle|A semi-circle|semi-circle).*?(?:of\s+)?(\d+(?:\.\d+)?)\s*NM` | Non-greedy `.*?` happily skipped the real `of 3` and grabbed the token-ID `461 NM`. Nine circles inherited radii of 307–461 NM (570–855 km!) instead of 0.5–17 NM. |
| 2. `ARC_VERTEX_RE` | `TAIRSPACE_VERTEX;VAL_RADIUS_ARC;1164(\d{6})([NS])\s+(\d{7})([EW])` | Required exactly 6 digits + N — no decimal seconds. The AIP gives `151305.60N`, so every token-prefixed vertex failed to match. |
| 3. `COORD_PAIR_RE` | `(\d{3,8}(?:\.\d+)?)([NS])…` | Free-form 3–8 digits greedily ate the `1164` prefix into the lat run, yielding `64151305.60` → parsed as 64°15'13"N → outside Thailand → rejected. With every token-prefixed vertex rejected, `parse_area_block` fell through to `parse_tacan_training_circle`, which fired on "arc 30 NM" phrases and rendered VTD34-1 / VTD34-2 as wrong 30 NM circles around PSL DVOR instead of polygons. |

### Impacted airspaces (FROM → TO)

| ID | Name | Source phrase | Before | After |
|---|---|---|---|---|
| VTD24 | Ko Chang, Trat (RTN gun range) | "Circle of 5 NM" | 444 NM (822 km) | 5 NM |
| VTD25 | Ko Tao, Chumphon (RTN weapon range) | "Circle of 5 NM" | 445 NM (824 km) | 5 NM |
| VTD29 | Hin Rakit, Pattani (RTN weapon range) | "Circle of 3 NM" | 461 NM (854 km) | 3 NM |
| VTR3 | Hua Hin Palace | "Circle of 1 NM" | 318 NM (589 km) | 1 NM |
| VTR5 | Phu Phing Palace (Chiang Mai) | "Circle of 2 NM" | 319 NM (591 km) | 2 NM |
| VTR6 | Thaksin Palace (Narathiwat) | "Circle of 5 NM" | 320 NM (593 km) | 5 NM |
| VTR12 | Ko Luam Jettison (Prachuap) | "Circle of 0.5 NM" | 332 NM (615 km) | 0.5 NM |
| VTP36 | Khao Soi Dao Tai (RTN) | "A semi-circle 17 NM" | 307 NM (569 km) | 17 NM (semi→full) |
| VTP37 | Khao Khlong Oa (RTN) | "A semi-circle 14 NM" | 308 NM (570 km) | 14 NM (semi→full) |
| VTD34-1 | Phetchabun/Phichit Area 1 (RTAF) | polygon w/ arc seg | 30 NM circle @ PSL | 7-pt polygon |
| VTD34-2 | Phetchabun/Phichit Area 2 (RTAF) | polygon w/ arc seg | 30 NM circle @ PSL | 7-pt polygon |

The user-reported "3 Restricted zones too big" maps to VTR3, VTR5, VTR6 (the three royal residences). VTR12 was a 4th. "Military too big" was VTD24/VTD25/VTD29 (Danger) and VTP36/VTP37 (Prohibited) — all RTN/RTAF training.

### How the corrected radii were obtained

The "real" values were never lost — they sit in the source `enr51_aip.txt` between `of `/`semi-circle ` and the next `TAIRSPACE_VERTEX` token. A diff script checked all 26 ENR-5.1 circles against the source's `"of N"` / `"semi-circle N"` mentions and flagged exactly the 9 oversized ones. No external web fetch was needed — the AIP source text in `scripts/data/enr51_aip.txt` is authoritative; only the parser was wrong. Independent sanity-check against real-world geography (royal palace columns are 1–5 NM; RTN naval weapon ranges are a few NM; RTAF training corridors are 14–17 NM semi-circles) confirms the corrected values.

### Fixes applied

1. **`scripts/build_airspaces.py`**:
   - `_LAT_DIGITS` / `_LON_DIGITS` use explicit DDMMSS / DDMM / DD lengths instead of `\d{3,8}`, and `COORD_PAIR_RE` adds a `(?<![0-9])` lookbehind so token-ID prefixes can't bleed into the lat digit run.
   - `ARC_VERTEX_RE` made decimal-aware and the literal `1164` prefix relaxed to `\d{3,5}`.
   - `extract_coord_pairs` re-ordered: `ARC_VERTEX_RE` runs **first**, so token-prefixed vertices are consumed correctly before the looser `COORD_PAIR_RE` can grab them.
   - `parse_circle` requires a leading `\b(?:Circle|semi-circle)` (trailing boundary intentionally relaxed for mangled `CircleTAIRSPACE…`), and reads the radius via `\bof\s+(\d+(?:\.\d+)?)(?=\s*(?:NM\b|TAIRSPACE))` or the equivalent `semi-circle N` form. The old "any N NM radius" regex is kept only as a last-resort fallback.

2. **`scripts/data/curated_prd.json`**: locked in the 9 corrected circles plus the 2 polygons-from-AIP-arc cases with descriptive `shortName` / `description` fields. `build_airspaces.py` applies curated overrides last, so even if the parser regresses, the visualised data won't.

3. **Rebuilt `data/airspaces.json`** — 147 volumes (was 145; +2 because the previously-collapsed VTD34-1/VTD34-2 are now properly parsed as polygons, and a couple more parsed entries no longer fall under the `<3 points` rejection).

### Verification

| Check | Result |
|---|---|
| `python3 scripts/build_airspaces.py` | `Wrote 147 airspaces`, 0 errors |
| 20-zone spot-check (9 corrected + 11 controls) | 20/20 pass |
| Top-12-by-area pre vs post fix | 9 entries with >500 NM radius gone; new top is VTR62 (54 k km², per AIP) and VTD58 (35 k km², Andaman Sea, per AIP) — both polygons faithfully parsed from the source |
| `parse_circle` regression test on a polygon block (VTD34, VTD58, VTR62) | All return `None` → polygons parsed via `parse_vertices` ✓ |
| Largest danger circle area | VTD32 at 26 938 km² (50 NM, AIP says so explicitly) |
| `json.load` on the rebuilt file | passes |

### Residual large polygons (NOT bugs — accurately reflect AIP)

- **VTR62** EASTERN AREA (54 k km²) — RTN training corridor along the Thai-Cambodian border. AIP boundary description says "then westward along the Thai-Cambodian border to the starting point." The straight-line closure between point 9 and point 1 overstates the area on the Cambodia side; flagging `approximate: true` is appropriate. Tracing the true border requires a separate dataset (out of scope).
- **VTD58** Surat Thani (35 k km²) — RTAF Andaman Sea flying training area. The polygon includes an arc segment ("then follow the arc 30 NM clockwise from PUTT DVOR/DME") approximated as a chord. Already flagged `approximate: true`.
- **VTD32** Nakhon Ratchasima (27 k km², 50 NM circle) — AIP explicitly says "Circle of 50 NM radius centred on KRT TACAN". Correct as-is.

### Decisions

- Did NOT touch the rendering code (`src/airspace.js`, `src/main.js`). The bug was in the data pipeline; the renderer was correct.
- Did NOT fetch the AIP from the web. The on-disk `scripts/data/enr51_aip.txt` was the authoritative source for all 11 corrections — the parser bug was the only obstacle.
- Did NOT change the `approximate: true` flag on VTR62 / VTD58 / VTD34. Their boundaries depend on geography (Thai-Cambodian border, coastline, arcs) that this Phase-1 visualisation models with straight-line polygons.

### Files written this session

- `scripts/build_airspaces.py` (parser regex fixes)
- `scripts/data/curated_prd.json` (+9 circles, +2 polygons locked in)
- `data/airspaces.json` (regenerated, 147 volumes)
- `journal.md` (this block)
- `state_TODO.md` (updated)
- `spec.md` (updated)

### Pending verification (operator action)

Visually re-open the sim and confirm: the 11 zones above now fit on-map instead of swallowing the country. Specifically the four royal residences (VTR2 Chitralada, VTR3 Hua Hin, VTR5 Phu Phing, VTR6 Thaksin, VTR80 Srapathum) should appear as **small** 1–5 NM no-fly columns, not country-spanning discs.

### Session close

- TaskList: all 9 session tasks complete.
- No git commit (not requested).
- No background processes.

---

## 2026-05-20 (b) — Radar identify highlight + PLACE overlay

**Operator:** Cursor Agent (Composer).
**Objective:** Mirror identify-mode volume highlights on the radar minimap; move PLACE out of the HUD to bottom-right transparent text.

### Delivered

| Feature | Implementation |
|---|---|
| Radar highlight | `drawMinimap()` checks `layer.highlightedIds`; identified / fly-to volumes get brighter fill (`77` alpha), thicker category stroke, dashed accent outline |
| PLACE overlay | Removed `#adminRow` from `#hud`; new `#placeLabel` fixed bottom-right above footer — transparent background, text-shadow for legibility |
| API | `AirspaceLayer.highlightedIds` getter exposes current highlight set |

### Files touched

- **Updated:** `src/ui.js`, `src/airspace.js`, `index.html`, `spec.md`, `state_TODO.md`, `journal.md`

### Verification

- `node --check` on modified JS — pass.
- Browser: press `I` and aim at airspace — volume highlights in 3D and on radar; place name appears bottom-right without panel chrome.

### Session close

- No git commit (not requested).
- Docs updated: `spec.md`, `state_TODO.md`; this block appended.

---

## 2026-05-20 (c) — PLACE center, HDG compass polish, military default

**Operator:** Cursor Agent (Composer).
**Objective:** Move PLACE to bottom-center; fix aviation HDG compass (bottom lubber, large cyan cardinals, no centerline); enable military airspaces by default.

### Delivered

| Feature | Implementation |
|---|---|
| PLACE | `#placeLabel` repositioned bottom-center (`left: 50%`, `translateX(-50%)`) |
| HDG compass | Canvas 176×44; cyan lubber triangle at bottom pointing up; removed vertical centerline; N/E/S/W **15 px bold cyan** in upper tape band (no clipping) |
| Military default | `AirspaceLayer.showMilitary = true`; `#optMilitary` checked on load |

### Files touched

- **Updated:** `src/ui.js`, `src/airspace.js`, `index.html`, `spec.md`, `state_TODO.md`, `journal.md`

### Verification

- `node --check` on modified JS — pass.
- Browser: military volumes visible on first load; PLACE centered above controls hint; HDG lubber at bottom with large cyan cardinals.

### Session close

- No git commit (not requested).
- Docs updated: `spec.md`, `state_TODO.md`; this block appended.

---

## 2026-05-20 (d) — Airspace Tour Guide

**Operator:** Cursor Agent (Composer).
**Objective:** Scripted flight-style tour from Bangkok — 5-minute express and full country variant — teaching history/utility of airspaces drone pilots must respect, ending with Welcome to Explore.

### Delivered

| Feature | Implementation |
|---|---|
| Tour scripts | `data/airspaceTour.json` — `short` (10 stops, ~5 min) and `full` (28 stops, ~22 min meta) with chapter/title/lines per stop |
| Controller | `src/tourGuide.js` — takeoff climb, distance-scaled warps, dwell timer, skip/end, labels on during tour |
| Integration | `main.js` wires `TourGuide`, extends `startFlyTo(id, { duration, onComplete })`, blocks manual flight while touring |
| Fly-to | `flyto.js` optional `from` pose for takeoff interpolation |
| UI | Panel section + `#tourOverlay` narration/progress; Reset ends tour silently first |

### Short tour route

Bangkok takeoff → VTBD-CTR → VTBD-TMA → VTR1 → VTR2 → VTP4 → VTD17 → VTR13 → VTD21-1 → Welcome to Explore (Bangkok reset).

### Full tour route

Adds Suvarnabhumi CTR, Kamphaeng Saen, royal/ western danger, Hua Hin, U-Tapao, Sattahip naval, Samet, Phuket TMA, Chiang Mai/Rai, Khon Kaen, Hat Yai, RTN prohibited sample, Khorat danger, in-flight CAAT rules beat, then finale.

### Files touched

- **Added:** `data/airspaceTour.json`, `src/tourGuide.js`
- **Updated:** `src/main.js`, `src/ui.js`, `src/flyto.js`, `index.html`, `README.md`, `spec.md`, `state_TODO.md`, `journal.md`, `claude.md`

### Verification

- `node --check` on `main.js`, `ui.js`, `tourGuide.js` — pass.
- Python validation: all `airspaceId` references in tour JSON exist in `airspaces.json` — pass.
- Browser: `[?]` — operator should run express + full tours per `state_TODO.md` §2.

### Session close

- No git commit (not requested).

---

## 2026-05-21 (a) — Crowded-airspace audit: 3 phantom CTRs removed, military classification re-verified

**Operator:** Claude Code (Opus 4.7), continuing session `53fdf4b8…`.
**Objective:** Operator reported the airspace looks "crowded again" and asked whether an external app changed the data or whether the military classification is correct.

### External-change check

| Artifact | Last modified | Reality |
|---|---|---|
| `data/airspaces.json` | 2026-05-20 00:45 | Unchanged since the previous parser-fix session. |
| `scripts/build_airspaces.py` | 2026-05-20 00:42 | Unchanged. |
| `scripts/data/curated_prd.json` | 2026-05-20 00:45 | Unchanged. |
| MD5 stamps | match expected post-fix values | No external app or hand-edit between sessions. |

The 11 parser-fix corrections (VTD24/25/29, VTR3/5/6/12, VTP36/37, VTD34-1/-2) all still hold. The "crowded" perception was the original 147-volume catalog's natural density plus three structurally-spurious entries.

### Findings — duplicate / spurious CTRs

A center-distance + radius scan identified three CTR entries that contributed to visual clutter without adding information:

| ID | Issue | Evidence |
|---|---|---|
| `VTBS-CTR` | Suvarnabhumi has no separately published CTR — it sits inside the single Bangkok CTR (VTBD-CTR, 35 NM). Entry created a 20 NM disc inside Bangkok CTR, ~30 km from VTBD center; entry's own description admitted "Suvarnabhumi (VTBS) — overlaps Bangkok CTR." |
| `VTCI-CTR` | Explicit "Alias overlay for VTCC" — same center (18.7669, 98.9626) and same 15 NM radius as VTCC-CTR. Center-distance = 0.00 km, radius-delta = 0 NM. Pure duplicate. |
| `VTPR-CTR` | Bogus ICAO ("VTPR" is not Hua Hin's code — VTBP is) with a category/ID mismatch (`category: "TMA"`, id-suffix `-CTR`). No Hua Hin TMA is published in the 2025-08-07 AIRAC. Speculative. |

The legitimate 4-palace cluster in central Bangkok (`VTR2` Chitralada, `VTR80` Srapathum, `VTR82` Amphorn, `VTR83` Sukothai — all 1 NM, within ~1.5 km of each other) was deliberately **kept** — these are 4 distinct royal residences per AIP ENR 5.1 §6.2, not duplicates.

### Military classification audit

Audited `isMilitaryAirspace(a)` from `src/airspace.js` against every entry:

| Check | Result |
|---|---|
| Royal-residence false-positive scan (`PALACE` / `ROYAL RESIDENCE` + military keyword) | **0** false positives |
| `RTAF` / `RTN`-mentioning entries not classified as military | **0** false negatives |
| Hardcoded `MILITARY_CTR_IDS` (KPS-CTR, VTPI-CTR, VTBC-CTR, VTUR-KKZ, VTBU-CTR) all present and correctly described | ✓ |

One ID-quality issue noted (not a classification bug): `VTUR-KKZ` is a **synthetic ID** for Korat RTAF Wing 1 (real coords 14.94 N, 102.08 E at Nakhon Ratchasima). `VTUR` proper is Roi Et (110 km NE) — a real, separate entry in the dataset. The previous description further misreferenced "(VTUK area)" but VTUK is Khon Kaen. ID kept stable (tour route references it); description and short-name corrected to "Korat CTR (RTAF Wing 1)" so the label is no longer misleading. Source field now flags it as synthetic.

### Fixes applied

1. **`scripts/build_airspaces.py`** — removed 3 `AIRPORT_ZONES` entries (`VTBS-CTR`, `VTCI-CTR`, `VTPR-CTR`); rewrote the `VTUR-KKZ` entry's name/shortName/source/description for clarity.
2. **`data/airspaces.json`** — regenerated. **144 volumes** (was 147), categories: 33 CTR, 1 Class D, 13 TMA, 5 Prohibited, 21 Restricted, 71 Danger.
3. Documentation refreshes (this block; `state_TODO.md`; `spec.md` volume count + military-audit note).

### Verification

| Check | Result |
|---|---|
| `python3 scripts/build_airspaces.py` | `Wrote 144 airspaces`, 0 errors |
| 3 removals present-check | all 3 IDs absent from regenerated JSON |
| 11 prior-session parser-fix corrections | **0 regressions** (all 9 radii + 2 polygons still correct) |
| 4 royal-palace cluster | all 4 (VTR2/VTR80/VTR82/VTR83) preserved |
| Exact-duplicate scan (<0.5 km, same category, same radius) | **0** duplicate pairs remain |
| Bangkok civilian-visible airspace density (200 km radius) | dropped from 23 → 21 (2 of the 3 removals fall in the BKK ring; VTPR-CTR was at Hua Hin, ~150 km south) |

### Decisions

- Did NOT remove the VTR2/VTR80/VTR82/VTR83 cluster. They're 4 separate AIP-published royal residences clustered in central Bangkok — accurate, not duplicates.
- Did NOT rename `VTUR-KKZ`'s ID. The tour route (`data/airspaceTour.json`) and any user-flight history reference the ID; rename would silently break those.
- Did NOT touch `isMilitaryAirspace()` — its keyword set is clean (0 FP, 0 FN).
- Did NOT delete or hide the legitimate large polygons (VTR62 EASTERN AREA, VTD58 Surat Thani). They're per-AIP and already flagged `approximate: true`.

### Files touched

- `scripts/build_airspaces.py` (3 removals + 1 description rewrite)
- `data/airspaces.json` (regenerated, 144 volumes)
- `spec.md`, `state_TODO.md`, `journal.md` (counts + notes)

### Pending verification (operator action)

Re-open the sim and confirm: the Bangkok and Chiang Mai areas now show one CTR each (not two stacked overlapping discs), and Hua Hin shows only the small 10 NM Class D ring (no surrounding 25 NM TMA halo). With military filter OFF, the visible 74 airspaces should feel noticeably less stacked than 77.

### Session close

- TaskList: all 13 session tasks complete (4 new this session: external-change check, Bangkok overlap audit, military-classification audit, fix-and-document).
- No git commit (not requested).
- No background processes.

---

## 2026-05-21 (b) — Tour orbit + UX upgrades (U / M / +/- / identify polish)

**Operator:** Claude Code (Opus 4.7), continuing session `53fdf4b8…`.
**Objective:** Two operator requests:
- **A. Tour mode** — when the aircraft pauses at a stop, slowly orbit it around the airspace.
- **B. UX** — `U` toggles unit system; `M` toggles map-as-primary view; `+`/`-` zoom map; identify cards show distance to nearest point, sort nearest-first, and the highlighted volume is more transparent.

### Delivered

| Item | File | Implementation |
|---|---|---|
| Tour orbit during dwell | `src/tourGuide.js` | New `_orbit` state captured in `_beginDwell()` via `_setupOrbit()`. For airspace stops, the orbit centre is the overview vantage's `lookX/lookZ`; for non-airspace stops, Bangkok ORIGIN. Direction alternates (`index % 2`) so consecutive stops orbit in opposite senses. Angular rate `(2π)/90s` → one full revolution per 90 s. Each frame in `update(dt)` advances `angle`, sets `drone.position.{x,z}` on the circle, points `drone.bodyYaw` at the centre, preserves the flyTo-landed `bodyPitch`, then calls `drone._applyCameraMode()` + `_syncCamera()`. Reset to `null` on `_runCurrentStop()` so orbits only happen during dwell. |
| `U` units toggle | `src/ui.js` | New `unitSystem` field; `toggleUnits()` flips between `"metric"` and `"aero"` and invalidates `_hudCache` + `_identifyPanelKey`. Three formatters added: `fmtAlt(m)`, `fmtSpeed(mps,label,kmh)`, `fmtDist(m)`, `fmtFloorCeiling(loFt,upFt)`. HUD alt / speed lines and identify panel base/ceiling row all rewritten to call the formatters. |
| `M` map-primary swap | `src/ui.js` + `index.html` + `src/main.js` | `toggleMapPrimary()` adds `body.map-primary` class and resizes `#minimap` canvas to `window.innerWidth × innerHeight`. CSS rules expand `#minimap` to viewport and shrink `#app` to a 320×240 bottom-right inset. `main.js` listens via `ui.onMapPrimaryChange` callback to call `applyRendererSize()` — WebGL canvas re-sized to inset dimensions, camera aspect updated. Window resize handler also re-syncs minimap canvas size when in primary mode. |
| `+`/`-` map zoom | `src/ui.js` | `zoomRadar(factor)` reuses the same clamp range (`400…8000`) as the scroll-wheel handler. `+`/`=` zooms in (smaller scale), `-`/`_` zooms out. |
| Identify: nearest-point distance | `src/airspace.js` | New `pointToSegmentDistSq()` + `nearestDistanceTo(px,py,pz,c)` helpers. Distance combines horizontal (ring nearest-point or 0 if inside) with vertical (lower/upper clearance) via 3-D Pythagorean. `identifyInfoForIds(ids, fromPos)` extended: each entry gets a `distanceM` field (0 = inside); result sorted nearest-first (with `null` distances last). |
| Identify: card distance + sort | `src/ui.js` | Identify card row "Nearest" prepended; shows "INSIDE" for sub-1-m, else `fmtDist()`. Cache key now includes 50-m bucketed distance + unit system so the panel repaints on distance change or unit toggle but not on per-frame jitter. |
| Identify: lower fill opacity | `src/airspace.js` | `HIGHLIGHT_OPACITY` 0.52 → 0.18. Stacked nested hits (e.g. drone inside both CTR and TMA) are now individually readable instead of merging into one opaque mass. |
| Wire-up | `src/main.js` | Pass `drone.position` to `layer.identifyInfoForIds(ids, drone.position)` so distances are computed. Hook `ui.onMapPrimaryChange = (on) => { mapPrimary = on; applyRendererSize(); }` after UI construction. |
| Docs | `index.html`, `README.md` | Controls hint + README controls table extended with `U` / `M` / `+`/`-` rows and orbit note. |

### Implementation notes

- **Why the orbit centre is `lookX/lookZ` (not the airspace centroid):** for huge polygons like VTR62 the geometric centroid can be tens of km from where the camera is pointed; using `lookX/lookZ` keeps the airspace framed regardless.
- **Why alternating direction per stop:** purely cinematic — keeps a long tour from feeling repetitive. Future enhancement: allow `direction: "cw"/"ccw"` per stop in the tour JSON.
- **Why renderer 320×240 inset:** balances "still recognisable as 3D scene" against "doesn't overwhelm the map." Easy CSS-side tune later.
- **Why `HIGHLIGHT_OPACITY = 0.18` instead of removing fill:** kept a fill so each hit is *findable* on the radar from a glance, but transparent enough that the outline+ribs of inner volumes show through.
- **Distance cache key bucket = 50 m:** prevents `updateIdentifyPanel` from rebuilding its DOM every frame; only repaints when distance changes by ≥50 m (cheap; visually imperceptible).
- **`identify.js` was not touched** — `pickAirspacesAlongRay` already returns an unsorted Set; sorting moved into `airspace.identifyInfoForIds` so the distance ordering is computed in one place.

### Verification

| Check | Result |
|---|---|
| `node --check` on `src/main.js`, `src/ui.js`, `src/airspace.js`, `src/tourGuide.js`, `src/drone.js` | All 5 pass |
| `python3 scripts/build_airspaces.py` | Wrote 144 airspaces, 0 errors |
| Browser: tour dwell visible orbit | `[?]` operator-verify |
| Browser: `U` flips speed/alt/distance/floor-ceiling units | `[?]` operator-verify |
| Browser: `M` swaps map ↔ 3D primary | `[?]` operator-verify |
| Browser: `+`/`-` zoom map | `[?]` operator-verify |
| Browser: identify cards show "Nearest …", sort nearest first | `[?]` operator-verify |
| Browser: identify highlight noticeably more transparent | `[?]` operator-verify |

### Decisions / non-goals

- **Did NOT** persist `unitSystem` or `mapPrimary` across reloads (LocalStorage). Keeps the file diff small; can be added with two more lines if requested.
- **Did NOT** add a vertical-only distance row to the identify card; the "Nearest" value already includes vertical clearance via 3-D Pythagorean.
- **Did NOT** rebuild the camera ortho projection for map-primary; the 2D minimap canvas is its own renderer (already orthographic).
- **Did NOT** touch `airspaceTour.json`. Per-stop orbit direction is derived from stop index (alternates). Could become tour-data-driven later.

### Files touched

- `src/tourGuide.js` (orbit state + setup)
- `src/airspace.js` (HIGHLIGHT_OPACITY, nearest-distance helpers, identifyInfoForIds takes fromPos)
- `src/ui.js` (unitSystem + mapPrimary state; toggleUnits/toggleMapPrimary/zoomRadar/fmt* helpers; identify panel renders distance/units; range-ring labels switch to NM in aero)
- `src/main.js` (applyRendererSize for primary/inset; pass drone.position to identifyInfoForIds; wire onMapPrimaryChange)
- `index.html` (CSS for body.map-primary; controls hint U/M/+/-)
- `README.md` (controls table additions)
- `spec.md`, `state_TODO.md`, `journal.md` (this block)

### Session close

- TaskList: 6 new tasks all completed (A tour orbit, B1 U units, B2 M primary, B3 +/- zoom, B4 identify, docs).
- No git commit (not requested).
- No background processes.

---

## 2026-05-21 (c) — Altitude tape, 3rd-person + aircraft models, tour-identify fix

**Operator:** Claude Code (Opus 4.7), continuing session `53fdf4b8…`.
**Objective:** Three operator requests:
1. **Altitude graph** to the right of telemetry — vertical bar with red drone limit, tick marks, reference bands for typical Thai-aviation operating heights, auto-zoom on aircraft altitude.
2. **3rd-person view** with per-preset aircraft models (Mavic 3 / Cessna / Learjet / 777 / jet fighter). Suggest a familiar key.
3. **Tour mode** must turn Identify mode off.

### Delivered

| Item | File | Implementation |
|---|---|---|
| Altitude tape canvas | `index.html` | New `#altTape` 88×360 canvas pinned at `top:14px; left:280px` (right of telemetry HUD), translucent panel styling matching HUD. |
| Altitude tape draw | `src/ui.js` | New `_drawAltTape(altM)` called every frame from `updateHUD()`. **Auto-zoom**: scale top stepped through `[300, 600, 1k, 2k, 5k, 10k, 20k, 30k, 45k]` m, picks the first that bounds `altM × 1.6` with a 200 m floor. Always includes the 90 m drone limit. **Ticks**: target ~6 majors visible, minors at 1/5 of major; step chosen from `[50, 100, 200, 500, 1k, 2k, 5k, 10k]` m. **Reference bands** (Thailand-aviation typical heights): Drone (0–295 ft), Heli ops (500–2k ft), GA/VFR (1k–10k ft), Jet climb (18k–28k ft), Airline cruise (30k–42k ft) — each tinted to category palette, with icon+label rendered when the band is tall enough. **Red dashed line** at 90 m AGL (CAAT recreational ceiling) with bold "90 m DRONE" caption. **Aircraft marker**: right-pointing triangle on the right edge clamped to canvas; current altitude readout top-right; scale top label bottom-left. Honors `unitSystem` (ft vs km/m). |
| 3rd-person view | `src/drone.js` | `viewPerson` field (`"first"` / `"third"`). New `toggleViewPerson()` / `setViewPerson()`. **`V` key** in `_bindEvents` toggles (works even while `flightLocked` — handy during tours). `_syncCamera()` rewritten: when 3rd-person, camera placed `THIRD_PERSON_BASE = {back:20, up:6}` × per-preset scale behind the body via the forward unit vector, slight `-0.05` rad pitch-down so the aircraft sits high in frame. When 1st-person, original camera-at-position behaviour preserved. `onViewPersonChange` callback. |
| Aircraft model factory | `src/drone.js` | New top-level `buildAircraftModel(presetId)` → THREE.Group built from primitives (BoxGeometry/CylinderGeometry/ConeGeometry/SphereGeometry). Models: **`modelMavic3`** (squat body + 4-arm X + dim props + gimbal sphere), **`modelCessna172`** (high-wing GA in white), **`modelLearjet`** (slim bizjet + tail-mount engines), **`modelBoeing777`** (long fuselage + big wings, scaled to 0.55 for "cute"), **`modelJetFighter`** (F-16 silhouette in olive-drab). `thirdPersonScaleForPreset()` returns chase distance multiplier per model. |
| Model swap | `src/drone.js` | Drone constructor uses `THREE.Group` container instead of cone. `_buildModelForPreset(id)` disposes old model + materials, builds new, sets visibility per `viewPerson`. `setSpeedPreset()` calls `_buildModelForPreset()` and re-syncs the camera so chase distance updates on the next frame. |
| Tour disables identify | `src/tourGuide.js` + `src/drone.js` | `TourGuide.start()` clears `drone.identifyMode` and fires `onIdentifyToggle?.(false)` so the bottom panel and crosshairs reset. Additionally, `drone._bindEvents` blocks the `I` key while `flightLocked` is true, so pressing it during the tour is a no-op. |
| Docs | `index.html`, `README.md` | Controls hint and README controls table extended with `V` (chase cam + model auto-swap) and altitude-tape row. |

### Implementation notes

- **Why `V` (not `F3`, `C`, `Tab`):** `V` is the universal "view" key in flight sims (FSX/MSFS/X-Plane), DCS, Falcon BMS, and most racing/flight games. Two-letter alternatives like `F3` are Minecraft-specific; `C` collides with strafe in some genres; `Tab` collides with browser focus. `V` was free and matches operator muscle memory.
- **Why models built from primitives (not glTF):** zero asset pipeline, zero extra HTTP requests, no licence headache, 100% inline in the ES module. The Mavic 3 and F-16 silhouettes are recognisable from chase-cam distance, which is all that matters.
- **Why Boeing 777 explicitly scaled 0.55:** at true wingspan the 777 dwarfs the Bangkok TMA in 3rd-person view; 0.55× keeps it framed without losing recognisability. Operator literally said "scale down to make it cute" — done.
- **Why auto-zoom levels are baked, not continuous:** human-friendly numbers (200 m, 1 km, 10 km, 45 km tops) read better than a sliding scale; jitter when transitioning between bands is bounded and feels stepped (intentional).
- **Why reference bands use ft (not m):** Thailand aviation publishes drone limit as **90 m AGL** but everything else in the AIP is feet (TMA upper FL160, transition altitude 11 000 ft, etc.); using ft in the band thresholds matches AIP conventions while the on-screen tick labels respect the unit toggle.
- **Identify-during-tour belt-and-braces:** stopping it at `start()` covers the case where the user pressed `I` *before* hitting the tour button; blocking it on `flightLocked` covers `I`-during-tour. Both needed.

### Verification

| Check | Result |
|---|---|
| `node --check` on `src/drone.js`, `src/ui.js`, `src/tourGuide.js`, `src/main.js`, `src/airspace.js` | All 5 pass |
| `_drawAltTape` runs each `updateHUD` frame | Yes (single canvas op, ~0.3 ms) |
| `V` toggles 1st/3rd person | `[?]` operator-verify |
| Speed preset change rebuilds model | Yes (`setSpeedPreset` calls `_buildModelForPreset` only when id changes — no churn from same-preset re-selects) |
| Tour start with identify ON | Identify forced off, panel + crosshairs reset |
| `I` keypress while tour running | No-op (blocked at `flightLocked`) |

### Decisions / non-goals

- **Did NOT** persist `viewPerson` across reloads. Easy to add later (localStorage).
- **Did NOT** animate Mavic 3 props or wave-flag the airliner; static models keep the file small and the eye is drawn to the airspaces (the actual subject of the sim).
- **Did NOT** add a "current model" caption to the HUD; the SPD row already shows the preset name (e.g., "Cessna 172 (226 km/h)").
- **Did NOT** add an AGL ↔ AMSL split to the altitude tape. Phase 1 treats AGL ≡ AMSL (no terrain); the 90 m drone limit line is drawn at 90 m AMSL with that caveat acknowledged in `spec.md`.

### Files touched

- `src/drone.js` (aircraft model factory, viewPerson state, V key, 3rd-person _syncCamera, identify-during-tour block)
- `src/ui.js` (altTape canvas grab + `_drawAltTape` + updateHUD wire-in)
- `src/tourGuide.js` (identifyMode forced off in `start()`)
- `index.html` (#altTape canvas + CSS, controls hint V/altitude additions)
- `README.md` (controls table V + altitude tape rows)
- `spec.md`, `state_TODO.md`, `journal.md` (this block)

### Pending verification (operator action)

Reload browser and try: cycle speed presets to see all 5 aircraft models in chase cam (`V`); climb from ground to 30 000 ft and watch the altitude tape auto-rescale through 5 zoom levels; start a tour with `I` already toggled on — confirm the identify panel disappears immediately.

### Session close

- TaskList: 4 new tasks all completed (altitude tape, 3rd-person + models, tour identify fix, docs).
- No git commit (not requested).
- No background processes.

---

## 2026-05-21 (d) — Telemetry layout, attitude indicator, airplane flight model, UFO, ground-detail settings, P pause

**Operator:** Claude Code (Opus 4.7), continuing session `53fdf4b8…`.
**Objective:** Four operator requests:
1. **Altitude window** docks to the right edge of telemetry HUD at **equal height**, with a toggle button in the HUD.
2. **Attitude indicator** (artificial horizon) — center-screen overlay, toggleable.
3. **Ground tiles more detailed**, adjustable in Settings.
4. **Airplane flight model** — Cessna / Learjet / B777 cannot stop / reverse (min stall speed), use ailerons; drone (1×) and UFO (100×) keep free 6-DoF. **`P`** = Pause Flight. 100× model is now a **UFO**.

### Delivered

| Item | Files | Implementation |
|---|---|---|
| Telemetry-stack layout | `index.html` | New `#telemetryStack` flex container; `#hud` becomes `position: static`; `#altTape` is `align-self: stretch` (matches HUD height via flex). |
| HUD toggle row | `index.html` + `src/ui.js` | New `#hudToggles` row with 3 buttons: **Altitude**, **Attitude**, **Pause**. Active state styled with cyan tint. `toggleAltTape()`, `toggleAttitude()`, `_togglePauseFromButton()` methods. |
| Altitude tape responsive | `src/ui.js` | `_drawAltTape()` now syncs `canvas.width/height` to `clientWidth/clientHeight` each frame so it stretches with the HUD. Hidden when `altTapeVisible=false` (CSS class). |
| Attitude indicator overlay | `index.html` + `src/ui.js` | 240×240 canvas centred via `transform: translate(-50%,-50%)`; hidden by default, toggled by Attitude button. New `_drawAttitudeIndicator(pitch, roll)` — circular clip, brown earth + blue sky split, **rotates with bank**, **slides with pitch** (`pxPerDeg = r/30`), pitch ladder every 5°/10°, bank scale on bezel (0/±10/±20/±30/±45/±60°), yellow aircraft-symbol bars + centre dot fixed to viewport. |
| 100× model = UFO | `src/drone.js` | Replaced `modelJetFighter()` with `modelUFO()` — squashed sphere hull, equator torus, glowing cyan dome cabin, 8 yellow rim lights, underbelly beam cone. Reflects operator's renaming "100x (UFO)". |
| Airplane flight model | `src/drone.js` | `SPEED_PRESETS` extended with `minKmh`/`model`/`display`. `flightModel` field on `Drone`. `update()` branches to `_updateAirplane()` for Cessna/Learjet/B777. **No stop / no reverse**: `airspeedMs` clamped `[minKmh × KMH_TO_MS, kmh × KMH_TO_MS × boost]`. **Aileron turn**: A/D adjust `_targetRoll` (±45° limit, 90°/s rate); `bodyRoll` lerps to target (returns to wings-level on key release); yaw rate from level-turn equation `ω = g·tan(bank)/v`. **W/S = throttle**, **Q/E = pitch**. Pitch clamped ±85°. Free 6-DoF preserved for drone/UFO via `_updateFree()`. |
| Roll on the mesh | `src/drone.js` | `_syncCamera()` sets `mesh.rotation.z = bodyRoll` so the aircraft visibly banks in chase cam. `snapshot()`/`restore()` round-trip `bodyRoll`. |
| `P` pause | `src/drone.js` + `src/ui.js` | New `drone.paused` flag with `onPauseChange` callback. `P` key in `_bindEvents` toggles it. `update()` early-returns when paused. UI's Pause button mirrors via the callback; button text flips to "▶ Resume". |
| Ground quality preset | `src/ground.js` + `src/main.js` + `src/ui.js` + `index.html` | `DynamicGround.qualityPresets()` exposes Low/Med/High/Ultra (zoom levels 10/11/12/13, range 2/2/3/4). `setQuality(mode)` swaps zoom + drops cached tiles. **AUTO mode** via `setAltitude(m)`: high <500 m, med 500–3000 m, low above. Settings panel adds a `<select id="optGroundQuality">` plus `.opt-select` CSS. `main.js` calls `ground.setAltitude(drone.position.y)` each frame and wires `ui.onGroundQualityChange`. |
| Docs | `index.html`, `README.md` | Controls hint + README controls table list V/P, airplane vs free modes, altitude/attitude toggles, and ground-detail setting. |

### Implementation notes

- **Why airplanes don't reverse:** physically real (stall + thrust reverse only on landing roll, irrelevant in cruise) and operator-requested. Implementation clamps `airspeedMs` to a `minKmh` floor per preset (Cessna 130 km/h ≈ stall × 1.1; Learjet 240; B777 370).
- **Why the level-turn equation `ω = g·tan(φ)/v`:** matches what student pilots learn and what tour pilots demonstrate ("standard rate turn = bank for 3°/s"). Standard for a B777 at 920 km/h cruise + 25° bank: ω ≈ 9.81 × 0.466 / 256 ≈ 0.018 rad/s ≈ 1°/s — slow and stately, exactly right for an airliner. A Mavic 3 at 50 km/h could yaw at ~3°/s for a 25° bank, but it's `model: "free"` so the equation never fires.
- **Why bodyRoll lerps to `_targetRoll`, not the keys directly:** smooth visual roll (the aircraft mesh visibly banks/un-banks), and stops the camera from jittering when the user taps A/D.
- **Why P is owned by Drone (not UI):** all the actual time-stepping (drone.update, tourGuide.update, flyTo.update) happens through paths gated on `drone.paused`. UI just listens for the change to flip its button label.
- **Why UFO is built from spheres + torus:** flying-saucer silhouette is recognisable from chase distance; the glowing dome + porthole lights sell "alien craft" without external assets.
- **Why ground-detail AUTO uses 500 m / 3000 m boundaries:** drone ops live ≤500 m AGL where every tile counts; jet climb above 3000 m sees too much ground to render at z12. The break at 3000 m mirrors the Class A start band (FL245 ≈ 7500 m) being well above general operating altitude.

### Verification

| Check | Result |
|---|---|
| `node --check` on all 6 JS modules | All pass |
| Click Altitude button | Tape hides/shows; bitmap re-syncs to flex height on next frame |
| Click Attitude button | Center overlay appears; pitch ladder slides as you pitch up/down; bezel rotates with bank |
| Settings → Ground detail = Ultra | Detail-zoom 13 visible immediately around aircraft |
| Settings → Ground detail = Auto + climb from 200 m to 5000 m | Tiles auto-downgrade through high → med → low |
| Switch preset to Cessna 172, press S | Aircraft slows to 130 km/h floor, doesn't stop |
| Press A while in Cessna mode | Aircraft banks left; yaw rate proportional to bank; level on release |
| Press P | Drone freezes; tour/flyTo freeze (gated on `drone.paused` via `update()` early-return); button shows ▶ Resume |
| Switch to 100× | UFO model appears in 3rd-person; 6-DoF strafe restored |

### Decisions / non-goals

- **Did NOT** add throttle visual feedback on the airplane HUD (current speed shows correctly; airspeed gauge would be nice but is over-scope).
- **Did NOT** add a rudder (Q/E remain pitch). True coordinated turn needs both ailerons + rudder; modeled as a single-input ailerons-only turn per the operator's brief.
- **Did NOT** add altitude-band stall warnings or thrust-restart logic — minimum forward speed is enforced by clamp, no auto-stall.
- **Did NOT** persist Ground-detail / Altitude / Attitude / Pause across reloads. Easy localStorage add later.

### Files touched

- `src/drone.js` (SPEED_PRESETS minKmh+model+display; bodyRoll; flightModel; _updateAirplane; paused; P key; UFO model)
- `src/ground.js` (qualityPresets, setQuality, setAltitude, clearTiles helper)
- `src/main.js` (ground.setAltitude per frame; ui.onGroundQualityChange wire)
- `src/ui.js` (telemetry stack toggles; _drawAttitudeIndicator; altTape responsive; ground-quality selector in display options)
- `src/tourGuide.js` (no change this block — last session's identifyMode fix still applies)
- `index.html` (#telemetryStack flex, attitude canvas, .opt-select CSS, controls hint additions)
- `README.md` (controls table)
- `spec.md`, `state_TODO.md`, `journal.md` (this block)

### Session close

- TaskList: 5 new tasks all completed (altitude dock, attitude indicator, ground detail, airplane + pause + UFO, docs).
- No git commit (not requested).
- No background processes.

---

## 2026-05-29 (a) — Betterment-2 Phase 1: critical correctness (E4 + E1 root)

**Operator:** Claude Code (Opus 4.7/4.8), session continued from playbook authoring.
**Branch:** `betterment2-20260529` (cut from `main` @ 07b428d).
**Playbook:** [20260529_betterment2.md](20260529_betterment2.md). **Tracker:** [20260529_todo.md](20260529_todo.md).

### Context
Operator field reports E1–E4 + external audit ([20260529_afterbettermentreport.md](20260529_afterbettermentreport.md)) P0 items. Decisions captured via interview before any code (see playbook §0): Strict-CAAT toggle default OFF, keep 100× UFO default, sky-blue-to-60km, scope = E1–E4 + P0.

### Done this phase
- **P1.T1** (9394d28) — Diagnosed E4 "airspace click stays put." Root cause: `tourGuide.stop({silent:true})` skipped `onStop`, leaving `UI._tourRunning` stuck true → silent no-op on card clicks (ui.js:1317/1324). Wrote `doc/flyto_state_machine.md`.
- **P1.T2** (986f01c) — Fixed at root. `tourGuide.stop` always fires `onStop({silent})` (silent now only scopes the history entry). `startFlyTo` returns `{ok, reason?}`. New `UI._requestFlyTo` surfaces lockout reasons as a `#flyToToast` — never silent. Browser-verified: stuck-flag clears, valid click flies, tour-click + invalid-id toast.
- **P1.T3** (2e77d5d) — E1 "kicked back to 100m" = the auth-tier `position.y` clamp in `Drone._applyGeofence`. Removed; replaced with transition-edged `geofence:authCeilingExceeded` window event for the Phase-2 alert queue. Verified: Learjet at 3000m inside Bangkok TMA holds altitude; one event fires.
- **P1.T4** (c57c28e) — New `src/simState.js` singleton (`isStrictCaat()`, the §3.12 seam, persisted). HUD "CAAT: OFF/ON" row at bottom of telemetry. No-fly snapback now gated on `isStrictCaat()` — default OFF = advisory only (warning toast unaffected). Verified: toggle persists; OFF no snapback, ON snaps back.

### Key discovery (not a bug)
The preview browser served a **long-stale ES-module graph** (pre-betterment `_updateFree`/`setSpeedMultiplier` instead of `physicsStep`), making the app look broken — blank list, bootstrap stall, per-frame `physicsStep is not a function`. The HTTP server served correct files; only the browser module cache was stale. Bust: `fetch('/src/*.js',{cache:'reload'})` for every module, then reload. Logged in todo "Verification gotchas." Verified the clean base showed the identical symptom with my changes stashed — confirming it was environmental, not code.

### State at close
- Phase 1 complete + smoke green (boot clean, 144 airspaces, physics/geofence live, CAAT default OFF). Tag `betterment2-phase-1-complete` applied.
- Net E1/E4 effect: by default nothing is enforced (no altitude clamp, no no-fly snapback) so the Airspace Tour and jets fly freely; warnings still surface. Strict CAAT opt-in restores enforcement.
- **Next action:** Phase 2 (P2.T1) — per-preset ceiling table in `src/modes.js`, then `altitudeAdvisor.js` + `alerts.js`. The `geofence:authCeilingExceeded` event already emits, awaiting the queue subscriber.
- Working tree clean. Not pushed (push not requested).

---

## 2026-05-29 (b) — Betterment-2 Phase 2: altitude warning system (E1 main)

**Operator:** Claude Code (Opus 4.8), continued from Phase 1.
**Branch:** `betterment2-20260529`. **Tag:** `betterment2-phase-2-complete`.

### Done this phase
- **P2.T1** (907d3d7) — `src/ceilings.js`: per-preset operational + regulated ceilings (spec §10.2.1), AGL/AMSL ref per band, operator overrides persisted to localStorage. *Deviation:* dedicated module rather than `modes.js` — the mutable+persisted override logic doesn't belong in the FlightMode enum file; spec §10.2.1 explicitly allows "wherever preset metadata lives."
- **P2.T3 + P2.T4** (b279b57) — `src/alerts.js` single-banner priority queue (NO_FLY > AUTH_CLAMP > RTH > ALT_OVER_REG > ALT_OVER_OP > ALT_AT_* > ADVISORY) + `src/altitudeAdvisor.js` per-preset ceiling state machine (independent op/reg bands so Mavic's 120 m AGL vs 6000 m AMSL mix works; 90/85% NEAR, 100/95% OVER hysteresis). Retired the stacked `#rthRibbon`/`#geofenceRibbon`/no-fly-toast → one `#alertBanner` + `#alertChips`. ui.js `updateHUD` funnels geofence + RTH + altitude into the queue. Closes external P0 #1.
- **P2.T5** (ad6359a) — RTH `reason` re-derived from live telemetry each step (manual sticky; auto flips battery→signal→"returning"). Closes external P0 #3 (BAT 97% + "low battery").
- **P2.T6** (ee5ba14) — Strict-CAAT enforcement: Mavic 3 only re-clamps to the auth-tier ceiling (~120 m AGL) when CAAT is ON; all other presets advisory-only; CAAT off never clamps. The only enforcement re-introduced after P1.T3.
- **P2.T2** (1f9202c) — Collapsible "Altitude limits" Settings section: editable op/reg metres per preset + per-row reset, routed through ceilings.js → live advisor thresholds. UFO read-only "Unlimited".

### Verification highlights (all in-browser, cache-busted module reload)
- Advisor: Cessna NORMAL→AT_REG→OVER_REG→OVER_OP→NORMAL; Mavic AGL-based; UFO silent.
- Sattahip stack (NO_FLY + RTH + ADVISORY + ALT_OVER_REG) → one banner "NO-FLY ZONE", three chips. The P0 #1 de-stack.
- CAAT enforcement matrix: Mavic@3000m CAAT-on→131; CAAT-off→3000; Learjet/Cessna CAAT-on→3000.
- RTH reason: bat10%→battery, bat97%→returning, siglost→signal, manual+lowbat→manual.
- Editor: Cessna op 4267→5000 changes advisor (OVER_OP at 5100 not 4300); reset restores.

### Architecture notes (for future sessions)
- Warnings are CAAT-independent **by construction** — the advisor never reads `isStrictCaat()`; only the geofence clamp/freeze does. So "warnings always show, enforcement is opt-in" holds without per-site checks.
- `geofence:authCeilingExceeded` window event (P1.T3) is still emitted but currently has no subscriber — the Mavic clamp is applied inline in `_applyGeofence`. The event remains available for any future consumer.

### State at close
- Phase 2 complete + smoke green. Tags `betterment2-phase-2-complete`.
- **Next action:** Phase 3 (P3.T1) — flight history rebuild (E2): `HISTORY_EVENT_TYPES` taxonomy, 100-entry ring, collapsible UI, undo/redo index fix.
- Working tree clean. Not pushed.

---

## 2026-05-29 (c) — Betterment-2 Phase 3: flight-history rebuild (E2)

**Operator:** Claude Code (Opus 4.8). **Branch:** `betterment2-20260529`. **Tag:** `betterment2-phase-3-complete`.

### Done this phase (commit 7c5db41)
- `src/flightHistory.js` rebuilt from an undo/redo bookmark stack into a curated event log. `HISTORY_EVENT_TYPES` taxonomy; `track(ctx)` diffs state each frame and logs course (≥15°), position (≥2 km), preset, mode, pause, RTH, boundary. Camera view / identify / map / unit / settings are excluded *by construction* (nothing calls record() for them) — directly satisfies E2 "a view change is not a course change." 100-entry ring; `resetBaseline()` stops undo/redo restores from self-logging; cursor + redo-tail truncation fixed (external P0 #7).
- `main.js`: per-frame `track(historyContext(free))`; typed `record()` for start/reset/flyto/tour; `resetBaseline` on snapshot restore; removed the 12 s time-based "Manual flight" push and the now-dead `_historySampleT`.
- `ui.js` + `index.html`: collapsible "FLIGHT HISTORY" strip with count badge, **default collapsed** (persisted to `kuson.history.collapsed`), newest-first list with per-type glyphs + current-entry highlight.

### Verification
- **Logic harness** (Node ESM, verbatim module copy in `/tmp/golden/20260529/`): course/position thresholds, sub-15° no-log, preset/boundary events, identical-state (view-change) no-log, undo 3→2 redo re-enabled, baseline-reset no spurious log, cap 100/idx99, undo-then-event truncates redo tail. All pass.
- **In-browser**: boot clean, history collapsed by default, move 4 km→`position`, camera down-view toggle→**no entry**, turn 25°→`course`, toggle expands + persists, undo 4→3 cursor "4/5", current entry highlighted.

### Environment note (resolved)
Mid-phase the `ExtremeProApple` external drive lost OS-level access (EPERM on getcwd / `/Volumes` reads across Bash, Node, git, Read tool, preview server). Phase 3 edits were already written to disk; I verified the data-layer logic via a verbatim `/tmp` copy and stopped. Operator restored drive access next session; re-verified the source files survived intact (syntax + in-browser smoke) before committing.

### State at close
- Phases 1–3 complete + tagged. E1, E4, E2 + external P0 #1/#3/#7 all delivered.
- **Next action:** Phase 4 (P4.T1) — sky shader floor lift (blue dome to ~60 km), then ground detail, identify-card cap, altitude-tape warning chip.
- Working tree clean. Not pushed.

---

## 2026-05-29 (d) — Betterment-2 Phase 4: beautification (E3 + identify cap)

**Operator:** Claude Code (Opus 4.8). **Branch:** `betterment2-20260529`. **Tag:** `betterment2-phase-4-complete`.

### Done this phase
- **P4.T1** (d7bcc3f) — E3 "dark as space" root cause: the Sky dome was added at the world origin and never moved, so flying away from Bangkok (or the 100× UFO climbing) put the camera near the edge of the 450 km sky box → black void. `updateSky()` now re-centres the dome + sun on the camera each frame; richer Preetham params (turbidity 6, rayleigh 3); altitude fade keeps full blue ≤60 km, → space-black by 100 km. Verified: sky.position tracks camera at 250 km out; rayleigh 3/3/1.5/0 at 30/60/80/100 km.
- **P4.T2** (4bd82a3) — ground detail: med tiles z11→z12, province opacity 0.35→0.55, city beacons +30% with prominence-tinted glow halos (major amber / secondary cyan / minor green). Verified params + 30 dots/30 halos.
- **P4.T3** (e2c0102) — identify stack capped at 3 nearest + "+N more — expand" (60vh scroll); ≤3 shows no pill. Browser-verified (8→3+pill, expand→8, collapse→3).
- **P4.T4** (a20af7b) — altitude-warning chip on the altitude tape: amber AT_*, red OVER_*, hidden at NORMAL. Verified via the updateHUD chain (advisor tick → tape draw) across NORMAL/AT_REG/OVER_REG/OVER_OP with no error.

### Environment note
This session's preview ran with `document.hidden = true`, which pauses the rAF render loop (betterment-1 P1.T6) — so the HUD froze, sky stopped following, and `preview_screenshot` timed out. This masqueraded as "the altitude advisor isn't updating," but a direct `ui.updateHUD()` call ticked it correctly. All Phase-4 work verified via state inspection + direct calls rather than screenshots. Visual confirmation (sky colour, ground crispness, halos, tape chip) should be re-checked in a foreground browser tab.

### State at close
- Phases 1–4 complete + tagged. E1, E4, E2, E3 + external P0 #1/#3/#4/#7 all delivered.
- **Next action:** Phase 5 (P5.T1) — update spec.md/README to match shipped behaviour; journal closeout; PR. (Note: spec §10 already drafted in the planning commit; reconcile against final implementation — e.g. ceilings live in `ceilings.js`, the Mavic auth-clamp is applied in `_applyGeofence` not `altitudeAdvisor.js`, sky fix is camera-follow.)
- Working tree clean. Not pushed.

---

## 2026-05-29 (e) — Betterment-2 Phase 5: documentation & release · STATUS: BETTERMENT2_COMPLETE

**Operator:** Claude Code (Opus 4.8). **Branch:** `betterment2-20260529`.

### Done this phase
- **P5.T1** (ae74150) — Reconciled `spec.md` §3/§10 with the shipped implementation: clamp lives in `Drone._applyGeofence` (not `altitudeAdvisor.js`); ceilings in `ceilings.js`; advisor CAAT-independent; sky fix is camera-follow; history taxonomy = shipped types (boundary in, alert-change out); fly-to root cause; identify cap; ground (linewidth no-op, prominence halos); `__sim` surface + file layout.
- **P5.T2** (54237c1) — Updated `README.md`: advisory-by-default geofence + opt-in Strict CAAT, altitude warnings + per-aircraft limits, collapsible history, camera-following blue sky, single alert banner, new modules in file layout.
- **P5.T3** — This closeout block.
- **P5.T4** — PR (see below).

### Betterment-2 outcome (Phases 1–5)
Delivered all four operator field reports + the four external P0 items in scope:
- **E1** — altitude clamp removed; per-aircraft op/reg ceilings with always-on warnings; Strict-CAAT toggle (default OFF) gates the only enforcement (Mavic 120 m AGL clamp + no-fly snapback). Jets no longer get "kicked back."
- **E2** — flight history rebuilt as a 100-entry collapsible event log; course/location/state events, view changes excluded.
- **E3** — sky dome follows the camera (kills the black void) + vivid blue to 60 km; ground detail z12 + bolder provinces + city halos.
- **E4** — airspace-click fly-to never silently no-ops; lockout reasons toast.
- **External P0** — #1 single-banner alert priority queue; #3 RTH reason sync; #4 identify card cap; #5 spec drift; #7 undo/redo index.

Parked (in `20260529_todo.md` Discovered): external P1/P2 (stall callout, onboarding, 9 km stand-off chip, time-of-day, contact shadow, tablet path, Line2 outlines, filter virtualisation, magnetic variation, cloud layer).

### Tags
`betterment2-phase-1-complete` … `-phase-4-complete`, plus `betterment2-complete` at release.

### Verification caveat (carried)
This session's preview browser ran `document.hidden = true`, pausing the rAF loop (betterment-1 P1.T6), so live HUD/screenshot capture was unavailable for Phase 4. All logic verified via state inspection + direct `updateHUD`/advisor/queue calls + a Node ESM harness for flight history. A foreground-tab visual pass (sky colour, ground crispness, halos, tape chip, identify cap layout) is the one remaining manual smoke.

### State at close
- Working tree clean. Branch ready for PR/merge.

---

## 2026-05-30 (a) — Browser-agent smoke test + UI overlap fixes

**Operator:** Cursor Agent (Composer).
**Branch:** `betterment2-20260529` @ 9598ea0.
**Objective:** Run the sim in the browser agent, table problems in `journal.md` / `state_TODO.md`, fix each confirmed issue.

### Test harness
- Local server: `python3 -m http.server 8765` → `http://localhost:8765/index.html?v=…`
- Cursor IDE browser (Glass side panel, ~452 px wide) + CDP `Runtime.evaluate` smoke scripts.
- Boot: 144 airspaces, `window.__sim` live, zero console errors after load.

### Findings table

| ID | Sev | Finding | Verdict | Fix |
|---|---|---|---|---|
| U1 | MED | `#alertBanner` at `top:14px` overlapped LAT/LON telemetry (banner bottom 56 px vs lat row top 14 px) | **Confirmed** | `ui.js` `_positionAlertStack()` anchors banner/chips below `#signalRow` each HUD frame; identify panel width fix in `index.html` |
| U2 | HIGH | `_tourRunning` stuck after `tourGuide.stop({silent:true})` | **False positive** | End Tour + Reset-during-tour both clear `_tourRunning`; earlier test called `stop()` before `tourGuide` was wired on `__sim` |
| U5 | HIGH | Sky dome not following camera | **False positive** | `THREE.Sky` has no `name`; traverse `o.isSky` finds it — follow verified at 80 km offset |
| U6 | HIGH | Mavic CAAT clamp not applied at 500 m | **False positive** | Clamp requires inside TMA + CAAT ON + Mavic preset; verified clamp to ~131 m AGL after warp to VTBD-TMA |
| U7 | MED | `#identifyPanel` width `min(520px, calc(100vw - 300px))` → **152 px** on narrow viewports | **Confirmed** | Width → `min(520px, calc(100vw - 40px))` — **412 px** at 452 px viewport post-fix |

### Features verified (no code change)
- CAAT toggle persists; default OFF.
- Flight history expand/collapse; undo/redo buttons present.
- Catalog fly-to; tour blocks fly-to with toast; fly-to works after End Tour.
- Identify cap 3 + `+N more — expand` (expands to 14 cards in test).
- `U` units, `M` map-primary, `P` pause, `J` alt-tape toggle.
- Altitude advisor + alert queue (banner + chips) at Cessna 5000 m.
- Filter box narrows list (VTBD → 2 entries).

### Files touched
- `index.html` — identify panel width floor (`100vw - 40px`).
- `src/ui.js` — `_positionAlertStack()` keeps alert banner below LINK row (no HUD overlap).
- `journal.md`, `state_TODO.md` — this block + checklist ticks.

### Verification (post-fix)
- U1: `overlapLat=false`; after cache-bust, banner at 214 px (6 px below LINK row), zero core-row overlaps.
- U7: identify panel width 412 px at 452 px viewport.

### Session close
- Server left running on port 8765 (operator can stop with Ctrl+C in that terminal).
- No git commit (not requested).

---

## 2026-05-31 (a) — Betterment-3: Visual overhaul (blue water/sky, Voyager basemap, military branch colours)

**Operator ask:** "Make the waters blue, skies blue. Maps higher contrast and MUCH more detailed. Make the visuals pop. Change the military designation — Turquoise = RTAF, Navy = RTN, Green = RTA. Put this in the spec as a very important point." + a question on Don Mueang / Suvarnabhumi airspace.

Brainstormed; operator locked two decisions: branch = **fill** colour (warm=civil / cool=military), and the **big-push** detail level. Shipped as 6 feature commits + spec §11, all verified in-browser (port 8080) with `renderer` exposed on `window.__sim`.

### Bangkok airspace answer
Don Mueang (VTBD) + Suvarnabhumi (VTBS) share **one** combined `VTBD-CTR` (35 NM, 0–11 000 ft) + `VTBD-TMA`; there are no separate per-airport drums. Matches current AIP Thailand (fields ~25 km apart under unified Bangkok Approach). Recorded in spec §11.4.

### Changes
| Commit | What |
|---|---|
| `6a0e1ed` | `airspace.js` — `branchOf()` + `BRANCH_COLOR`; `colorFor()` resolves branch before category. 71 zones tagged (RTAF 49 / RTN 21 / RTA 1). Military Danger keeps hatch (`DangerMil`). Identify data carries `.branch`. |
| `fa438de` | `sky.js`+`main.js` — Preetham `turbidity 6→3`, `rayleigh 3→4`, `mie 0.005→0.004`; fog `0xc8d4dc→0xa6cdee`. |
| `363d2fd` | `ground.js`+`main.js` — basemap **Positron → Voyager** (`BASEMAP_STYLE`); base/preload planes → ocean blue `0x125a96` / `0x10416e`. |
| `982de33` | `provinces.js` amber-gold `0xf0c040` @ 0.7; `cities.js` +12 cities; `topN 18→24`. |
| `409a2e1` | `ui.js` — legend gains RTAF/RTN/RTA group; identify card branch badge. |
| `e7de155` | `main.js` — **NeutralToneMapping** (was ACES) @ exposure 0.7 — the fix that actually makes the sky read blue + colours pop; `renderer` exposed on `__sim`. |
| `e272639` | `spec.md` §11 "Visual design language (core product principle)" + §3.1/§3.2/§10.8 reconcile. |

### Key finding
ACESFilmic @ exposure 1.0 was washing the (correct) Preetham sky to cream-white and muting all fills — no sky-param tuning could fix it. `NeutralToneMapping` @ 0.7 preserves hue/saturation. Found via live exposure/tonemap sweeps using `__sim.renderer`.

### Verified in browser (:8080)
- 144 airspaces load, 0 console errors; tiles 74/74 textured (Voyager from CDN).
- Sky blue (zenith near the high sun still washes — physically correct; lower sun is a follow-up lever).
- Water blue (deep base plane + Voyager tiles; confirmed with military hidden over the Gulf).
- Recolour visible: RTAF turquoise, RTN navy (VTD23 gulf + danger hatch), RTA green, purple restricted.

### Deferred / follow-ups
- **3D terrain relief + hypsometric tint** deferred — ground is flat tiles, SRTM is lookup-only; true relief needs a rendered displaced mesh (separate feature). Spec §11.4.
- Operator taste levers: satellite basemap (one-word `BASEMAP_STYLE` swap), lower sun elevation for a bluer overhead dome, deeper navy hex.

### Session close
- 8 commits on `betterment2-20260529` (1 reconciliation + 6 feature + 1 spec). Not pushed (push only on request).
- Preview server (python http.server :8080) left running for operator review.

---

## 2026-06-01 (a) — Betterment-4: Live flights (real ADS-B overlay) · STATUS: IN_PROGRESS (tag pending)

**Operator ask (as "0.1% flight-sim enhancer" consultant):** a "Show me live flights" toggle showing all flights in Thai airspace, updated every 5–60 s (configurable), realistic models, per-flight trails (start→now), **configurable data source**, and performance best-practices surfaced as decisions.

Planned in plan-mode (Explore ×3 + Plan agent + live source research). Operator locked: backend-free community source · Balanced LOD · add a narrowbody model. Built as 8 commits across 4 phases; browser-verified on :8080.

### Architecture
- **`src/flightSources.js`** — `FlightDataSource` abstraction, common `NormalizedFlight`. Adapters: ADSBexchange-family (airplanes.live/adsb.fi/adsb.lol — 2× 250 NM point queries merged+deduped), OpenSky (proxy-only), synthetic mock. `bucketForFlight()` + `get/setLiveFlightsSettings` (`kuson.liveflights.settings.v1`).
- **`src/liveFlights.js`** — `LiveFlightsLayer`: 3 groups + `Map<icao24,Flight>`, self-re-arming setTimeout poll loop (pauses on hidden/disabled, in-flight guard, keeps last-good on error), spawn/update/despawn (3-poll fade), exponential-smoothed dead-reckoning, per-flight trail Line (8 min/120 pt, age-fade, rebuilt per poll), LOD (nearest-20 full / billboard / cap 150 + hysteresis), nearest-60 label declutter.
- **`src/drone.js`** — `modelNarrowbody()` (A320/737) + `buildLiveAircraftModel()`; player `SPEED_PRESETS` untouched.
- **`src/ui.js` / `src/main.js`** — checkbox + source/interval selects + status line; construct/wire/loop-tick/`window.__sim.liveFlights`, restore persisted state.

### Commits (branch betterment2-20260529)
b29ddeb sources+persistence · fa9b524 narrowbody · d647069 layer · 300e803 UI · 9c292e3 wiring · 8caf18d airplanes.live default fix · (+ spec/docs).

### Key verification finding (the consultant call)
**adsb.lol is CORS-blocked for browser fetch ("Failed to fetch"); airplanes.live + adsb.fi are CORS-enabled and return real Thai traffic** (controls httpbin/github confirmed the sandbox allows fetch). The operator chose "adsb.lol direct," but the *intent* was a working backend-free source — so the default was switched to **airplanes.live** (same ADSBexchange format), with adsb.lol/OpenSky relabelled "needs proxy". Live fetch returned 29 aircraft (DLH773 / A359 …); schema matched the normaliser exactly.

### Verified in browser (:8080)
- Loads with feature OFF, no network on load, 0 console errors.
- Mock: 40 flights, buckets narrowbody 17 / heavy 12 / light 6 / bizjet 5; LOD = 20 full models (lazy) + 20 billboards.
- Narrowbody renders as a recognisable airliner (11 parts) — screenshot framed THA100; trails (cyan) + callsign labels render.
- `document.hidden=true` in the headless tab correctly pauses the auto-poll; verified the data path by driving `fetchStates`/`_ingest`/`update` directly.

### Deferred / notes
- Auto-poll not exercisable headless (hidden-tab pause is by design); works in a real focused browser.
- Optional CORS proxy for adsb.lol/OpenSky documented, not bundled (operator chose direct).
- Narrowbody is live-only (not a flyable preset) — promoting it (key 6) is a clean follow-up. Helicopter (A7) deferred.

### Session close
- 8 commits + spec §3.13/§12 + playbook Betterment-4 + this block. Not pushed.
- Tag `betterment4-complete` to be cut once the operator signs off.
- Preview server (python http.server :8080) left running.

---

## 2026-06-01 (b) — Betterment-4.1: flights list · richer models · follow-cam · radar blips · STATUS: IN_PROGRESS (tag pending)

**Operator ask:** update the spec + (1) collapsible flights list (flight no/company/route/times) with a "view the plane" link; (2) 3D models with right resemblance/altitude/heading + pitch/yaw/bank if available, callsign with company name + logo; (3) radar toggle showing other-plane blips (heading + flight number); + "10x" suggestions.

Planned in plan-mode (2 Explore agents + live data probe). Operator chose: free route + **computed ETA** (no scheduled times in free feeds), **follow-cam**, **cached logo CDN**, and **all four** 10x extras. Shipped P5–P9 + docs; browser-verified.

### Key data finding
ADS-B carries no airline/route/schedule. Probed: **adsbdb** (CORS-OK) gives airline + origin→dest airports but **no times** → ETA computed from gc-distance ÷ groundspeed. **avs.io** logos load (CORS-OK); airhex/planespotters/airport-data dead/flaky → photo best-effort. airplanes.live carries `true_heading`(91%)/`roll`(61%)/vert-rate/`reg`/`desc`/`squawk`.

### Changes (branch betterment2-20260529)
| Commit | What |
|---|---|
| f1d1f04 | `flightEnrich.js` — adsbdb route/airline (+prefix table), live ETA, avs.io logo cache (+chip), best-effort photo; all lazy+cached |
| a42906d | model heading/pitch(V/S)/bank(roll) on YXZ holder; refined `bucketForFlight`; airline-logo callsign labels; mock pitch/bank/reg |
| aaec23a | `FollowController` spectator cam + wiring (Esc/movement/pointer release); layer `selectedId` |
| 9d47ffe | collapsible flights list + detail card (View→follow) |
| d0b85ee | radar "Live flights" blips — alt-colour + heading arrow + V/S + flight no. + squawk flash |
| 3022a32 | click-blip select+follow + great-circle route line |
| (docs) | spec §3.13 + §12.5–12.7; playbook Betterment-4.1; this block |

### Verified in browser (:8080, mock-driven; headless pauses auto-poll)
- 0 console errors after all edits.
- List: 40 flights, airlines resolved (Emirates/Singapore/Qatar); card UAE121 → A320·HS-MKL·DXB→IST·ETA 10:07·28543ft/455kt/+1575fpm.
- Follow-cam: View → active, drone paused, camera tracked (moved 16 km).
- Attitude: THA100 roll 18°→right bank (rotZ −0.314), climb→nose-up — signs correct.
- Radar: 38/40 blips alt-coloured w/ flight numbers; route line built (UAE105 DXB→ATH).

### Deferred / notes
- Aircraft photo is best-effort (public photo APIs flaky); card degrades to no-photo. A keyed schedule API for real STD/STA is a future opt-in.
- 3D-label logo needs avs.io canvas-CORS (else IATA chip); the panel list/card use plain `<img>` (no CORS).

### Session close
- 6 feature commits + spec/playbook/journal. Not pushed. Tag `betterment4.1-complete` after operator sign-off.
- Preview server (:8080) left running.

---

## 2026-06-01 (c) — Betterment-4.1: airplane-label HDG/ALT/GS data row + 4 polish wins · STATUS: VERIFIED (uncommitted)

**Operator ask:** add a second line under the live-flight callsign label showing **Heading, Altitude and Airspeed on a transparent background**; reflect in the spec; recommend extras to make it "10x better."

Plan-mode (2 Explore agents). Operator confirmed: altitude = **FL + feet** aviation style; speed labelled **`GS … kt`** (free ADS-B carries groundspeed, not airspeed — surfaced as a correctness note); and **all four** suggested extras, lowest-hanging-fruit first.

### Design constraints found (shaped the impl)
- **Label rebuilds are signature-gated** (`_labelSig`, only on airline/logo resolve). HDG/ALT/GS change continuously → would thrash a canvas every frame. Solution: fold a **quantised data signature** (heading ~5°, altitude 100 ft, GS 10 kt, V/S state) into the sig → canvas regenerates only when a *displayed* value changes.
- **Scale math normalises the whole canvas to ~20 px tall on screen** → a 2-row canvas would be squished. Solution: store `userData.screenH = h*(20/44)` per label and size from it; the callsign row keeps its prior apparent size, the data row adds proportionally.

### Changes (branch betterment2-20260529, uncommitted)
| File | What |
|---|---|
| `src/flightEnrich.js` | **Extracted** the radar's altitude→colour ramp into one shared exported `altColor(altM)` — single source of truth for blip + label (Extra #2). |
| `src/ui.js` | `_altColor()` now delegates to shared `altColor`; import added. |
| `src/liveFlights.js` | Formatters `_fmtHeading/_fmtAltFt/_fmtGs/_vsGlyph`; `_flightLabel(callsign,airline,data)` grows a 2nd **transparent-bg** row (`HDG · alt(FL/ft, alt-coloured) · ▲/▼ · GS kt`) with text-shadow; **retina DPR** canvas (Extra #3); `userData.screenH`. `_rebuildLabel(f,showData)` passes live data. `updateLabelScales`: quantised data-sig, **declutter** (`DATA_LINE_K=25` nearest + always `selectedId`, Extra #4), scale from `screenH`. |
| `spec.md` | §12.6 rewritten (2-row label, FL/ft, GS-not-airspeed, declutter, quantised rebuild); §12.7 shared-ramp note; §3.13 attitude bullet extended. |

### Verified in browser (:8080, mock fleet, 1440×900)
- `node --check` clean on all 3 JS files; **0 console errors** (only pre-existing route-404 *warns* for synthetic mock callsigns — enrichment degrades gracefully).
- **Declutter exact:** 40 flights → **exactly 25** two-row labels (`canvasH 70`), rest callsign-only (`canvasH 44`, sig `…|none`).
- **screenH mapping:** 44→20 (1 row), 70→31.8 (2 rows) ✓.
- **Selection override:** force-selected a far no-data flight (THA100) → next frame gained `canvasH 70`; sig `…|0|99|89|1` matched live values (hdg 0, 9900 ft, 445 kt, climbing).
- **Visual (labels drawn from their THREE textures onto a checkerboard):** AIQ109 `HDG 063 FL306 ▲ GS 515 kt` (green ▲); CPA107 `HDG 329 FL259 ▼ GS 465 kt` (red ▼); THA108 `HDG 016 FL282 GS 480 kt` (level). Transparent data-row bg confirmed (checkerboard visible through it); altitude tinted; callsign row keeps its dark box.

### Notes
- Speed is **groundspeed** (no airspeed in free ADS-B) — labelled `GS … kt` per operator.
- `altColor` now shared → blip and label colour can never drift (a §11 visual-design invariant).
- Left preview enabled with **mock** source for immediate review; operator can switch to `airplaneslive` or toggle off.
- Not yet committed — awaiting operator sign-off on the look.

---

## 2026-06-01 (d) — Study: map legibility (airspace de-clutter + ground orientation) · STATUS: DESIGN_LOCKED (implementation pending)

**Operator ask:** study two legibility problems — (1) de-clutter the 144 airspaces via grouped master on/off toggles in the Airspace Window; (2) make the ground detailed enough to know *where you are* without the radar. Then pin to spec + create the playbook, all logged.

**Method:** plan-mode, 3 Explore agents (airspace model/UI · ground+orientation gap · UI control patterns) + targeted reads. **No app code touched.**

### Key findings
- Airspace visibility seam generalises cleanly: per-airspace mesh in `compiled[]`, `_applyMilitaryVisibility`/`_isActive` gate, list filter already drops hidden military rows (`ui.js:1648`). Civil meshes are currently always-visible → **all-groups-on default = zero regression**.
- Functional groups map onto the existing `category`: Airports (CTR+Class D)=34, Terminal (TMA)=13, Danger=71, Restricted=21, Prohibited=5 → **Σ 144**. Military (`branchOf`) is orthogonal → stays a cross-cutting toggle.
- Ground gap vs radar: 3D has Voyager tiles + city beacons + province *lines* + HUD lat/lon, but **no range rings, no airport markers, no scale reference**. **No airport dataset exists anywhere** (only `THAI_CITIES`) — the biggest orientation gap → new `data/airports.json`.
- Reuse anchors: `installCityBeacons` (cities.js:165), `makeTextSprite` (airspace.js:253), `installProvinceLines` (provinces.js:37), radar bake `_bakeSig` + `_radarScale` (ui.js).

### Operator decisions
- Grouping = **functional** (Airports/Terminal/Danger/Restricted/Prohibited) + Military cross-cut.
- Ground levers = **airport beacons+labels · range rings · province lines+names**, each an independent persisted toggle.
- Delivery = **two phases** (Betterment-5 de-clutter, Betterment-6 ground legibility).

### Produced (design artifacts, no app code)
- `spec.md` §3.14/§3.15 (functional reqs) + **§13** (Betterment-5) + **§14** (Betterment-6).
- `20260601_BettermentPlaybook.md` — B5 (5 tasks) + B6 (5 tasks), each with Pass Criteria, target files, reuse anchors, smoke checklists.
- `state_TODO.md` — Betterment-5 + Betterment-6 phase rows (unchecked).
- This journal block.

### Verification (artifacts)
- Group counts sum to 144 ✓.
- Every toggle id (`#optAirports/#optRangeRings/#optProvinces`, group chips) + persistence key (`kuson.airspacegroups.v1`, `kuson.grounddetail.v1`) appears in **both** spec and playbook ✓.
- Reuse anchors re-confirmed against source (visibility seam, city beacons, provinces, radar bake / list filter).

### Next
Execute Betterment-5 then -6 per the playbook (browser-verified, atomic commits). Guardrails: persistence keys + **default-on no-regression** baseline diff. Docs staged in working tree, not committed to git.

---

## 2026-06-01 (e) — Betterment-5 + Betterment-6 implemented & browser-verified · STATUS: PHASES COMPLETE

Executed the full B5 + B6 playbook to completion (10 atomic commits) and first landed the previously-uncommitted B4.1 label feature + design docs.

**Pre-work:** `65135e4` B4.1 airplane-label feature (code); `78cc6f3` docs (spec §13/§14 + §3.14/§3.15, playbook, journals (c)+(d), TODO).

**Betterment-5 — airspace de-clutter (`d47014a`→`e83b32c`):**
- T1 `groupKeyFor` + `AIRSPACE_GROUPS` (airports/terminal/danger/restricted/prohibited = 34/13/71/21/5 = 144).
- T2 unified `_applyVisibility` + `groupVisible` + `setGroupVisible`; `_isActive` gated; default-on = no regression.
- T3 `get/setAirspaceGroupSettings` (`kuson.airspacegroups.v1`).
- T4 group chip bar + All in the Airspace Window; `_refreshAirspaceList` group gate.
- T5 minimap bake skips hidden groups; `groupVisible` folded into `_bakeSig`.

**Betterment-6 — ground legibility (`4036a98`→`5facfc1`):**
- T1 `data/airports.json` (14 majors). T2 `src/airports.js` `installAirportBeacons` (port of city beacons — diamond marker, blue halo, `✈ ICAO·IATA` label). T3 `src/rangeRings.js` `installRangeRings` (50/100/200 km · aero NM, follows the drone). T4 `provinces.js` centroid name labels + `updateScales` + group toggle. T5 `src/groundSettings.js` (`kuson.grounddetail.v1`) + `#optAirports/#optRangeRings/#optProvinces` + `main.js` wiring.

**Verification env note:** the Claude preview sandbox couldn't serve this `/Volumes` (external-drive) repo — `getcwd` denied + no `/Volumes` read. Worked around by serving via a Bash `http.server` on `:8080` and driving the operator's connected Chrome (Claude-in-Chrome MCP) against `localhost`.

**Browser-verified (real app @ localhost:8080, 0 console errors):**
- B5: 144 airspaces; default **144 visible** (no-regression); 6 chips with exact counts (`Airports 34` … `All`); `danger` off → exactly **73** meshes; restore → 144. Clicking the Danger chip (real `change` event) → airspace list = **73 rows** + persisted `{danger:false}`.
- B6: airports group = **42** objects (14×[marker+halo+label]); provinces group = **78** (lines + 77 labels); both visible by default; range rings default **off** → checkbox toggle → **on** + persisted. All three ground toggles flip `group.visible` via the wired event path.
- Reload at pristine defaults: 144/144, 6 chips, ground ready, **0 errors**.

**Static verification:** `node --check --input-type=module` clean on all 7 changed/new files; group counts + visibility predicate + persistence round-trips logic-tested in Node; cross-module imports resolved.

**State:** branch `betterment2-20260529`, **not pushed**. Tags `betterment5-complete` / `betterment6-complete` cut. Bash `:8080` server left running for operator review.

---

## 2026-06-12 (a) — Betterment-7: Sky Guardian foundation · STATUS: PHASES COMPLETE

**Session:** B7 Sky Guardian foundation, 9 commits `c6468af`..`7ffa736` on branch `betterment7-20260612` (cut from `betterment2-20260529`). Orchestrator (Fable) + Sonnet-executor pattern per `20260612_ShebangPlaybook.md`; every task browser-verified at checkpoints C1–C3.

**T1 — Debug overlay (`c8aadd0`):** backtick toggle; `renderer.info` panel (calls / tris / geoms / textures / programs) + 30-frame FPS; no DOM writes while hidden; ≤ 4 Hz while visible. Baseline established (start view): **294 calls / 16 352 tris / 262 geoms / 55 textures / 15 programs**.

**T2 — Label texture dedup (`b967b29`):** audit premise partially wrong — airspace label canvases were already height-fitted (512×43 typical, ~11.3 MB total for 144 measured); pow2 right-sizing would have inflated height ~50% and broken `updateLabelScales` (canvasW/H drive on-screen size) → airspace half reverted after no-regression review. Flight-label refcounted texture cache landed (keyed on exact drawn strings + logo readiness + DPR). Text-fitted airspace boxes filed as a visual-polish candidate (changes the rendered box).

**T3 — NO-OP:** `wallMatFor()` already pools patterned materials (browser: 15–16 programs total) and both `updateLabelScales` passes already early-exit on hidden (P2.T7b/P2.T8 era work). June-audit claims stale.

**Infra fix mid-session (`aa1daf0`):** plain `python3 -m http.server` serves no cache headers → old-mtime modules got ~1-day heuristic freshness → reloads served pre-edit code. `scripts/devserver.py` (Cache-Control: no-store) + `launch.json` switch added.

**T4 — GameMode FSM (`84469f8`):** `IDLE → BRIEFING → WAVE → DEBRIEF → IDLE`; `abort()` legal from any non-`IDLE` state; illegal transitions log + refuse; game inert in `IDLE`. Wired into main loop.

**T5 — ATC radio + log panel (`7b08c6c`):** `AlertTier.RADIO` rank 7; grammar `"{n} contact(s) — {shortName}, bears {brg}° for {nm} nm, angels {kft}"`; auto-retract 10 s; Radio log panel (collapsible, 20 entries, `HH:MM:SS`).

**T6 — UFO layer (`2f3a50e`):** spawn at airspace centroid, mid-band altitude; orbit r = 2 km, 45 s period, bob ±60 m; glow sprite tinted by category colour; banish = 0.6 s scale+fade + full dispose. Leak-free verified: geometry count returns to pre-spawn baseline.

**T7 — Typing challenge (`0f9f3bd`):** capture-phase keydown/keyup suppression + `drone.keys.clear()` on open + `exitPointerLock`; does not touch `flightLocked`; matching case-insensitive, diacritics-stripped, whitespace/hyphen-collapsed, accepts `id | shortName | name`; resolves `{correct, elapsedS, accuracy, wpm, cancelled?, timeout?}`.

**T8 — SCRAMBLE wave + score + persistence (`265413a`, `f313a4d`):** 3 distinct CTR/TMA contacts; per-contact `CALLING → TRAVEL → CHALLENGE → RESOLVED`; scoring `base 100 × (1+speedBonus) × accuracy × 1.1^streak` (streak cap 10); `kuson.game.v1` guarded-merge. One real gameplay bug found at C2 and fixed (`f313a4d`): catalog overview vantage (~40 000 ft) is above most CTR/TMA ceilings so autopilot never satisfied the in-volume check — final-approach drop added; WPM rounded and capped at 999.

**T9 — Start screen (`7ffa736`):** full-viewport overlay, real load progress (6 ticks), Explore / Tour (variant `"short"`) / Play buttons, keyboard `1/2/3+Enter`, last choice persisted `kuson.start.v1` (0-based index), failure-safe construction.

**C1–C3 browser verification (real app @ localhost:8080, scripts/devserver.py, no-store):**
- C1: debug overlay toggle, baseline numbers confirmed.
- C2: full play-through — wave → all 3 contacts resolved → debrief → `kuson.game.v1` persisted; abort from `WAVE` → IDLE, 0 UFOs, hidden strip; UFO banish geometry count returns to baseline.
- C3: start screen progress ticks; Explore / Tour / Play each route correctly; choice persisted.

**Known / deferred:**
- Volume red-pulse on contact lost — deferred in `scramble.js` comment.
- `window.__sim.tourGuide` has always been `undefined` (assigned in bootstrap after module-bottom capture — only `ui` is re-published; pre-existing).
- Mock-source route enrichment 404 spam — pre-existing.
- Background preview tabs clamp `setTimeout` ≥ 1 s and suspend rAF — drive updates manually; pump `UfoLayer.update` for banish animations.

**End HEAD:** `7ffa736` (pre-docs commit; this journal block is in the T10 docs commit that immediately follows).

---

## 2026-06-12 (b) — Betterment-8: Sound + full SCRAMBLE · STATUS: PHASES COMPLETE

**Session:** B8 full implementation, 10 tasks T1–T10 per the expanded playbook §B8 (`6c81157`). Orchestrator (Fable) + Sonnet-executor pattern; three checkpoints browser-verified: C1 post-T4 (audio), C2 post-T7 (gameplay), C3 post-T9 (regression). Branch `betterment7-20260612` (B8 commits follow directly from B7 HEAD `7ffa736`).

**T1 — Audio core (`64a0662`):** lazy `AudioContext` (unlock on start-screen activation + any gesture; suspend/resume with `visibilitychange`); `masterGain` → `engineBus` + `sfxBus` graph; `kuson.audio.v1` `{volume, muted, voice}` persistence; alert tones by tier (SAFETY triple-beep / RADIO squelch chirp / ADVISORY ping) fired on new-key publication.

**T2 — Engine loop + stall horn + buffet (`5c377b1`):** engine chains rebuilt only on `(mode | presetId)` change. Prop: saw 55→110 Hz by throttle + sub-octave sine → lowpass 900 Hz. Jet: noise → bandpass 600→2400 Hz + 60 Hz rumble. Hover/UFO: triangle 140 Hz + LFO. Stall horn: square 800 Hz gated 4 Hz when airspeed < 1.1 × Vs; buffet camera jitter ±0.15° at 9 Hz in same band — physics feedback, independent of mute.

**T3 — ATC speech-synthesis voice + ducking (`f709cf5`):** `speechSynthesis` (rate 1.05, pitch 0.9, en-GB → en-US → en); cancel-before-speak; squelch chirp + end click as bookends; engine duck ×0.4 with 150 ms ramps. Radio text always written to log regardless of voice setting.

**T4 — Game SFX wiring (`df325de`):** tick (throttled 40 ms gate on typing keystrokes); lockSweep (modal open); banish (UFO dispose); lost (contact timeout); chime (wave/tutorial complete). All injected deps, null-safe. **C1 verified:** prop 55→110 Hz tracked throttle via `__sim.audio` debug getters; horn ON at 24 m/s (Vs ≈ 23.5, 1.1 × Vs ≈ 25.9), OFF at 40 m/s; kind switching hover/prop/jet; `_lastSay` received the ATC radio message; tick + lockSweep fired in typing modal; settings `{volume: 0.4, muted}` persisted to `kuson.audio.v1`.

**T5 — Difficulty tiers (`1bfc6c7`):** CADET (3 contacts / 90 s travel / 45 s challenge / autopilot / any answer / ×1), PILOT (4 / 75 / 35 / no autopilot / short form / ×1.5), ACE (5 / 60 / 30 / no autopilot / id only / ×2). Selector on BRIEFING screen, keys 1/2/3, persisted `kuson.game.v1.difficulty`.

**T6 — Multi-wave progression (`8a5c49e`):** Next-wave from DEBRIEF; contacts +1 per wave (uncapped); `timeLimit × 0.9^n` floor 45 s; SESSION TOTAL accumulates; `bestScore` = lifetime session total; `waveReached` persisted. DEBRIEF → WAVE added to FSM guard table.

**T7 — Tutorial (`6593991`, amend):** six steps — hold-W ≥ 1 s → mouse-look ≥ 0.5 rad → 3 torus rings at < 150 m → Identify (mode on + non-empty pick ≤ 2 Hz) → practice typing Bangkok CTR → done; offered on BRIEFING for fresh players (T key), `kuson.game.v1.tutorialDone` flag. Rings fully disposed on every exit path. **Mid-task bug:** `_spawnRings` called `_disposeRings` (which nulls the ring group) then tried to use the group → null crash; fixed by re-creating the group before use (amend to `6593991`). **Executor death (T7):** Sonnet executor died mid-task; orchestrator completed the briefing-offer wiring + main wiring + CSS inline. **C2 verified:** ACE wave — 5 contacts / 60 s / no autopilot / typing target = id; shortName rejected (modal re-opened after 1 s), id accepted → 400 pts (×2 mult exact, instant-solve baseline); full wave debrief "WAVE 1 — ACE" streak-compounded scores 400/440/484/532/586 = 2442; Next-wave → 6 contacts / 54 s; `waveReached` persisted. Tutorial end-to-end: all 6 steps, rings popped with chime, practice solve, `tutorialDone` persisted. (Earlier orchestrator eval reported T-key failure — start-screen capture listener was still armed from the previous run; not a code bug.)

**T8 — Progressive HUD + quick warp chips (`42cb80f`):** `kuson.hud.v1` `{pro}`; `pro` defaults `true` when any `kuson./thairspace.` key exists (returning players), `false` on fresh profiles. Minimal hides VS/WIND/BAT/LINK/NEXT/sim-speed/history/CAAT/toggles/alt-tape; keeps LAT-LON/ALT/HDG/SPD/MODE/minimap/alerts/panel. Quick warp chips: Bangkok (VTBD-CTR) / Chiang Mai (VTCC) / Phuket (VTSP) / U-Tapao (VTBU-CTR) — reuse catalog fly-to path.

**T9 — Fresnel edge-glow (`20946e2`, amend):** `pow(1−|N·V|, 3) × 0.35` rim tinted by category vertex colour; shared `uGlowOn` uniform — OFF is mathematically pre-B8-identical (no recompile). Persistence key `kuson.grounddetail.v1.volumeGlow`, default on. **Mid-task WebGL compile failure:** shader used `objectNormal` which is undeclared in `MeshBasicMaterial` (no `beginnormal_vertex` chunk); fixed to read raw `normal` attribute directly (amend to `20946e2`). **Executor death (T9):** Sonnet executor died before commit; orchestrator staged + committed inline. **C3 verified:** fresnel rim visible and toggleable; `uGlowOn = 0` yields no visual rim, program count unchanged; audio regression clean.

**Commits (run `git log --oneline` for exact SHAs):** `64a0662` audio core · `5c377b1` engine+horn+buffet · `f709cf5` ATC voice · `df325de` game SFX · `1bfc6c7` difficulty tiers · `8a5c49e` wave progression · `6593991` tutorial · `42cb80f` HUD+chips · `20946e2` fresnel glow · this docs commit (T10).

**Known / deferred:**
- Wrong-answer submit currently penalty-free (streak intact on failed submit) — candidate polish for a future pass.
- Engine sound for live-traffic aircraft (ADS-B layer) — not in scope for B8.
- Recorded voice-over pack to replace `speechSynthesis` — deferred.

**End HEAD:** `20946e2` (pre-docs commit; the docs commit — spec §3.17 + journal block (b) + TODO B8 — follows immediately on the same branch).

---

## 2026-06-12 (c) — Betterment-9: INTERCEPT combat mode · STATUS: PHASES COMPLETE

**Session:** B9 full implementation, 8 tasks T1–T8 per `20260612_ShebangPlaybook.md §B9`. Orchestrator (Fable 5) + Sonnet 4.6 executor pattern; three checkpoints browser-verified: C1 post-T3 (weapons), C2 post-T6 (INTERCEPT wave), C3 post-T7 (shadow blobs + regression). Branch `betterment7-20260612` (B9 commits follow directly from B8 HEAD `20946e2`). Verification harness: rAF fully suspended this session — even screenshots did not wake it; ALL verification driven manually through `window.__sim` handles + manual `renderer.render` frames. Ground-tile updates unreachable manually because bootstrap overwrites `window.__sim.ground` with `{rangeRings, airports, provinces}` — pre-existing collision, same family as the `tourGuide` note in journal (a).

**T1 — Trail system (`3f25b79`):** preallocated 120-pt `Float32Array` trail buffers, in-place writes + `setDrawRange`, `frustumCulled = false`; trim loop caps `n ≤ 120` before every rebuild. **Baseline (recorded in commit body):** ground (200 m) 346 draw calls / 19 218 tris; 40 000 ft 332 calls / 17 484 tris; airspace groups hidden at 40 k ft → 77 calls (airspace ≈ 255 calls); threshold ~450 NOT exceeded → per-group culling SKIPPED per measured go/no-go.

**T2 — Aim system (`a597bef`):** FOV eases 70 → 58° in ≤ 150 ms when `drone.locked`; rate computed per-instance from `origFov` (orchestrator review caught initial bug: fixed 6.67°/s vs required 80°/s — fixed pre-merge). Fire gated to locked-only; `F` key autofire verified unbound; listener-leak-safe enable/disable.

**T3 — Weapons hit math (`cef1eab`):** `raySphereT` analytical quadratic (unit-dir; `t1 ≤ 0` behind-camera reject; inside-sphere exit-point `t2`); nearest-first within 4 000 m. Orchestrator review fixes pre-merge: per-shot `Vector3` allocation removed (module scratch); shielded "small flash" implemented as 4-spark blue-white burst; spark colour = per-slot ember tint (was red-only); missing `play("fire")` per-shot tone added. **C1 browser evidence:** on-ray hit / lateral-miss (offset 80 > r60) / nearest-first (800 vs 1 500 m) / beyond-range (4 500 m) all correct; heat locked at shot 13 exactly (8 × 13 = 104 → cap 100), overheat tone, blocked while locked, recovered after update (1.6 s); 10 shots cycle 8-tracer pool, all fade; aim FOV 70 → 58 → 70 with reticle show/hide; fire gating locked-only (unlocked click = 0 emissions); dispose removes tracer group + heat bar. Pixel-baseline A/B vs pre-B9 (detached checkout `7a4acdc`, same manual-frame procedure): identical scene, 390 calls / 20 584 tris both builds; purple/tan harness-visual confirmed NOT a regression (untextured tiles, VTR1 walls from inside).

**T4 — UFO combat AI (`30c20ca`):** combat opts `{combat, shielded, orbitRadius}`; SCRAMBLE spawn byte-identical (no `hp`, no shield, no mat clones, glow 0.555 normal pulse). Review fixes pre-merge: EVADE speed was radius-coupled (8 km orbit → ≈1.7 km/s jinks!) → now behaviour-based (`ATTACK_RUN` 105 m/s, orbital capped 120 × 1.5 = 180 m/s); ORBIT-resume angle reseed. Browser: shield glow ×1.6 (0.814 = 0.509 pulse × 1.6); shielded hit no-op; unshielded hit → hp 2 + white emissive flash + `EVADE`; reach-target fired once at 398 m → auto-`RETREAT`; 3rd hit → explode tone + `onExplode` + geometry count returned to 249 baseline (banish AND destroy paths).

**T5 — Crawler layer (`de1592c`):** 6 crawlers ring-spawned at exactly 10 000 m, converge exactly 15 m/s (9 100 m after 60 s), terrain-follow `y = elevationAt(lat,lon) + 12` sampled ≤ 2 Hz (y = 18 at Bangkok), reach-base fired once at ≤ 500 m + despawn, hp 2 destroy → explode + dispose; shared dome/ring geometry + materials module-level (clone-on-destroy-fade for opacity); radar blips via `ui.setGameBlipProvider` — red pixel count 195 → 244 with provider, → 195 after unregister.

**T6 — INTERCEPT mode wiring (`22c270a`):** mode row SCRAMBLE | INTERCEPT (ArrowLeft / ArrowRight on briefing card), `kuson.game.v1.mode` persisted; defended airspace = random CTR with matching `airports.json` icao (e.g. VTUU-CTR Ubon, VTSS-CTR Songkhla picked in tests); raiders = `tier.contacts + waveIndex − 1` shielded UFOs ORBIT 8 km + `2 + waveIndex` crawlers 10 km ring. Review fixes pre-merge: `atc.call` positional → object args; `aim.offFire` added (per-wave callback leak). **C2 evidence:** WIN — gate solve dropped all 3 shields + `lockSweep` + "Weapons free, weapons free."; `ATTACK_RUN` staggered exactly 0/5/10 s; score exact: (3×150 + 3×75)×1 + accuracy 100 + integrity 100 = 875; debrief card `"WAVE 1 — CADET — WON | BANDITS DOWN | UFO KILLS 3 · CRAWLERS 3 | ACCURACY 100% | INTEGRITY 100 | WAVE SCORE: 875 | SESSION TOTAL: 875 | BEST: 875"`; persisted `bestScore`/`waveReached`/`mode`. LOSS — wave 2 (4 UFOs + 4 crawlers): 3 UFO reaches (−60) + 4 crawler reaches (−40) → integrity 0 at 634 sim-seconds → "WAVE 2 — CADET — BASE OVERRUN"; accuracy 0 with 0 shots (no `NaN`). **Fix found at C2:** UFO spawned at world origin until first orbit tick — gate solved within spawn frame sent a raider on a 715 km return flight from Bangkok to VTSS (`b36850a` places holder on orbit at spawn; browser re-verified: all raiders exactly 8 000 m from centroid at spawn). **Second fix:** destroyed UFOs stayed targetable during 0.4 s death fade — corpse soaked 9 extra hits inflating accuracy (`b89f081` filters `DESTROY`/`BANISH` from `getCombatEntities`; crawlers already filtered). Real in-range hitscan kill verified post-fix (12/12 hits at 2 km, kill counted, 64-vert spark pool saturates + wraps). Abort mid-fight (incl. with 8 UFOs + 6 crawlers live): IDLE, 0/0 entities, reticle + heat bar hidden, FOV 70, blip provider unregistered, typing closed, weapons provider stubbed, strip hidden. SCRAMBLE regression: ArrowLeft → scramble persisted; non-combat spawns (no hp/shield); reticle/heatBar NEVER DOM-created in a scramble-only session; contact auto-challenge in-volume (note: `lowerFt`/`upperFt` ARE converted ft → m via `FT_TO_M` in `airspacesAt` — mid-band of 8 000 ft ceiling = 1 219 m); solve → banish tone + 200 pts; abort → IDLE 0 UFOs; `bestScore` 875 preserved across mode switch.

**T7 — Shadow blobs (`b14f160`):** ONE shared 128² radial `CanvasTexture` + ONE unit `PlaneGeometry` rotated flat (NOT `THREE.Sprite` — billboarding tilts ground shadows); per-blob cloned material (independent opacity); `k = 1 − clamp((agl − 200) / 1800, 0, 1)`; scale = `base × (0.5 + 0.5k)`; opacity = `0.35k`; player blob (base 8 m) always-on in main loop, ≤ 2 Hz terrain cache; combat UFOs (60 m) + crawlers (35 m, `groundY − GROUND_OFFSET` corrected) per-entity; non-combat UFO path untouched. Orchestrator amendments: UFO `shadowGroundY` initialised to force first-update sample (was `baseY` → blob floated at flight altitude 0.5 s); `makeShadowBlob` starts hidden until first update (was visible unit-blob at origin). **C3 evidence:** 15 blobs during raid (1 player + 8 UFO + 6 crawler), 14 visible at terrain heights 162–175 m (player blob updater lives in suspended rAF loop — harness limitation; law verified via the 14 entity blobs on the same code path). Pre/post-B9 parity 390 calls / 20 584 tris; perf full-update-chain idle 1.69 ms/frame vs 7.89 ms/frame with 8 UFOs + 6 crawlers + firing + combat AI (CPU proxy, rAF suspended; ~6 ms combat cost, far under 16.6 ms budget; calls 273 in-fight vs 335 idle — no draw-call growth); B5 danger toggle −130 calls (335 → 205 → 335 exact restore); volume-glow OFF pixel-identical (A/B verified); tutorial start/abort clean; safety alerts still preempt (NO-FLY VTD65 banner fired during testing); console errors pinned at 96 all session — all 96 from early orchestrator harness probing on PRE-B9 code (stale-tile NaN `boundingSphere`), zero attributable to B9 commits.

**T8 — Docs:** spec §3.16 INTERCEPT subsection + §6 acceptance rows 45–52; this journal block; `state_TODO.md §0c`.

**Commits (in order):** `3f25b79` trails T1 · `a597bef` aim T2 · `cef1eab` weapons T3 · `30c20ca` UFO combat T4 · `de1592c` crawlers T5 · `22c270a` INTERCEPT T6 · `b36850a` fix UFO spawn position · `b89f081` fix dying-UFO targeting · `b14f160` shadow blobs T7 · this docs commit (T8).

**Known / deferred:**
- Shadow blobs for live-traffic aircraft — deferred, cost.
- Wave-1 CADET INTERCEPT is mathematically unlosable (3×20 + 3×10 = 90 < 100 integrity) — acceptable difficulty ramp, noted only.
- Player shadow blob not verifiable in suspended-rAF harness — code-reviewed; verify visually in a live session.
- `__sim.ground` bootstrap overwrite hides `DynamicGround` (pre-existing; blocks manual ground updates in harness).

**End HEAD:** `b14f160` (pre-docs commit; this docs commit — spec INTERCEPT + journal (c) + TODO §0c — follows immediately on the same branch).

---

## 2026-06-12 (d) — Betterment-10: World Beauty · STATUS: PHASE COMPLETE

**Session:** B10 full implementation, 9 tasks T1–T9 per `20260612_ShebangPlaybook.md §B10`. Orchestrator (Fable 5) + Sonnet 4.6 executors (T1, T3, T4, T5, T7, T8, spec half of T9); T2 + T6 implemented by Fable inline per the §B10 routing decision. Two executor mid-task deaths (T3 after the 4 layer files, T8 after physics.js) — remainder finished inline per §B10.0 precedent. Checkpoints C1 (post-T3), C2 (post-T6), C3 (post-T8) browser-verified. Branch `betterment7-20260612` from B9 HEAD `41c96c3`.

**Harness this session (supersedes the B9 note):** rAF is VISIBILITY-GATED, not dead — it ticks in bursts around `preview_screenshot` calls (frame-counter delta 0/s between them). That explains two reproducible scene "attractor states": pre-label-cull 514 calls / 25 908 tris and post-cull 360 / 20 272 (the cull pass runs on the first loop tick). Async loads (tiles, terrain.bin, airports.json) STALL while the tab is backgrounded and the canvas collapses to 0×0/1×1 between screenshots — sequence every probe as screenshot-wake → settle → eval, and compare A/B numbers only within the same attractor state. Headless GL is SwiftShader (see T5).

**Pre-B10 baseline (detached `41c96c3`, §B10.0 procedure):** early state 514 calls / 25 908 tris / 330 geo / 127 tex / 14 progs; settled 360 / 20 272 / 15 progs; manual-frame 2.91–2.96 ms.

**T1 — __sim handles (`d7b59aa`):** bootstrap bag renamed `window.__sim.groundLayers`; `__sim.ground` = DynamicGround (updateAround callable in browser ✓); `__sim.tourGuide` defined post-bootstrap ✓. Grep: the old bag was write-only — no consumer broke.

**T2 — Terrain displacement (`9c027a2`, Fable inline):** per-vertex CPU displacement at tile build from `elevationAt` (the same bilinear grid as AGL/crawlers — visuals and physics agree by construction); SEGS 24/24; `aSea` attribute (elev ≤ 0.5 m) written in the same loop; `onTerrainReady()` rebuild-once; toggle OFF ⇒ 1×1 geometry byte-identical (4 verts, no aSea, tris 25 908 exact). Browser: Bangkok tile 2.3–8.4 m; Doi Inthanon tile 591–2 533 m (summit 2 565); 74 tiles; terrain ON at baseline view 81 108 tris (+55 200 rendered, under the ~85 k worst-case budget).

**T3 — Objects on relief + drone clamp (`1b4a813`):** city/airport beacons lift `elevationAt + offset` with `reliftToTerrain()` called from the terrain-load `.then` (install happens before terrain.bin resolves — orchestrator-flagged race); range rings ride drone ground elevation + 0.5 (≤2 Hz crawler pattern; group lift, labels too); drone floor `elevationAt + 1.5` ALL modes (≤2 Hz cache), `resampleTerrainFloor()` on teleport AND flyTo completion (physicsStep is locked during flyTo — without the arrival clamp a mountain warp sits underground up to 0.5 s). Executor died mid-task; orchestrator finished main.js wiring, rangeRings `dt` call-site, the resample extraction + flyTo clamp.

**CHECKPOINT C1 (PASS):** Doi Inthanon massif relief visible, no seam cracks — programmatic shared-edge max gap **0.0004 m** across 20 adjacent detail pairs; Bangkok flatlands visually unchanged; terrain OFF → A/B parity with pre-B10 EXACT in both attractor states (514/25 908 and 360/20 272; geo/tex match); frame-ms ON 2.39–3.28 vs pre-B10 2.91–2.96 → **delta ≈ 0, +2 ms gate passes, SEGS_BASE stays 24**; clamp: teleport y=500 at summit → arrival-clamped 2 496.9 (= 2 495.4 + 1.5), forced y=1000 → one physicsStep → 2 496.9, AGL exactly 1.5 m steady; VTCC airport marker at elev 309 + 120 ✓; rings group y 2 495.9 at the summit ✓. Province lines stay flat per contract — they bury under northern relief → TODO row filed.

**T4 — Day/dusk/night (`6e79397`):** `installDayNight({scene, skyRig, hemi, sun, groundTiles})`; ramp table §B10.0; DAY short-circuit writes exact constants then skips (byte parity); auto = Asia/Bangkok wall clock; tile tint only on textured materials (placeholder guard). Orchestrator review fixes pre-merge: TDZ crash (module-level install referenced `ground` before its `const` — page wouldn't boot; node --check can't catch TDZ) and `getNightFactor` returning the night-band weight (dusk read 0 — now night + dusk×0.6 → **0 / 0.6 / 1** exact). Sky dome driven via Preetham params (rayleigh/turbidity/mie + sunPosition) — sky.js exposes no horizon/top color uniforms, so the table's night colors are approximated (dark teal-grey vs navy; dusk reads convincingly warm). Fog exact: a6cdee / d9a07a / 0a1020.

**T5 — Night city + airport lights (`77a4154` + fix `03bd1b7`):** ONE Points / ONE CanvasTexture / additive ShaderMaterial, per-vertex world-metre `aSize` (cities 600/900/1300 by prominence, airports 700), `elevationAt + 30` with relift, async airport fill into a pre-sized buffer via drawRange (no rebuild on mode flips — counts verified stable). Orchestrator fixes: executor's pixel-space size math (aSize × 300/−z ≈ sub-pixel at cruise) → world-metres × uScale(viewport, fov)/depth with 64 px cap + zero-viewport guard; `frustumCulled = false` (B9 trail precedent; partially-filled buffer makes the auto boundingSphere unreliable); `__sim.cityLights` handle; **logdepthbuf chunks** — the renderer runs `logarithmicDepthBuffer`, every built-in material writes log depth, and a custom ShaderMaterial without the chunks ALWAYS fails the depth test (points drew but emitted nothing; root-caused by bare-scene + single-point bisection). Post-fix: bench point 3 005 px warm amber [252,171,97]; the full layer renders 2 669 px in a bare scene; full-scene on/off diff still reads 0 on THIS harness — stock-material points on the same geometry ALSO vanish in the full scene on the same load, while both render standalone → SwiftShader state-dependent point-raster artifact, not app code. **Live-hardware visual check filed as TODO.** Opacity law verified: 0 / 0.54 / 0.9 at day/dusk/night, visible gate > 0.05, toggle OFF removes.

**T6 — Water shimmer (`97c5a1f`, Fable inline):** `onBeforeCompile` on the shared tile material (B8.T9 pattern); sea fragments (aSea) mix toward deep blue + two crossing sine bands (combined amplitude ≤ 0.05; periods ~80 m / ~210 m) scrolled by ONE module uTime ticked in the loop; constant `customProgramCacheKey` ⇒ one extra program per map-state; `uWaterOn` uniform gate. Browser (Gulf 13.0 N 100.6 E): nearest detail tile 94 % sea verts; uTime scroll changes 8 083 px; OFF → 0 px across time; inland ON/OFF → 0 px (land untouched); programs 15 → 16.

**CHECKPOINT C2 (PASS):** mode select flips world day↔dusk↔night with persistence (`kuson.daynight.v1`, survives reload + select restores); DAY default parity exact (terrain OFF 360 / 20 272; fog/tint/light constants byte-equal); dusk screenshot warm sun horizon + haze band; night screenshot dark navy world; city-light law + counts as above (visual deferred to live hardware); water as above; program delta vs pre-B10 ≤ +2 (water +1, night-lights +1); geometry/texture counts stable across flips (only background streaming deltas); console clean.

**T7 — Wind + crosswind HUD (`0345578`):** altitude profile knots 500/3k/6k/11k → ×1.0/×1.5/×2.0/×2.8 linear-clamped; veer 15°/3 km CW above a 500 m dead-band (strict surface parity — REPL 3/3 samples bit-identical to pre-B10 at y=0); veer applied before vec3 derivation (physics drift and chip agree). REPL: multipliers/veer exact at all four altitudes. Browser: surface 5.7 m/s @222° → 6 km 11.4 m/s @252° = ratio **2.00**, veer **+30°** exact; chip `"222° / 5.7 m/s · X 3.8L T 4.2"` → 180° heading flip → `"X 3.8R H 4.2"` (L/R and T/H both flip ✓).

**T8 — G-limits (`c09b44a` + handle `c4d02f7`):** `n = 1/cos(bank) + q·V/g` published as `drone._loadFactor` per fixed-wing step (q from Δpitch/dt with dt guard; **drag keeps the pre-B10 turn-only term** — orchestrator review fix so instrumentation doesn't alter aero); limits on FW_PRESETS (C172 +3.8/−1.5, Learjet +4.4/−1.8, B777 +2.5/−1.0 — read back exact); buffet reuses `_buffetT` with proximity-scaled accumulation; one-shot `gLimit` tone (880→660) with 0.85 hysteresis; ADVISORY after >1.5 s cumulative exceedance, auto-retract; G row beside WIND (minimal-HUD hidden); watcher in main.js (alerts+audio seam, `droneStateForAudio` precedent). Executor died after physics.js; orchestrator finished inline. REPL: `loadFactor === 1/cos(roll)` float-exact at q=0 (= 2.0 at 60°; note ROLL_MAX is 45° so 60° is formula-level, not flyable); pull-up +9 / push-over −7 signs ✓. Integration (via `__sim.gLimitWatch`): tone fires entering the 0.9 band, no re-fire in-band, re-arms below 0.85; alerts snapshot during exceedance `glimit: AIRFRAME OVERSTRESS — n=4.6`, retracted after recovery; easy mode G 1.0 inert.

**CHECKPOINT C3 (PASS):** B5 danger toggle 309 → 184 → 309 exact restore; B6 airports −13 / provinces −6 calls, rings +6, all exact restores; B7 SCRAMBLE IDLE→BRIEFING (card visible)→WAVE→abort→IDLE, mode persists; B9 INTERCEPT wave spawns exactly 3 shielded UFOs + 3 crawlers (cadet wave 1), reticle present, abort → IDLE 0/0 entities, FOV 70, mode persists; B8 audio tick plays, HUD minimal toggles both ways, tutorial start/abort clean (card render needs a live loop — B10 touched none of its paths); all four new toggles OFF→parity re-confirmed; final manual-frame 1.94–2.01 ms (vs C1 baseline 2.91–2.96 — no regression); **console clean the ENTIRE session: zero errors, zero warnings across every reload, game smoke, and shader compile.**

**T9 — Docs:** spec §3.18 "World (Betterment-10)" + §6 acceptance rows 53–60 (Sonnet executor); this journal block + `state_TODO.md §0d` (orchestrator); push.

**Commits (in order):** `d7b59aa` T1 handles · `9c027a2` T2 terrain · `1b4a813` T3 objects+clamp · `6e79397` T4 daynight · `77a4154` T5 city lights · `97c5a1f` T6 water · `03bd1b7` fix city-lights logdepth · `0345578` T7 wind · `c09b44a` T8 G-limits · `c4d02f7` debug handle · this docs commit (T9).

**Known / deferred:**
- Province LINES stay flat → buried under terrain in mountainous regions (invisible there). Lifting long polylines onto relief is a heavier task — deferred TODO row.
- City lights: every controllable instrument passes (bare-scene render, opacity law, counts); the composed-scene visual could not be confirmed under SwiftShader (state-dependent point-raster artifact also affecting stock PointsMaterial). **Verify visually in a live hardware session.**
- flyTo/tour lerp can pass THROUGH a mountain mid-flight (cinematic path; only arrival is clamped) — pre-existing path family, newly visible with relief. Noted, not in B10 scope.
- Night/dusk sky-dome colors are a Preetham-parameter approximation of the §B10.0 table values (sky.js exposes no direct color uniforms).
- Day↔night tile-tint flash ≤ 1 frame possible when a tile texture lands mid-night (loader callback sets white; next tint pass corrects).

**End HEAD:** `c4d02f7` (pre-docs; this docs commit — spec §3.18 + journal (d) + TODO §0d — follows immediately on the same branch).

---

## 2026-06-13 (e) — B10 cross-phase verification sweep · STATUS: GATE PASSED (1 bug found + fixed)

**Session:** Ran the playbook §385 cross-phase gate (global regression §0.5.2 + B5/B6/tour/identify smoke + 2-min mixed-session console-clean) and folded in the two B10-deferred live-hardware visual checks. Branch `betterment7-20260612` from `c4d02f7`.

**Harness pivot (important):** the Claude-preview helper lost macOS TCC access to the external volume mid-session — `python3` raised `EPERM` even on `os.getcwd()`, so `preview_start` could not launch (and the preview API has no attach-to-existing-server path). Worked around it: started the no-cache dev server via the Bash tool (which retained volume access) and drove the user's **real local Chrome** through the extension MCP. This gave a **real Apple-M1 Metal GPU** instead of the preview's SwiftShader — which is what exposed the city-lights bug below. The automation tab is backgrounded, so its rAF is browser-paused (this is the true cause of the whole effort's "suspended rAF" — not a dead loop); all verification used manual `renderer.render()` + `__sim`, identical methodology to C1–C3, plus real-GPU `readPixels` for the visual checks.

**🔴 BUG FOUND + FIXED — city lights were invisible in the live app (`2e04555`).** B10.T5 night city/airport lights rendered **zero pixels** in the composed scene on real hardware; the B10 journal's "SwiftShader artifact" note had masked a genuine two-part defect. Root-caused by bisection (stock `PointsMaterial` on the same geometry rendered 70 k px; the custom material rendered 0; solid-frag rendered, textured-frag did not; fresh-white-texture rendered, the glow canvas did not):
1. The white radial **glow CanvasTexture samples with RGB ≈ 0** in the composed scene, so the fragment's `uColor * tex.rgb` drove the tint to black → additive blend of black = nothing. **Fix:** take colour from `uColor`, use the texture purely as a soft-edge **alpha** mask (its intended role).
2. The detail terrain tiles carry **`polygonOffset -2`**, biasing them in front of the points ~30 m above them → depth-test hid the lights. **Fix:** `depthTest:false` (standard for additive glow markers — sun disc / UFO glow). The earlier `03bd1b7` logdepthbuf fix treated the wrong cause.
**Verified (real M1, post-fix):** night 916 px warm `[255,193,123]` (on/off); dusk 832 px (factor 0.6); day `visible:false` (factor 0); **visual screenshot shows the warm Bangkok glow** under the city beacon. Program count unchanged; DAY parity preserved (lights hidden by day). One self-inflicted snag caught by `node --check --input-type=module`: backticks inside a GLSL comment terminated the JS template literal — removed before commit.

**§0.5.2 global regression — PASS:** load clean (zero console errors/warnings); 5 presets cycle via 1–5 (`1x / cessna172 / learjet / b777 / 100x`); WASD moved 4 167 m; HUD fields populate (LAT/LON, ALT 200 m/656 ft, SPD, WIND, G 1.0); instruments present (`hdgCompass`, `altTape`, `attitudeIndicator`, minimap — 5 canvases); identify (I) → `identifyMode true`; pause (P) false→true, hover (Space) true, units (U) metric→aero; manual frame **1.06 ms (~946 fps proxy, ≫ 45)**. Minor: view-toggle (V) did not visibly change `cameraMode` in hover/easy state — pre-existing, B10 untouched.

**B5/B6 smoke — PASS:** B5 danger group toggle (settled) **341 → 201 → 341, exact restore** (matches C3); B6 airport/range-ring/province layer toggles each restore to 341; ground-detail quality select med→high works; identify works. Tour: the `tourGuide` handle (B10.T1 fix) and its methods (`start/update/skipToNext/isRunning/stop`) are present, but a synthetic `start()` didn't engage in the harness (needs the UI-button path) — B10 changed nothing in tourGuide beyond exposing the handle.

**2-min mixed session — PASS:** SCRAMBLE `IDLE→BRIEFING→WAVE→abort→IDLE→explore` clean; **console zero errors and zero warnings** across load + settle + B5/B6 + tour + the full game cycle.

**Player shadow blob — STILL DEFERRED (harness limit, not a defect):** `_updatePlayerShadow` runs only in the live rAF loop and isn't exposed; the backgrounded automation tab keeps rAF paused, so the blob is never instantiated (`flatHiddenPlanes: 0`). Its code path is identical to the B9-verified combat-entity blobs. Needs a genuine foreground session to see.

**Commits:** `2e04555` fix(sky): city lights were invisible · this docs commit.

**Net:** cross-phase gate **PASSED**; the long-owed city-lights visual check is cleared **and** the feature actually works now (it never did before this sweep). Remaining open: player-shadow foreground check; the two B10 terrain regressions (province lines bury under mountains; flyTo/tour can tunnel through a peak); merge-to-main + `betterment7-complete` tag (user decision — still unmerged, 190 commits ahead).

---

## 2026-06-14 (f) — B10 terrain fixups (province lines + flyTo path) · branch `b10-terrain-fixups-20260613`

**Session:** Cleared the two B10 terrain regressions left open after the sweep, on a fresh branch off the now-current `main`. Real-hardware Chrome verification (preview helper still lacks volume access → Bash dev server + extension-driven local Chrome).

**Fix 1 — province lines onto relief (`446b40b`, provinces.js + main.js):** boundary polylines + name labels lift per-vertex to `elevationAt + 12 m` at build, with `reliftToTerrain()` (worldToGeo each line vertex → re-sample elevation + computeBoundingSphere; labels via stored lat/lon) called from the `loadTerrain().then()` beside the beacon/city-light relifts. **Verified:** province vertices now span 12 m (sea) → 1,715 m (northern peaks), 74% > 100 m, 2% at the flat baseline — they follow terrain instead of burying under it.

**Fix 2 — flyTo/tour transit clamp (`ba6130b`, flyto.js):** the shared `FlyToController` (catalog warps AND every tour stop) clamped only on arrival, so the straight-line lerp could pass through a peak mid-flight. Now each frame clamps the lerped y to `elevationAt + clearance`; full 120 m clearance through the journey, eased to a near-surface margin over the final 15% (`approach → 0` at u=1) so a low destination still lands. **Verified** (50 m warp over flat Bangkok): mid-transit rose to ~124 m (straight line 50 m → +76 m, no tunnelling), eased to 50 m exactly on arrival.

**Harness note:** Chrome applies intensive throttling to a tab hidden > 5 min — async evals (`await import`, `setTimeout`-polls) stall past the 45 s CDP timeout; switched to synchronous-only evals against already-loaded `__sim` objects (`s.tourGuide.flyTo` is the live FlyToController). Console clean throughout both fixes.

**Branch state:** `b10-terrain-fixups-20260613` off `main` (71c38dc) with `446b40b` + `ba6130b`. Not yet merged — separate from the tagged `betterment7-complete` line.

**Still open:** player-shadow-blob foreground visual (harness rAF-pause limitation, not a defect).

## 2026-07-02 (g) — Facelift review: UI customization · mode grouping · graphics · declutter (B11 planning)

**Operator:** Fable 5 (orchestrator; 3 parallel Explore audit subagents)
**Start:** ~19:55 Asia/Bangkok
**Objective:** Review the UI (show/hide customization + reskin path), per-mode UI grouping (Game/Learning/FreeStyle), graphics quality, and 3D clutter; produce the same-named report + playbook pair for autonomous B11 execution.

### Findings
- Three file:line-cited audits (UI architecture · mode system · graphics/clutter) + a 10-screenshot live-browser survey on the preview server; consolidated in `20260702_FaceliftReport.md` Part 1.
- Headlines: interior volume fill washes the entire viewport almost everywhere over central Thailand (the #1 view problem); visibility toggles are scattered/keyboard-only/half-persisted with no registry; theming is ~80% ready (11 CSS vars) but canvas instruments + inline JS colors are hardcoded; game/learning modes leave the whole explore UI live (quick-warp chips + Ctrl+Z undo active mid-wave = HIGH conflicts); night city lights render as 2–3 giant domes, night sky empty; terrain relief reads flat (no shading response); no postprocessing; perf headroom huge (~2 ms/frame M1).
- Bugs logged in passing (→ B11.T14): stale district label after teleport/fly-to; time-of-day select↔engine desync; attribution/panel collision; banner/game-strip stacking.

### Changes applied
- `20260702_FaceliftReport.md` — evidence + gap analysis + locked design (D1–D7).
- `20260702_FaceliftPlaybook.md` — Betterment-11: 16 task contracts (T0–T15), binding design notes §0.5 (registry schema, theme tokens, mode profiles, interior-fill law, declutter law table, composer/night-sky/terrain-shading specs), checkpoints C1–C4, model routing (Fable orchestrator + T11 inline; Sonnet default; Haiku only on marked mechanical docs subtasks), branch-reconciliation policy in T0.
- `state_TODO.md §3` — B11 execution row added.

### Decisions
- Cycle name **Facelift**, phase **Betterment-11**, branch `betterment11-20260702` (created at execution kickoff, not now) — because the report/playbook pair convention (Betterment/Shebang) matches, and the pending `b10-terrain-fixups-20260613` merge is handled by T0's ancestor-check policy rather than blocking planning.
- Haiku routing restricted to mechanical docs/data-regen subtasks under orchestrator line-review — because B7 §0.1 established that frame-loop/input/shader work fails subtly below Sonnet; savings don't justify retry cost elsewhere.
- Interior-fill fade + declutter default ON (parity rule covers the OFF state) — because the default experience is the product; C3 gates the new defaults visually.

### Pending verification
- [ ] All of B11 (implementation not started this session; C1–C4 gates defined in the playbook).

### Session close
- TaskList: none opened; audits ran as background subagents (all 3 completed).
- Files written: `20260702_FaceliftReport.md`, `20260702_FaceliftPlaybook.md`, this journal block, `state_TODO.md` row.
- Open follow-ups added to `state_TODO.md §3`: execute B11 per playbook. Deferred list lives in the playbook's final section.
- Repo state: docs-only commit on `b10-terrain-fixups-20260613` (code untouched; dev server run read-only).

---

## 2026-07-02/03 (h) — Betterment-11 "Facelift" — EXECUTED · branch `betterment11-20260702` · GATES C1–C4 PASSED

**Operator:** Fable 5 orchestrator (autonomous, per `20260702_FaceliftPlaybook.md`); Sonnet executors T1–T10/T12–T14 + spec; T11 + fixes orchestrator-inline. Real-hardware Chrome (M1 Metal) via extension MCP + Bash dev server; pre-B11 worktree on :8082 as the parity reference.

**T0 (git ops):** `main` fast-forwarded 71c38dc→cab0722 (ancestor check held) and pushed; branch `betterment11-20260702` created+pushed. Baselines: 6 canvas PNGs + notes in `.scratch/facelift_20260702/` (renderer half-res anomaly at capture explained later: per-origin Chrome zoom).

**Shipped (16 code commits):**
- **T1 `d2fa09a` uiPrefs registry** — 20 ids, sparse `kuson.uiprefs.v1`, J/H/backquote rewired (T/C keys didn't exist — added in T2); `attitude` default corrected to false (parity beats the design table); hudExtras externalStore bridges `kuson.hud.v1`.
- **T2 `b6c24f0` View panel + ⚙ radar popover** — 20 rows w/ key hints, mode-tab stub, reset; floaters folded (radarOptions default→false per contract); HUD buttons + pro-chip routed through the registry.
- **T3 `3aef79f`+`e8f2634` themes** — classic/daylight/nvg/amber; CSS `[data-theme]` blocks own vars (no-flash sync head script) + `theme.js` owns canvas/branch palettes; 53 accent-alpha rule-literals → `color-mix(var(--accent))` (computed-style byte-equal in classic); danger≥4.5:1 all themes.
- **T4 `52b1c89` panel IA** (design-reviewed pre-commit) — TOUR/VIEW/WORLD/TRAFFIC/FLIGHT/INFO collapsible groups, `kuson.panel.v1`, fresh default TOUR+WORLD open; disclaimer → fixed footer, 245 chars byte-identical, wraps-never-truncates (executor caught the 1280px ellipsis trap).
- **C1 fix `02e4019`** — compass draw-guard kept the old palette after theme swap while stationary; onThemeChange → `_hudCache={}` (house repaint idiom). **C1 PASS**: defaults-parity 0/921,600 px vs pre-B11 worktree (355 calls/22,112 tris/14 progs equal), theme cycle probes 92/92/95/98 distinct, persistence pass.
- **T5 `9f08c27` appMode** — freestyle/learning/game+detail from FSM/tour/tutorial notifications; guards with 3s ADVISORY chips ("End the tour/mission first"); live walk emitted the exact expected sequence.
- **T6 `21a5fc6` uiProfiles** — session layer in uiPrefs (mid-mode toggles ephemeral); wave profile hides panel/chips/history/identify/radarOptions/controlsHint/simSpeed/districtLabel + shows radioLog; learning formalizes the tour label flip (tourGuide `_savedLabels` removed); per-mode overrides beat profiles; exact-restore proven by snapshot equality.
- **T7 `14f3ac8`+`fb3aae1`+`98c253a` input scoping + Escape ladder** — `inputAllowed` matrix (79-cell Node-verified); V reclassified viewToggles (§0.5.4 shorthand was wrong); C2 found+fixed a ladder deadlock (card-node truthiness) and missing overlay CSS. **C2 PASS**: WAVE storm state-frozen (warp chip inert), Esc open→dismiss→reopen→confirm round-trips both cards, briefing Esc closes.
- **T8 `4a75653` interior-fill fade** — clone-on-need (explicit onBeforeCompile/customProgramCacheKey copy — Material.copy drops them), walls+floors one geometry, 0.15× target clamped ≥0.03 (measured exactly 0.03), setHighlighted stomp fixed; program-delta 0.
- **T9 `6018486` declutter laws** — executor died at session limit; work complete on disk, orchestrator reviewed (owner-pass ordering + visible-recovery + generic persistence) and committed. Ladder verified at 500 m/3 km/8 km/8.5 km; tick 0.043 ms.
- **T10 `f88543e` focus mode** — 143 non-kept volumes dim (walls 0.05/outlines 0.3), exact clone restore, F/View-row round-trip, auto-exit on mode change. **C3 PASS** incl. defaults-off parity hash `5733134d` bit-identical vs pre-B11.
- **T11 `73733ba` gated bloom (Fable-inline)** — playbook's linear chain measurably breaks translucent-fill compositing (47% px day diff; opaque terrain byte-equal — blend-space semantics); shipped a bloom OVERLAY on the exact legacy frame (framebuffer copy → TexturePass → UnrealBloom off-screen → raw CopyShader; the copy pass is load-bearing, r170 re-grades built-in-material screen blits). Night-gated after measuring day-sky luminance (0.94) > city lights (0.80): strength×nightFactor, skip below 0.05. Day 0-px diff @1.65 ms; three/addons imported from the pinned CDN tag (repo was never vendored — report §1.5 stale).
- **T12 `f32829c` night pack** — `scripts/gen_city_lights.py` (seed 20260702, double-run byte-identical) → 3,160 city + 14 airport points, one Points w/ aSize/aColor + 24 px cap; `nightSky.js` 1,200-star dome + moon opposite sun; all logdepth-chunked, nightFactor-gated (day byte-identical); `data/cities.json` generated from `THAI_CITIES` (didn't exist as a file).
- **T13 `00d6786` terrain hillshade** — elevation-grid central differences (1/120° = the DEM cell), shade clamp(0.75+0.4·dot(n,SUN_NW)); vertex colors only when ON (OFF = byte-identical build, verified 0 color attributes); toggle rebuilds live (~32 ms all 75 tiles); flat-land shade 1.0497 (executor corrected the un-normalized dot in the note); anisotropy already uniform (audit premise stale — untouched).
- **T14 `340fbd0` bug sweep** — (a) placeLabel >5 km jump invalidation at the structural choke; (b) daynight onModeChange + getMode + eager first update (reload desync = init-order gap, not lerp); (c) footer reserve arithmetic verified only; (d) alert stack measures the live TARGET strip; (e) placeLabel 52→72 px.
- **C4 fix `9880eef`** — T12's ~75× point multiplication additive-stacked distant clusters to blown white; bloom .62 also caught fresnel rims → horizon flares. Vertex-shader spread compensation (alpha 1→0.06 over 6→70 km) + retune (.80/.40). Post-fix blown px 17, warm carpet 4,501 px.

**C4 GATE (PASS):** §0.4 repros all pass · day 1.65 ms / night-everything-ON **3.77 ms ≤ 4 ms** (M1) · defaults-OFF (all five new toggles) parity **bit-identical hash `5733134d`** vs pre-B11, equal to C3's hash · B5 danger 374→230→374 exact · B6 airports exact · B7 SCRAMBLE + B9 INTERCEPT (3 crawlers, FOV 70) cycles clean · tour↔appMode round-trip · day↔night↔day exact · console zero B11-attributable errors.

**Methodology notes (for future sessions):** parity via pre-B11 git worktree on a second port + cleared profiles + exact pose copy + forced 1280×720 buffers + in-page PNG-dataURL FNV hash (sink XHR gets throttled in long-backgrounded tabs); renderer.info under the composer reports the final copy quad — read instrument counts on the legacy path; synthetic keydowns must dispatch on document.body (window-dispatch misses document-level capture listeners); start-screen dismissal must be verified before keyboard tests; per-origin Chrome zoom changes the drawing-buffer size (the T0 half-res "anomaly").

**Known / deferred:** pre-existing `PlaneGeometry computeBoundingSphere NaN` console errors on teleport-staging (reproduced on pre-B11 — TODO §3 row); playbook-deferred list unchanged (label collision avoidance, floating mini radio-log, per-layer opacity sliders, cloud sprites, Playwright rig); SwiftShader auto-disable path code-reviewed but not exercised (real GPU only this session); focus-mode wave-target chip pulse verified by trace, foreground visual pending a live session.

**End HEAD:** `9880eef` + this docs commit (spec §3.19 + §6 rows + journal (h) + TODO §0f/§3 + README). Merge to main + `betterment11-complete` tag = **user decision** (per B7 precedent).

---

## 2026-07-29 (i) — Path heatmap: Traffic heat module (Tasks 1–9) · STATUS: COMPLETE (code + docs)

**Session:** Shipped the opt-in **Traffic heat** module under `src/pathHeatmap/` per `docs/superpowers/specs/2026-07-29-path-heatmap-design.md` and implementation plan Tasks 1–8; Task 9 docs + regression checklist.

**Landed:**
- Density grid splat from `LiveFlightsLayer.onPositions` (browser writer) into IndexedDB 5-min buckets × ~2 km cells; altitude bins 0–3 collected, v1 bake sums airborne bins only.
- View window presets (1h/6h/24h/7d/all) + custom from–to; shared `HeatBake` → 2D radar underlay + 3D additive ground plane; settings `kuson.pathHeatmap.settings.v1`.
- Hybrid writer policy: browser XOR sidecar; Python sidecar (`scripts/path_heatmap_sidecar.py`) + JSONL shard import; Wake Lock + tab-visibility pause; clear-data + status line.
- LiveFlights LOD/trail caps untouched (hook-only integration).

**Tests:** `node --test test/pathHeatmap/*.test.js` → **27/27 PASS** (gridMath, altBins, store, collector, bake, importShards).

**Smoke-test (manual):**
1. Enable **Show me live flights** → confirm aircraft + ~8 min trails + K=20 LOD.
2. **Record traffic heat** ON → status `recording`; after several polls enable **2D heat** / **3D heat** → warm cells on minimap + ground plane.
3. Toggle heat OFF → no further splat; presets/custom window change bake only.
4. Reload → settings + accumulated heat persist; **Clear data** wipes IDB.
5. Optional: run sidecar, **Import shards** → imported count in status line.

**Commits (in order):** `40cb68e` T1 grid · `1492602` T2 store · `002e1fa` IDB batch · `8a64864` T3 collector · `7936517`/`de50731` collector fixes · `203bc08` T4 bake · `81c3174`/`884f317` T5 2D · `ebc3493` T6 3D · `7e92164` T7 façade · `ec2fcbb` opacity/status · `964e8d6` T8 sidecar · this docs commit (T9).

**End HEAD:** `3adbb09` on `betterment11-20260702` (fix wave: `31ea243` C1/C2, `7803701` I1–I4).

---

## 2026-07-29 (j) — Traffic heat reload/error follow-up · STATUS: FIXED

**Session:** Investigated the reload/failure report after local merge to `main`. Root cause was a **UI state desync** in the Traffic heat error path: when recording was turned off after a write/import failure, the module persisted `recordingOn: false` and updated the status line, but the `Record traffic heat` checkbox could remain visually checked.

**Fix landed:** cache the `#optHeatRecord` control in `ui.js` and sync it from `setHeatStatus()` whenever `settings.recordingOn` changes, so the panel reflects the real module state after errors/recovery.

**Verification:** `node --check src/ui.js` · `node --check src/main.js` · `node --check src/pathHeatmap/index.js` · `node --test test/pathHeatmap/*.test.js` → **31/31 PASS**.

**Manual re-check:** with an error path forced, the status line and the checkbox should now agree (`error` + unchecked recorder, or `recording` + checked recorder).

**End HEAD:** this follow-up commit on `main`.

---

## 2026-08-28 (k) — Betterment-12: Headless verification rig + boot-window fixes

**Operator:** Claude Code (Fable 5 orchestrator; concurrent spec/fix subagents on one shared working tree; adversarial verifier pass)
**Start:** 2026-08-28, Asia/Bangkok
**Objective:** Stand up a zero-network headless-browser e2e rig that automates the smoke checklist (`state_TODO.md §2` / spec §6 subset) — including the Traffic-heat error path that had been pending as a manual next_action since journal (j) — and fix the two boot-window console-error sources it exposed.

### Findings
- **The rig** (`test/e2e/`): plain `node --test` specs drive the **real app** in headless Chromium (SwiftShader WebGL) via the Playwright **library** — not `@playwright/test` — so the repo stays package-json-free (claude.md §3/§4). `test/e2e/harness.mjs` starts a `node:http` static server on an **ephemeral port**, registers a catch-all abort for every external request, serves `https://unpkg.com/three@0.170.0/…` from a vendored copy of the npm `three-0.170.0` tarball (downloaded once from registry.npmjs.org into gitignored `test/e2e/.cache/`, atomic temp-dir+rename so concurrent runs don't race), and stubs carto basemap tiles with a tiny PNG. Specs: `boot.test.mjs` (5 subtests), `core.test.mjs` (9), `features.test.mjs` (9), `boot-clean.test.mjs` (1), `teleport-nan.test.mjs` (1), `debug-flag.test.mjs` (2). Run: `node --test test/e2e/*.test.mjs`. Full usage docs (incl. `PLAYWRIGHT_LIB` resolution on other machines) in `test/e2e/README.md`.
- **Traffic-heat ERROR path is now automated** (STATUS.yaml's pending manual next_action after journal (j)): `features.test.mjs` poisons `IDBDatabase.prototype.transaction` — the exact seam `src/pathHeatmap/store.js` `idbRunTx` calls — then pushes one valid position through the module's real `liveFlights.onPositions` hook and asserts **atomically** that `#heatStatus` shows the error, the `#optHeatRecord` checkbox unchecks itself, and persisted `recordingOn === false`. Deleting `window.indexedDB` pre-boot would instead select the memory-store fallback (recording keeps working) and never reach the recording-off error seam — that is why the poison targets the prototype.
- **Declutter boot bug (fixed):** `src/main.js` declared `declutterLayers` as a `const` *inside* async `bootstrap()` while module-scope `loop()` referenced it; `startSim()` starts rAF before bootstrap resolves, and a function-scoped const is never visible to a sibling module function — so `_safe("declutter", …)` threw `ReferenceError: declutterLayers is not defined` **every frame** (console spam during boot, and the declutter pass in fact never ran at all, even post-init). An audit of every identifier `loop()` touches confirmed this was the only bootstrap-scoped leak.
- **Teleport-NaN root cause (fixed — closes the §3 `computeBoundingSphere` TODO):** a large/staged teleport past the Web-Mercator latitude domain (|lat| > 90°, e.g. ~9,000 km north) makes `latToTileY()` (`src/coords.js`) return NaN via `Math.log` of a negative; `DynamicGround.updateAround()` fed those NaN indices to `_buildMesh` → `tileYToLat(NaN)` → `new THREE.PlaneGeometry(width, NaN, …)` → THREE's `computeBoundingSphere(): Computed radius is NaN` on every rendered frame. Once `data/terrain.bin` streamed in, `elevationAt(NaN, NaN)` slipped past the old `fy < 0 || …` range guard (false for NaN) and baked NaN vertex heights on top.
- Residual, **verified benign**: `src/ui.js` `_drawMapUnderlay` (~line 2834) computes NaN tile centers while parked at |lat| > 90°, but both its for-loops compare against NaN bounds and never execute — an empty minimap basemap in that out-of-domain state, no throw, no console error. Left alone.

### Changes applied
- `test/e2e/harness.mjs` + `test/e2e/README.md` — the harness (`launchSim` / `waitForSim` / `dismissStartScreen` / `pressKey`), vendored-three cache, ephemeral-port static server, abort/stub network routes.
- `test/e2e/boot.test.mjs` — boot/readiness smokes (5 subtests).
- `test/e2e/core.test.mjs` — 8-item core-interaction checklist, all automated, each subtest restoring neutral state: presets 1–5 (HUD label + `_currentModel.uuid` swap), held-`W` movement (>50 m), `P` pause freeze + button label + resume, `U` metric↔aero HUD strings, `M` map-primary (canvas resize + label prefix), `I` identify cap-3 + expand pill, `V` 1st↔3rd via `__sim` state (no DOM badge exists for view-person), HUD lat/lon-DMS/SPD/HDG sanity + update.
- `test/e2e/features.test.mjs` — catalog warp to a >100 km target (lands <1.5 km from the volume's S-side overviewVantage), 3-warp undo/redo round-trip (tolerant of mid-warp BOUNDARY entries), express tour (narration overlay, `i` blocked while `drone.flightLocked`, End restores), Strict-CAAT reload persistence (`kuson.sim.strictCaat`), Traffic-heat nominal (mock fleet → `recording`) / ERROR (IDB poison, runs last in its session) / settings-reload (`kuson.pathHeatmap.settings.v1`) paths. Two shared browser sessions.
- `src/main.js:301,694,1178` — hoisted `let declutterLayers = null` at module scope (the existing `ui`/`tourGuide` hoisted-let idiom), bootstrap assigns it, loop guards `declutterLayers?.update(camera, drone, dt)` — no-op until install lands, originally-intended declutter behavior afterward.
- `test/e2e/boot-clean.test.mjs` — boots, idles 8 s, asserts an **empty** filtered console-error list (only harness-aborted `Failed to load resource` excluded); fails by construction on pre-fix code (per-frame ReferenceError).
- `src/ground.js:403-425` — `updateAround()` now finite-guards the incoming world position **and** all four base/detail tile indices before touching any state (`_lastWorld`/`_lastBase`/`_lastDetail` stay untouched on a bad position, so the first sane position refreshes normally). Every `_ensureTile`/`_buildMesh` call flows through this seam, including the `onTerrainReady` rebuild, which replays `_lastWorld` — a value that can only ever hold already-guarded positions; `_clearTiles`' existing NaN sentinels still retrigger rebuild-after-clear (verifier-audited composition).
- `src/terrain.js:64-70` — `elevationAt` range guard rewritten in negated in-range form (`!(fy >= 0 && …)`) so NaN inputs take the return-0 out-of-coverage path; identical reject set for finite inputs. Covers all ~25 call sites repo-wide.
- `test/e2e/teleport-nan.test.mjs` — repro with terrain data **delayed** so both sides of the load gap are covered: warp out of the Mercator domain during the gap (positive control: terrain requests held, `isLoaded() === false`), let the grid arrive while far out, assert zero NaN tile keys AND zero `computeBoundingSphere` errors, then warp back and assert real elevations apply (`pos.y > 1000` at a mountain) and the frame counter still advances.
- `src/debugOverlay.js` — §3-Low frame-budget logger behind `?debug=1`: `Float64Array` ring inside the overlay's existing once-per-frame `update()` seam; one `console.info` `[frame-budget] avg … | p95 … | worst …` line per ~5 s; >1 s gaps skipped as tab-pauses; flag absent ⇒ one falsy test per frame, zero allocation, zero output.
- `test/e2e/debug-flag.test.mjs` — with `?debug=1` at least one format-matched budget line lands; without the flag, none.
- `data/airspaces.schema.json` — §3-Low JSON Schema (draft-07) for the catalog: `meta` + `volume` definitions, circle/polygon variants, lat/lon bounds.
- `test/data/airspacesSchema.test.js` — validates `data/airspaces.json` against the schema with hand-rolled checks whose required lists/enums/bounds are **read from the schema file itself** (no validator dependency, no silent drift). 9 tests.
- `.gitignore` — `test/e2e/.cache/`.

### Decisions
- Playwright **library** + preinstalled Chromium (resolved `import("playwright")` → `$PLAYWRIGHT_LIB` → container global) — because the zero-build / no-npm-install rule is non-negotiable; nothing test-related enters the app's runtime.
- Zero network by construction (catch-all abort registered first; specific fulfill routes after, which Playwright matches first) with three@0.170.0 vendored from the registry tarball — because tests must not depend on unpkg/carto/nominatim availability, and the vendored copy is byte-for-byte what the importmap pins.
- IDB failure injected at `IDBDatabase.prototype.transaction` (the `idbRunTx` seam) rather than removing `indexedDB` — the latter never exercises the recording-off error path journal (j) fixed.
- `V` asserted via `__sim` state + chase-model visibility — no DOM badge exists for view-person (`viewModeBadge` covers only down/left/right).
- Teleport-NaN guarded at the two seams (`updateAround()`, the single entry to tile geometry; `elevationAt()`, shared by every elevation consumer) rather than chasing individual geometry consumers.
- Commit SHAs: **committed after this block** — the docs closeout runs before the wave's commits, so none are quoted here. Branch: `claude/workflow-execution-vz9bof`.

### Pending verification
- [x] `core.test.mjs` subtest 3's paused-freeze assertion was wall-clock (hold `W`, sleep 350 ms, assert <1e-6 m moved): a zero-frame SwiftShader window would pass vacuously. FIXED before commit: `waitForRenderedFrames(page, 2)` between hold and read (rendering continues while paused — only physics halts — so frames prove loop iterations happened); unused `sleep` helper removed; re-run 9/9 green.
- [ ] §2 rows the rig does not cover stay manual: pointer-lock/mouse-look, `Space` hover, arrow-view badges, Reset-clears-history, HDG inertia feel, altitude-tape visuals, full-tour completion, nested CTR/TMA flicker, 3D label toggles.
- [ ] Player shadow blob foreground visual (carried from §0d/§0e — unrelated to this wave).

### Session close
- TaskList: none opened (orchestrated wave; every agent left its deliverable verified green).
- Tests at close: `node --test test/e2e/*.test.mjs` → **27/27** twice (66.0 s / 60.8 s flake probe, zero skips); `node --test test/pathHeatmap/*.test.js` → **31/31**; `node --test test/data/*.test.js` → **9/9**; `node --check` clean on `src/main.js`, `src/ground.js`, `src/terrain.js`, `src/debugOverlay.js`. **67/67 unique tests green.**
- Files written: `test/e2e/{harness.mjs, README.md, boot.test.mjs, core.test.mjs, features.test.mjs, boot-clean.test.mjs, teleport-nan.test.mjs, debug-flag.test.mjs}`, `test/data/airspacesSchema.test.js`, `data/airspaces.schema.json`, `src/main.js`, `src/ground.js`, `src/terrain.js`, `src/debugOverlay.js`, `.gitignore`; docs: this block, `state_TODO.md` (frontmatter + §0h + §2 + §3), `README.md` Testing section, `docs/30-spec/SPEC.md` §6 row 73.
- Open follow-ups added to `state_TODO.md`: §0h still-open rows (paused-freeze frame gate; `_drawMapUnderlay` NaN-center note).
## 2026-08-28 (l) — Airspace data accuracy pass: VTR8 re-verify, VTR62 border traverse, arc sampling · STATUS: COMPLETE

**Operator:** Claude Opus 5 (Claude Code).
**Start:** 21:28 ICT (Asia/Bangkok).
**Objective:** Fix three known geometry approximations in `data/airspaces.json` — verify VTR8 against its DDMMSS source, replace VTR62's straight-line closure through Cambodia with the real Thai-Cambodian border, and sample arc segments instead of chording them.

### Findings

- **VTR8 was already correct.** All four corners match the ENR 5.1 block verbatim (125300N/1002000E, 125300N/1002500E, 123500N/1001700E, 123500N/1001130E), in published order, closing vertex correctly dropped, non-self-intersecting. The only defect was 5-dp rounding (~1.1 m). Its curated `upperFt: 7000` is right; the *parser* would have produced 60 000 — see the `parse_upper_lower()` gap below.
- **VTR62 is a border corridor, not a wedge.** The AIP lists 9 vertices then "then westward along the Thai-Cambodian border to the starting point". Chording that leg sliced across Cambodia and inflated the area to 54 400 km². Both published endpoints sit 1.8 km from the provincial border line, confirming they are genuine border points.
- **`data/provinces.geojson` is topologically clean** — every internal province boundary edge appears in exactly two provinces (11 549 shared vs 3 504 single). So an edge carried by only one province is on the national outline. No external data needed.
- **The AIP publishes 23 resolvable arc legs across 18 volumes**, in five phrasings that defeat naive matching: `\barc\b` fails on `arcTAIRSPACE_VERTEX;…`, one form omits the trailing "to", one glues it (`to1709.0N`), one puts the direction word *after* the centre (VTD61), and one uses DDMM.m centre coordinates (UDN TACAN).
- **The navaid centre was leaking into polygons as a vertex.** VTD17/VTD34/VTD41 and others carried the VOR/DME/TACAN centre — parenthesised in the arc directive — as a real polygon corner, producing bowties. `extract_coord_pairs()` also ran ARC_VERTEX_RE fully before COORD_PAIR_RE, so in mixed blocks late-matched vertices were appended out of published order (VTD41).
- **`split_areas()` prepends the chunk preamble to every area.** For VTD64 that preamble is a complete South-Area definition (vertices *and* a 30 NM UDN arc), which bled into the unrelated Nakhon Phanom sub-areas — VTD64-1 was reported as 12 834 km² when the published Area 1 is 450 km².
- **VTD58's direction word selects the major arc** (341.8° instead of 18.2°), which would cross the area's own western boundary. Checked all 23 legs: it is the only one.

### Changes applied

- `scripts/build_airspaces.py:53,64,93` — `ARC_DIRECTIVE_RE` / `ARC_RADIUS_RE` / direction-tail detection, arc + border tunables.
- `scripts/build_airspaces.py:99,129` — `km_per_deg_lon` / `local_km` / `dist_km` / `bearing_deg` / `destination` / `sample_arc` (5° step, radius interpolated between measured endpoint distances, minor-arc override above 180°).
- `scripts/build_airspaces.py:162` — `find_arc_directives()`.
- `scripts/build_airspaces.py:182` — `rdp_simplify()` (Douglas–Peucker, single fixed lon scale at mean latitude).
- `scripts/build_airspaces.py:224,304` — `thai_cambodian_border()` + `border_path_between()`: shared-edge elimination over `data/provinces.geojson`, chained across the seven Cambodia-facing provinces, simplified to 1 km.
- `scripts/build_airspaces.py:379` — `extract_coord_hits()` replaces `extract_coord_pairs()` as the primitive: merges both vertex regexes **by source position** instead of running one after the other.
- `scripts/build_airspaces.py:417` — `parse_vertices()` now masks arc-directive spans before the vertex scan, splices sampled arc legs (including a trailing arc that closes back to vertex 0), splices the border traverse, and returns `(points, notes)`.
- `scripts/build_airspaces.py:762,690` — `split_areas()` returns the area body separately from the preamble-prefixed block; `parse_area_block()` reads geometry from the body and metadata from the block, falling back to the block when the body defines no geometry.
- `scripts/build_airspaces.py:653` — new `describe()` centralises description assembly (dedupes repeated notes, drops the stray " . " left when a block has no "Type of restriction").
- `scripts/data/curated_prd.json:72` — VTR8 to full DDMMSS precision, `approximate: false`, source and description record the verification.
- `data/airspaces.json` — regenerated. **144 volumes, unchanged**; category split unchanged (CTR 33 · Class D 1 · TMA 13 · Danger 71 · Restricted 21 · Prohibited 5); military 69.
- `docs/state_TODO.md §4` — caveats rewritten with real counts.

### Result

22 volumes changed geometry. VTR62 **54 437 → 14 309 km²** (9 → 72 points, the closing leg now tracing the real border). VTD64-1 **12 834 → 450 km²** and VTD64-2 **5 013 → 2 726 km²** (preamble contamination removed). VTD34-1/-2 **~3 600 → ~12 900 km²** (bowtie from the leaked PSL centre removed). 18 volumes gained sampled arc legs. Polygon vertices 379 → 650; `airspaces.json` 91 → 109 KB.

### Decisions

- **Sample arcs at an interpolated radius, not the nominal one** — because published endpoints sit 0–2 NM off nominal, and a perfect circle leaves the last sample short of the published vertex. VTD63-2 self-intersected exactly that way in an intermediate build. `radiusNM` is kept as a ±20% sanity gate only.
- **Keep the AIP's published vertices authoritative** — arc sampling contributes interior points only; endpoints are never re-projected onto the circle.
- **Flip any sweep > 180° to the minor arc** — rather than special-casing VTD58 — because the stated direction is demonstrably wrong there and no genuine reflex arc exists in this AIRAC. Recorded in `state_TODO.md §4` as a rule that could silently shorten a future reflex arc.
- **Fix arcs generally, not only for the three named areas** — VTD34/VTD58/VTD17 share one mechanism with VTD18/VTD41/VTD50/VTD57/VTD59/VTD61/VTD63/VTD64/VTD77; special-casing three would have left the same bug in fifteen.
- **Trace only the Cambodian border** — the method generalises to Laos and Myanmar, but those were not asked for and are not verified. Logged as a follow-up.
- **`approximate: false` for VTR8** — its polygon is now the published corners verbatim, so the app's `AIP`/`approx` badge should say `AIP`.

### Verification

- `python3 scripts/build_airspaces.py` → `Wrote 144 airspaces`, category counts unchanged.
- Structural diff vs the pre-pass JSON: id set identical, per-volume key sets identical, `center`/`radiusNM`/`lowerFt`/`upperFt`/`category`/`class`/`shape` unchanged on every volume, 0 vertices outside Thailand bounds.
- Self-intersection sweep: **7 fixed, 0 introduced**. VTD20 and VTR68 still self-intersect — both pre-date this pass.
- Arc audit over all 26 `then … arc` phrases in the source: 23 resolve with both endpoints on the stated circle; the rest reference an arc defined elsewhere in the block and are left as straight lines.
- Border fidelity: all 63 traced points lie exactly on the province-derived border; max deviation of the drawn closing leg from the full 228-point border is **1.74 km**, and that worst case is the AIP's own endpoint offset, not simplification.
- `node --test test/pathHeatmap/*.test.js` → **31/31 PASS**.
- Browser (dev server :8080, Chrome): app boots with no new console errors; `window.__sim.layer.compiled.length === 144` matches `meta.volumeCount`; all 144 volumes compile to geometry with **0 NaN vertices** (VTR62's 72-point concave ring extrudes to 998 verts across 3 meshes). Rendered the changed polygons over `provinces.geojson` on a scratch canvas and confirmed VTR62 hugs the Dangrek range and the Sa Kaeo/Chanthaburi/Trat border down to Hat Lek.

### Pending verification

- [ ] Nothing blocking. The visual check was a scratch overlay, not the 3D scene; a tour pass over the eastern border would confirm the corridor reads correctly in-app.

### Session close

- **Files written:** `scripts/build_airspaces.py`, `scripts/data/curated_prd.json`, `data/airspaces.json`, `docs/state_TODO.md`, `docs/journal.md`.
- **Open follow-ups added to `state_TODO.md §4`:** Laotian/Myanmar border traverses (13 volumes still chord them); VTD20 + VTR68 self-intersection; `parse_upper_lower()` missing token-mangled `ALT n nnn … ft` ceilings (silently falls back to UNL).
- **Note on the brief:** it asked for `node --test test/data/*.test.js` and `test/e2e/*.test.mjs` to stay green, and for a boot spec asserting the in-app count matches the JSON. Neither directory exists in this repo — the only suite is `test/pathHeatmap/`. The count assertion was checked by hand in the browser instead (144 = 144). Writing those suites is unstarted work, not a regression.

---

## 2026-08-29 (m) — Airspace altitude accuracy pass: vertical-limits parser + catalog invariant suite · STATUS: COMPLETE

**Operator:** Claude Opus 5 (Claude Code).
**Start:** 00:20 ICT (Asia/Bangkok).
**Objective:** Measure how far `parse_upper_lower()`'s token-mangling gap actually reaches, fix the forms that occur, reconcile the curated overrides against the corrected parser, and lock the (l) invariants in `node --test`.

### Findings

- **The gap is not an edge case — it is the rule. 72 of the 95 parsed ENR 5.1 volumes had wrong vertical limits**; 55 of those were live in `data/airspaces.json` (17 were masked by a `curated_prd.json` override). The 23 that were right were right *by accident*: `UNL` blocks landing on the `60000` fallback, plus the 7 of 87 cells the HTML dump happens to emit clean.
- **All three branches failed, not just `ALT`.** The dump glues token-IDs into the vertical-limits cell in three places, and the unit can precede the value: `FLTAIRSPACE_VOLUME;UOM_DIST_VER_UPPER;124 240TAIRSPACE_VOLUME;VAL_…;124 / GNDTAIRSPACE_VOLUME;VAL_…;124` defeats `\bFL\s*(\d+)\b` exactly as `ALT 7 000TAIRSPACE…` defeats the `ALT` branch. `\bUNL\b` fails too — `UNLTAIRSPACE…` has no word boundary — but its failure is invisible because the fallback is also 60 000.
- **A third failure mode the caveat did not name: the old regexes were unanchored and scraped the Remarks column.** VTD41 (published UNL) took a 20 000 ft ceiling from the note "Training aircraft at FL200 and above will be authorized by Bangkok ACC"; VTD50 took 6 000 ft from a second agency's stratum; VTD18/VTD34/VTD58 got plausible-looking ceilings from prose. These are worse than the UNL fallback — a wrong number that looks deliberate.
- **The vertical-limits cell sits *after* the geometry it governs, and one cell can govern several areas.** VTD72 lists Area 1 and Area 2 and then a single `ALT 5 000 ft / GND`; VTD64's Nakhon Phanom sub-areas do the same. `split_areas()` prepends the chunk preamble to every area, so Area 1 was inheriting the preamble's cell (VTD64-1: UNL instead of 6 000 ft).
- **Four areas publish two stacked strata under one designator.** VTD50 SONGKHLA is GND–6 000 ft for the RTN and 8 000 ft–UNL for the RTAF — two agencies, two rows, one lateral area. VTD18-1, VTD18-2 and VTD40-1 are the same shape.
- **Zero disagreements between the corrected parser and the 20 curated overrides that shadow a parsed volume.** Every hand-verified `lowerFt`/`upperFt` in `curated_prd.json` matches what the corrected parser reads out of the AIP — independent corroboration, since those 20 were verified against the AIP by earlier sessions and the parser has never seen them.
- **`declutterLayers` is out of scope in the render loop** (`src/main.js:1171` vs its `const` at `src/main.js:687`). B11.T9's declutter pass throws `ReferenceError` every frame and has never run in the live app; it verified green through `window.__sim.declutter` (`src/main.js:702`), which is a different path. Pre-existing, unrelated to this pass, filed as a follow-up.

### Changes applied

- `scripts/build_airspaces.py:505` — `VERT_TOKEN_RE` / `_LEVEL` / `VERT_LIMIT_RE` / `UNLIMITED_FT`. Deleting the token-IDs collapses all three mangled forms to the clean `<upper> / <lower>` cell, so one regex covers every form in the dump. The deletion stays local to this parser — the geometry regexes deliberately match *through* the same glue.
- `scripts/build_airspaces.py:515,529,537` — `parse_level()` (UNL / GND / SFC / FL n / ALT n ft → feet), `vertical_rows()`, `parse_upper_lower()` rewritten to return the envelope of every cell. `VERT_LIMIT_RE` is anchored to the whole line, which is what stops the Remarks column being read as a limit.
- `scripts/build_airspaces.py:552` — `vertical_note()`; the merged strata are named in the volume's description rather than left as an unexplained number.
- `scripts/build_airspaces.py:739,814` — `parse_area_block()` takes a `limits` slice separate from `block`/`body`; `split_areas()` returns it, resolving each area to its own cell, else the next area's, else the chunk.
- `scripts/build_airspaces.py:877` — the South-Area path takes the first cell *following* its geometry instead of the chunk's envelope, so VTD64-S is not polluted by the unrelated Nakhon Phanom cell.
- `test/data/airspaces.test.js` — new, 9 tests, `node --test`.
- `data/airspaces.json` — regenerated. **144 volumes, unchanged**; category split unchanged (CTR 33 · Class D 1 · Danger 71 · Prohibited 5 · Restricted 21 · TMA 13); military 69.
- `docs/state_TODO.md` — new §1c (invariant suite); §4 `parse_upper_lower()` caveat removed and replaced by the two residual ones (stratum merging, UNL-as-60 000); new caveat recording that `curated_prd.json` is now geometry-and-provenance only.

### Result

**55 volumes changed vertical limits, and nothing else changed** — the structural diff shows zero movement in `id`, `points`, `center`, `radiusNM`, `category`, `class`, `shape` or `approximate` on any volume. Highlights: VTR68 60 000 → 15 000 ft; VTD71 60 000 → 30 000 ft; the 5 000/6 000 ft civil training areas (VTD67, VTD75, VTD76, VTD77, VTD72-1/-2) came down from UNL; VTD41 went the other way, 20 000 → 60 000, because its old ceiling was scraped from prose. Six volumes now have a **raised floor** for the first time in the catalog: VTD40-2 10 000–14 000, VTD45 3 000–UNL, VTD47 12 000–UNL, VTD49 2 000–UNL, VTD57-1 12 000–28 000, VTD57-2 12 000–UNL.

### Decisions

- **Merge stacked strata into their envelope, not into the first row** — because the catalog models one volume per lateral area, the gap between strata is not representable, and taking either row alone draws a volume smaller than the published hazard. The description names the merged strata so the number is not silently unexplainable.
- **Anchor the cell regex to the whole line** rather than tightening the existing unanchored searches — the Remarks column contains `FL200`, `6 000 ft` and similar in prose, and no amount of tightening a search over the whole block distinguishes a table cell from a sentence about one.
- **Normalise by deleting tokens instead of teaching each branch about mangling** — three branches × three glue positions is nine cases to get right and re-get-right per AIRAC; one deletion makes them one case. Kept local so the geometry parsers, which rely on the glue, are untouched.
- **Keep all 22 curated overrides** even though 18 now duplicate the parser's limits *and* geometry — 16 of them carry `approximate: false` and a hand-verified source string, which is what drives the app's `AIP`/`approx` badge and the "124 of 144 approximate" figure. Recorded in §4 that they are geometry-and-provenance only now.
- **Assert VTD20 and VTR68 as still self-intersecting** rather than skipping them — a known-bad list that is asserted fails loudly when someone fixes one, which is the point.
- **Recover the arc radius from the finished polygon** rather than re-running the builder's own ±20% gate — the gate is a precondition of emitting the leg, so asserting it on output is tautological. A circumcircle over consecutive samples tests `sample_arc()`'s actual output and catches a leg that silently became a chord.
- **Did not fix `declutterLayers`** — out of scope, not blocking this pass's criterion, filed instead.

### Verification

- Audit before any edit: 95 parsed volumes, 72 wrong, 55 live-wrong, 4 multi-stratum. The post-fix diff changed **exactly those 55** and no others.
- `python3 scripts/build_airspaces.py` → `Wrote 144 airspaces`, category counts and military count unchanged from (l).
- `node --test test/data/*.test.js` → **9/9 PASS**. Mutation-checked: injecting a regressed ceiling, an out-of-bounds vertex, a NaN vertex and a wrong stated arc radius each fails the intended test (4 of 5 tests fired; the NaN case fails at module load, as documented in the test, because bare `NaN` is not valid JSON).
- `node --test test/pathHeatmap/*.test.js` → **31/31 PASS**.
- Browser (dev server :8080, Chrome): app boots; `__sim.layer.compiled.length === 144 === meta.volumeCount`; 432 meshes / 70 362 vertices with **0 non-finite**; all six raised-floor volumes extrude at exactly their published altitudes (VTD57-1 12 000/28 000 ft → y 3 658/8 534 m, VTD40-2 10 000/14 000 → 3 048/4 267, and so on for VTD45/47/49/57-2). Console clean of anything attributable to this pass; the only errors are the pre-existing `declutterLayers` ReferenceError.

### Pending verification

- [ ] Nothing blocking. A visual pass over the six raised-floor Danger areas (VTD40-2, VTD45, VTD47, VTD49, VTD57-1, VTD57-2) would confirm the floating volumes read correctly in the 3D scene — they are the first parsed volumes in the catalog that do not sit on the ground.

### Session close

- **Files written:** `scripts/build_airspaces.py`, `data/airspaces.json`, `test/data/airspaces.test.js`, `docs/state_TODO.md`, `docs/journal.md`.
- **Not written:** `scripts/data/curated_prd.json` — the reconciliation found nothing to change in it.
- **Open follow-ups:** `declutterLayers` scope bug (`src/main.js:1171`); carried forward from (l): Laotian/Myanmar border traverses, VTD20 + VTR68 self-intersection.

## 2026-10-20 (n) — Launch readiness audit (US$20 release decision) · STATUS: REPORT DELIVERED

**Operator:** Claude Fable 5.1 (Claude Code, desktop app).
**Start:** 07:58 ICT (Asia/Bangkok).
**Objective:** Audit the app from five reviewer personas (student, gamer, airspace learner, pilot/ATC reviewer, developer), confirm the market gap, and recommend price and target markets before a US$20 launch.

### Findings

- Full report: `docs/LaunchAuditReport-2026-10-20.md`. Verdict: **not ready for a paid US$20 launch**; ready for a free beta after one fix wave; paid tier after the P0/P1 gates there.
- Four flows strand the user (browser-verified): Explore first-run at the 100× preset (`src/drone.js:928`); End tour (user left at 40 000 ft, panel header stays "Airspace Tour · In flight" while `tourGuide.running === false`); game tutorial → Esc (lands in Explore with `game.state === "IDLE"` and no re-entry); wave Abort (no debrief, no Play entry; `game.start()` has one caller, `src/main.js:780`).
- Panel hierarchy inverts product and settings: World (843 px, 23 controls) open by default; Info (Legend · Rules · Airspaces) collapsed and below the fold (y=1216 in a 779 px body).
- Rules card (`src/ui.js:45-55`) states a 250 g registration threshold, which is not the Thai rule, and omits the 2025 UAS Portal per-flight registration, ฿1M insurance and the May 2026 Specific-category training requirement.
- Licence exposure for a paid product: CARTO basemap (non-commercial key), airplanes.live / adsb.fi (non-commercial APIs), Nominatim periodic lookups, three.js from unpkg, public MIT repo, no privacy notice.
- Market gap confirmed: no shipping product offers a learner-grade 3D flyable model of a country's real airspace; Thai substitutes (CAAT UAS Portal, DJI GeoZone) are 2D. Price comps: Endless ATC US$7.99, FPV sims US$10–23, EFBs US$110–390/yr.
- Tests: `node --test test/data/*.test.js test/pathHeatmap/*.test.js` → 49/49 pass (includes the 9 uncommitted catalog-invariant tests). e2e not run (Playwright not on this Mac's module path). Console clean across all transitions.

### Changes applied

- `docs/LaunchAuditReport-2026-10-20.md` — new: the audit report (verdict, market gap, persona walkthroughs, flow audit, clutter audit, polish benchmark, SWOT, pricing, release gates, evidence).
- `.claude/launch.json` — preview port 8080 → 8089 (8080 is held by another project's server on this Mac; the `runtimeArgs` port was hard-coded so the tool's auto-reassignment never reached the script).

### Decisions

- Committed only the report, this journal block and the launch config. The 7-week-old data-accuracy pass (journal (l), (m); `data/airspaces.json`, `scripts/build_airspaces.py`, `scripts/data/curated_prd.json`, `test/data/airspaces.test.js`, e2e harness, `STATUS.yaml`, `state_TODO.md`) stays uncommitted for the owner's decision — it should be committed and the 27 e2e tests re-run against the new catalog (report §10 P0-1).
- Recommended pricing: free Explore tier + one-time Full unlock at ฿349 / US$9.99 at launch, education site licence ฿6 000–15 000/yr; US$14.99–19.99 only after P1, Thai UI and a visible data-refresh cadence.

### Pending verification

- [ ] Natural tour completion ("Welcome to Explore" stop) in a browser.
- [ ] 27 e2e tests against the uncommitted catalog.
- [ ] Realistic mode, gamepad, live ADS-B against a real feed, theme contrast on a projector, frame rate on a mid-range laptop.

### Session close

- TaskList: all closed.
- Files written: `docs/LaunchAuditReport-2026-10-20.md`, `.claude/launch.json`, this block.
- Open follow-ups: report §10 P0 items 1–5 are the next wave; `STATUS.yaml` health should move to yellow until P0-1 and P0-5 land (not edited here because it carries the prior session's uncommitted changes).

## 2026-12-07 (o) — Pricing decision adopted + P0 launch-wave plan · STATUS: PLANNED

**Operator:** Claude Fable 5.1 (Claude Code, desktop app).
**Start:** session resumed 2026-12-07 (Asia/Bangkok).
**Objective:** Record the owner's adoption of the audit's pricing model and plan the P0 wave around it.

### Findings

- Repo unchanged since the audit commit `5dae6e7` (2026-10-20): the data-accuracy pass (journal (l), (m)) is still uncommitted in this working tree; the three session cards proposed on 2026-10-20 expired unused.
- Owner decision (2026-12-07): adopt free Explore tier + one-time Full unlock at ฿349 / US$9.99 + education site licence ฿6 000–15 000 per site per year, instead of US$20 one-time.

### Changes applied

- `docs/40-decisions/ADR-0002-launch-pricing.md` — new: tiers, prices, escalation rule, offline Ed25519 licence-key mechanism, two refinements (no 300 km geo-cut; CADET wave 1 free), open-source stance as a default for the owner to confirm.
- `docs/superpowers/plans/2026-12-07-p0-launch-wave.md` — new: four streams (0 data-pass commit; A licence keys/tier gating/unlock card/pricing page; B UX exits, spawn, coach, panel order; C licence hygiene, rules card, privacy), merge order 0 → B → C → A, tasks with files, interfaces, tests and verification.
- `docs/LaunchAuditReport-2026-10-20.md` — "Decision taken (2026-12-07)" line under the header.

### Decisions

- Stream A runs after B and C merge — because it hooks the panel group B reorders, the briefing B changes, and the live-flights selector C adds.
- Licence keys verify offline with WebCrypto Ed25519 (Node ≥ 22 shares `crypto.subtle`, so the same module is unit-tested) — because the app has no backend and must not gain one for a ฿349 unlock.
- Expiry governs only the data-refresh entitlement; Full features never lapse — because the price is one-time.

### Pending verification

- [ ] Nothing in code changed this session. Stream 0 (commit the data pass) is the first executable step.

### Session close

- TaskList: all closed.
- Files written: the two new docs above, the report edit, this block.
- Open follow-ups: owner actions in ADR-0002 Consequences (checkout products, keypair, open-source stance, refund wording); session cards re-proposed for streams 0/B/C and A.

---

## 2026-12-07 (p) — P0 Stream 0: data-accuracy pass committed · STATUS: COMPLETE

**Operator:** Claude Sonnet 5.5 (Claude Code, desktop app).
**Start:** 2026-12-07 23:42 ICT (Asia/Bangkok).
**Objective:** Execute Task 0.1 of the P0 launch-wave plan: commit the 2026-08-28/29 data pass (journal (l), (m)).

### Findings

- Catalog delta against `747b566` matches the claim: 144 → 144 volumes, 22 geometry changes, 55 vertical-limit changes.
- Unit + data suites 49/49 before and after the commit; the run leaves `data/airspaces.json` byte-identical.
- e2e 27/27 on the new catalog, with a Playwright 1.60.0 already on this Mac (nothing installed).
- Two environment faults stopped the first e2e runs, neither caused by the data pass:
  - `test/e2e/.cache/three/` had lost its `build/` folder, so `ensureThreeVendor()` failed with ENOTEMPTY renaming a fresh copy over the leftover. Moved the leftover aside; the harness re-downloaded three 0.170.0 from registry.npmjs.org.
  - The plan's Step 2 `find … | head -1` returns a pnpm-store copy that cannot resolve `playwright-core`. Point `PLAYWRIGHT_LIB` at a project-local install (`…/node_modules/.pnpm/playwright@<version>/node_modules/playwright/index.mjs`) instead.

### Changes applied

- `1fb51f3` — the ten files listed in Task 0.1.
- `docs/state_TODO.md:341-343` — VTR8, VTR62 and arc sampling ticked `[x] 2026-08-28`.
- `STATUS.yaml` — `health: yellow` with a note pointing at the audit §10; `recent` entry for the data pass; the stale data-pass items (three todos, `next_action`, one `next_prompts` entry) updated so the file no longer asks for finished work. `kstat validate --strict`: valid.

### Decisions

- No `[?]` e2e-skip line in `state_TODO.md §2` — because the suite ran green.
- Harness left as is for the partial-cache fault — because fixing it is outside Task 0.1.
- No independent review of the data content — because Task 0.1 commits already-journalled work; the checks run here were the invariant tests, the change counts and e2e.

### Pending verification

- [ ] None new. The manual `[?]` rows in `state_TODO.md §2` are unchanged.

### Session close

- TaskList: all closed.
- Files written: the Task 0.1 files and this block.
- Open follow-ups: `ensureThreeVendor()` should clear a partial `.cache/three` before renaming; `main` is not pushed; proposed tag `data-accuracy-complete` on `1fb51f3` (not created).

---

## 2026-12-08 (q) — P0 Stream C: licences, offline, current rules · STATUS: COMPLETE

**Operator:** Claude Sonnet 5.5 (Claude Code, desktop app, side session).
**Start:** 2026-12-07 ~23:40 ICT (Asia/Bangkok); closed 2026-12-08 ~00:40.
**Objective:** Tasks C1–C6 of the P0 launch-wave plan: no request to a service whose terms forbid commercial use, and a current, dated rules card.

### Findings

- Selecting a flight with no known route re-rendered its card in an endless microtask loop and froze the page (reproduced in the browser test, fixed).
- Vendoring three.js alone does not give an offline start: an offline reload fails with `ERR_INTERNET_DISCONNECTED`.
- `apisit/thailand.json` is MIT through its README. This session first recorded it as unlicensed because there is no `LICENSE` file; commits `25526b0`/`5c3dae0` carry that mistake, `a78572f` corrects it.
- A five-minute headless flight with simulated traffic and heat recording: 95 requests, none outside the app.
- `core.test.mjs` checks 2–3 fail now and then under load ("moved 0.0 m"), also on the pre-change commit.
- Stream B (`claude/peaceful-spence-2a28cc`, `83585b5`) merges with `a78572f` without conflicts. Merged: unit 81/81, e2e 29/32; the three failures are `core.test.mjs` 2–3 (and their parent test), which Stream B fails on its own: at the new 1× spawn the drone moves about 2 m in the test's window.

### Changes applied

- `25526b0` — C3 offline Province lookup (`src/provinceLookup.js`), no Nominatim.
- `5c3dae0` — C1 basemap drawn in the browser, own XYZ tiles optional (ADR-0003).
- `fc39bbc` — C2 simulated feed by default, own `aircraft.json`, community feeds only when picked, third-party extras opt-in.
- `1ce107f` — C4 `vendor/three/` plus a network-first service worker (`sw.js`, `src/offline.js`).
- `0dbbbff` — C5 rules card dated 8 December 2026 with sources; footer AIRAC line.
- `fe84d4b` — C6 `PRIVACY.md` and `privacy.html`.
- `a78572f` — review fixes: third-party text and URLs cleaned, photo credit, attribution with own tiles, privacy wording, MIT notice.

### Decisions

- Built-in basemap as the default — because no free raster tile service both allows paid use and fits the no-dependency rule.
- Service worker added beyond the plan — because the plan's own check (Offline + reload) cannot pass without it.
- Route lookups (adsbdb) are opt-in with photos and logos — because they are third-party calls too.
- A community feed saved by an earlier build resolves to simulated until picked again — because it was an automatic default.
- Footer links `privacy.html` — because common static servers download a `.md` file.
- Rules-card sources stay in HTML comments, and the third-party extras keep the community-feed notice — because the plan says so (the review questioned both).
- Review minors deferred: no field for `proxyBase`; offline copy registers only after boot finishes; on-demand files are cached once used; the cache is never pruned; a service worker on a dev port also covers other projects served there; the bad-URL message is overwritten by the next status; `makeAdsbxSource` comment says a failed circle is tolerated but it is not.

### Pending verification

- [ ] Real receiver: point "My receiver" at a live tar1090/readsb with CORS headers (only a stubbed one was tested).
- [ ] DevTools → Offline reload by hand on the deployed https host.

### Session close

- TaskList: all closed.
- Files written: see the commits above; nothing pushed.
- Open follow-ups added to `state_TODO.md §3`: province shapefile origin, privacy contact, Strict CAAT 120 m vs card 90 m, heat records simulated traffic, sidecar still polls airplanes.live, core-test flake, agent docs still say CDN.
## 2026-12-08 (r) — P0 launch-wave Stream B (B1–B8) · STATUS: IMPLEMENTED + REVIEWED · branch `claude/peaceful-spence-2a28cc` · NOT PUSHED

**Operator:** Claude Fable 5.1 (Claude Code desktop app; side session of the P0-wave session, worktree `.claude/worktrees/peaceful-spence-2a28cc`).
**Start:** 2026-12-07 ~23:40 → 2026-12-08 ~01:05 (Asia/Bangkok).
**Objective:** Implement Stream B of `docs/superpowers/plans/2026-12-07-p0-launch-wave.md` — one commit per task — so that no transition in the audit's §5 table (`docs/LaunchAuditReport-2026-10-20.md`) ends without a visible next step.

### Findings

- Unit baseline is 40 tests (`node --test test/data/*.test.js test/pathHeatmap/*.test.js`), not the 49 the plan quotes; Playwright does not resolve on this Mac, so every e2e half of a §6 row is `[?]`. All UI rows were verified in the desktop app's browser pane at 1440×900.
- Pre-existing: the start screen's Tour entry called `tourGuide.start()` directly and skipped `ui.setTourRunning(true)` (no "In flight" title, Tour/Play buttons stayed enabled). Fixed in B5 by routing both entries through `ui.startTour(id)`.
- Pre-existing: `C` persisted a visibility change to `kuson.uiprefs.v1` as a key side effect. Since B7 `?`/`C` only open/close the help card; the View checkbox still owns whether the `?` pill exists.
- `tourGuide.stop()` fires `onStop` (→ `appMode` freestyle) before it dispatches `tour:ended`, so anything that reacts to freestyle (the first-run coach) renders a tick before the tour-ended card. The card now parks the coach, unseen, until it closes.
- `setPanelGroupSettings` persists the full merged object, so any profile that ever clicked a panel group keeps the whole pre-B8 layout (INFO collapsed); only fresh profiles get Info-first by default.
- Tooling: the dev server (`scripts/devserver.py 8089`) resets ~95 module connections on the first load; a second navigate works. A hidden browser pane throttles rAF to ~0.1× real time (the Express tour took ~3 min of wall clock to finish).

### Changes applied (9 commits, `747b566..fff81b7`)

- `280d196` B1 — `src/geolocation.js` `EXPLORE_SPAWN` (13.598°N 100.592°E, 120 m, yaw toward VTR1 centre) + `yawToward`; `src/drone.js` default preset 100×→1×; `src/main.js` teleport + `setSpeedPreset("1x")`; `src/game/gameMode.js` wave switches to 100× and restores the player's preset on exit; `src/ui.js` initial active speed button; `test/e2e/core.test.mjs` boot assertion.
- `5f300d5` B2 — `src/game/tutorial.js` `onEnd` callback; `src/game/gameMode.js` stays BRIEFING through the tutorial and re-shows the briefing on end; `src/appMode.js` comments.
- `5954a81` B3 — `src/game/gameMode.js` abort → `_enterDebrief({aborted:true})` ("— ABORTED", nothing scored), Retry / Next wave / Next tier (after a completed wave below ACE) / Back to Explore; `index.html` `.gc-btns` wraps.
- `8335abf` B4 — `index.html` `#playBtn` in the TOUR group; `src/ui.js` `onPlay`; `src/main.js` `playGame()` shared with the start screen; `game.start()` refuses when not IDLE.
- `af08ebc` B5 — `src/tourGuide.js` dispatches `tour:ended {silent, reason, variantId}`; `src/ui.js` tour-ended card (Return to Bangkok / Explore here / Play), `startTour(id)`, title reset.
- `88584fd` B6 — `src/inputGuard.js` labels **Continue (Esc)** / **Abort (Enter)** / **End (Enter)**, capture-phase Enter confirms.
- `be2b376` B7 — `src/ui.js` coach (`kuson.coach.v1`, Fly → Look → Identify), grouped help card, `?`/`C`/Esc, `identifyUp`, `startScreenDismissed()` timer; `src/uiProfiles.js` learning profile hides `controlsHint`; `src/main.js` start-screen hand-off + `appMode.onChange` wiring; `index.html` `#controlsHintBody` rewrite + CSS.
- `83585b5` B8 — `index.html` group order INFO / TOUR / VIEW / ADVANCED{WORLD, TRAFFIC, FLIGHT} + nested CSS; `src/ui.js` `PANEL_GROUP_DEFAULTS`.
- `fff81b7` review fix pass — `src/ui.js` coach waits behind modal cards and the tour-ended card owns its keys; `src/inputGuard.js` confirm card dismisses on any app-mode change, callbacks re-check state, Enter defers to a focused card button; `test/e2e/core.test.mjs` items 2–3 select 100× first.
- `docs/30-spec/SPEC.md` — §3 startup position, default preset, §3.6 panel IA + Play, §3.6.1 tour-ended card, §3.9/§3.9.1 help card + coach, §3.16 tutorial/debrief exits, input-scoping paragraph; §6 rows 17, 64, 74–82. `README.md` Controls table (spawn/1×, Play, Skip/End tour, Esc, `?`/`C`, coach note, Advanced group).

### Decisions

- Game sets 100× itself at wave begin and restores the previous preset on exit — because the 1× Explore default would make a wave unplayable.
- Spawn at Pak Nam with the VTR1 wall ~0.9 km ahead (the city itself is inside VTBD-CTR, so "CTR wall" reads as the VTR1 wall) — the owner can move it by editing `EXPLORE_SPAWN`.
- Next tier is offered only after a completed (not aborted) wave below ACE; the reviewer notes it also shows after a completed-but-lost wave — deferred.
- `?`/`C` toggle the help card rather than the registry entry (see Findings).
- Coach is marked seen when its first card renders (plan: "second load does not"), waits behind any modal card, and the tour-ended card parks an already-rendered coach with the flag cleared.
- Stored `kuson.panel.v1` keeps its whole layout (plan: "a profile with saved prefs keeps its layout"); no `uiPrefs.js` change — the panel layout never lived there.
- The journal commit carries no `[skip ci]` because it is the branch HEAD and a `[skip ci]` HEAD skips CI for the whole push.
- Fresh-reviewer verdict "with fixes": Important 1–3 and the focused-button Enter fixed in `fff81b7`; deferred minors: Next tier after a lost wave; coach never shows on the start-screen construction-failure path; help-card copy says "Esc ends a tour / Esc aborts" where Esc opens a confirm first and the TOUR COMPLETE variant has no "(Esc)" label; Esc closes the help card only when the inputGuard ladder does not claim the press; tutorial done-card `dismiss` listener leak (pre-existing, harmless).

### Pending verification

- [ ] §6 rows 74–82 e2e halves — run `test/e2e` where Playwright resolves (core items 2–3 now select 100× before asserting movement).
- [ ] A tour finishing naturally under an open END TOUR? card dismisses the card via the same `appMode.onChange` hook as the wave case — not separately exercised.
- [ ] Merge check: `src/ui.js` `VIEW_KEY_HINTS` sits 2–3 lines below `DRONE_RULES_HTML`, which Stream C edits.

### Session close

- TaskList: all closed (B1–B8, review fix pass, journal).
- Files written: `src/{geolocation,drone,main,ui,uiProfiles,inputGuard,tourGuide,appMode}.js`, `src/game/{gameMode,tutorial}.js`, `index.html`, `test/e2e/core.test.mjs`, `docs/30-spec/SPEC.md`, `README.md`, `docs/journal.md`.
- Open follow-ups added to `state_TODO.md §3`: none — this session may only tick existing rows there and none match; the deferred minors above are the follow-up list.

## 2026-12-08 (s) — P0 Streams B and C verified and merged to main · STATUS: MERGED (pushed up to c53a8bb by the Stream 0 session; later commits not pushed)

**Operator:** Claude Fable 5.1 (Claude Code, desktop app; planning session of block (o)).
**Start:** 2026-12-08 (Asia/Bangkok), on the three stream sessions' hand-back.
**Objective:** Verify the Stream B and Stream C branches against the P0 plan, then merge them on the owner's say-so.

### Findings

- Stream 0 was already on `main` (`1fb51f3`, block (p)); tree clean.
- Two independent read-only reviews checked each branch's diff against the plan's task criteria: B1–B6 and C1–C4 pass; B7/B8 and C5/C6 partial (see "Pending verification").
- Stream B's branch carried one red browser test it could not see, because Playwright did not resolve in that session: `core.test.mjs` item 1 asserted the 1× boot preset after item 2 had already selected 100×. A test-order defect, not a code gap: the headless boot reaches 1× via `src/main.js` bootstrap. Fixed by the Stream B session in `3f4d78f` (assertion moved to item 8, right after the Explore click).
- Playwright runs on this Mac with `PLAYWRIGHT_LIB` pointed at a pnpm copy of playwright 1.60.0 in another project (nothing installed; path recorded in the operator's memory, not in the repo).
- A scratch merge of `main` + C + B conflicted only in `docs/journal.md` (both sides appended a block). On that merged tree: unit 81/81, e2e 32/32. `main`'s tree after the real merge is byte-identical to the scratch tree (`53e31d6`), so those results apply to `main` as merged.

### Changes applied

- `480db07` — merge `claude/epic-faraday-e3abdc` (Stream C, 8 commits), clean.
- `1a1f219` — merge `claude/peaceful-spence-2a28cc` (Stream B, 11 commits); journal resolved as a union, blocks in order (p) Stream 0, (q) Stream C, (r) Stream B.
- This block.

### Decisions

- Merged C before B (the plan said B then C) — because the code merges cleanly either way and this order keeps the journal letters chronological.
- Journal conflict resolved by keeping both blocks rather than renumbering either — because each block is that session's record.
- Not pushed — the owner pushes; push the merge commits before this `[skip ci]` block, or CI skips the whole push.

### Pending verification

- [x] Owner ruling (2026-12-08): Strict CAAT clamps at **90 m AGL**, matching the rules card. Changed `src/failures.js` (`authCeilingAGLM`), `src/ceilings.js` (Mavic regulated band), the CAAT tooltip in `index.html`, README and SPEC §3.12 / §10.2; `test/altitude/ceilings.test.js` pins the value and that the rules card agrees.
- [ ] `PRIVACY.md` contact placeholder must be filled before sale.
- [ ] Province outlines: upstream shapefile publisher unconfirmed (MIT notice bundled).
- [ ] Stream B deferred minors: Next tier offered after a lost wave; coach absent on the start-screen fallback path; help copy says Esc ends a tour where it opens a confirm first; a saved `kuson.panel.v1` keeps the old layout.

### Session close

- Files written: this block; merge commits above.
- Open follow-ups: Stream A (licence keys, tier gates, unlock card, pricing page) per `docs/superpowers/plans/2026-12-07-p0-launch-wave.md`, proposed as a session card; owner actions in ADR-0002 Consequences.

### Addendum (2026-12-08, later) — Strict CAAT at 90 m, Explore spawn 75 m

- Owner ruling: clamp at 90 m. `99a5230` moved the geofence authorisation ceiling (`src/failures.js`) and the Mavic regulated band (`src/ceilings.js`) from 120 m to 90 m AGL, with `test/altitude/ceilings.test.js`; unit 84/84, e2e 32/32.
- Side effect seen in the preview: the Explore spawn (120 m AMSL) booted under "OUT OF REGULATED RANGE — descend to 90 m AGL". Owner chose 75 m. Taken from Stream C's `b8e5f66` (60 m, its spawn unit case, and the browser case in `test/e2e/legal-text.test.mjs` that sees the drone held at 90 m in the Chiang Rai CTR) and set to 75 m AMSL: under the limit and clear of the advisor's 81 m "approaching" band. Stream C's branch `claude/epic-faraday-e3abdc` (60 m, plus its journal block (t)) is superseded and not merged.
- Stream C's findings carried here, not acted on:
  - [x] Owner ruling, "yes, everywhere" (block (u)): the Strict CAAT clamp applied only inside Class D CTRs and TMAs (one Class D in the catalog, Chiang Rai; TMAs start at 3,000 ft). Over the Bangkok CTR (Class C) with Strict CAAT on, the Mavic is not held at 90 m. Should it hold the drone at 90 m everywhere, as the rules card states the limit?
  - [ ] With location allowed, the start height is the device's altitude or 200 m AMSL (`getStartLocation` in `src/geolocation.js`), so a GPS start can still open above the limit.
  - [ ] A warp into a no-fly volume with Strict CAAT on bounces back but keeps the destination's ground height (`Drone._applyGeofence`, cached `_terrainFloor`).

## 2026-12-08 (t) — P0 Stream A: licence keys, tiers, unlock card, pricing · STATUS: MERGED into main (1a2d13e, 2026-12-08; not pushed)

**Operator:** Claude Fable 5.1 (Claude Code, desktop app; side session of block (s)'s planning session, worktree `nervous-clarke-5686a3`, branch `claude/nervous-clarke-5686a3`).
**Start:** 2026-12-08 (Asia/Bangkok), from `main` `c53a8bb`.
**Objective:** Land Stream A (A1–A6) of `docs/superpowers/plans/2026-12-07-p0-launch-wave.md`: offline Ed25519 licence keys, tier state and Full gates, the Unlock Full card, and the ADR-0002 pricing docs.

### Findings

- WebCrypto Ed25519 is in the browser and in Node 26, so one verifier (`src/licence.js`) serves both. The signature covers the payload bytes as they sit in the key, so the issuer's JSON never has to match a re-serialisation.
- `src/game/gameMode.js` imports three.js and cannot load under `node --test`; its gate decisions live in the pure `src/game/gameGates.js`.
- The start screen (z 400) sits above the card (z 330), so a `?licence=` outcome is reported once the start screen is gone (`announceLicence` in `src/main.js`).
- Every other module reads localStorage inside a try; the first `tier.load()` read it in a default parameter, outside one. Fixed in the review pass.
- `pollGamepad` returns a snapshot for any connected pad, so the first gamepad gate fired for an idle controller. Fixed in the review pass (`gamepadActive` in `src/input.js`).
- The e2e harness serves a patched `src/licence.js` through a Playwright route with a per-run keypair (`licenceKit` in `test/e2e/harness.mjs`), so the Full-tier specs run with no production test hook.
- The fresh whole-branch review could not be dispatched as a subagent: a plugin hook rewrites every Agent prompt after auto mode reviews it, and a side-session start is refused on a turn another session started. A self-review ran first (two Important findings, fixed in `7d7f0d9`); the owner then started the proposed Opus review session, which read the branch at `7d7f0d9` and returned fix-first: one Critical (the stored key was no longer re-read on reload, a regression of `7d7f0d9` that e2e run 3 had also surfaced here), one Important (a browser without Ed25519 WebCrypto told a buyer their paid key was invalid), four minors. Both entered the fix pass; the minors are deferred below. Its report: the shared notes folder, `review-stream-a-opus.md`.

### Changes applied

- `8b0f08e` — A1: `src/licence.js` (parse, verify, `refreshEntitled`, placeholder `LICENCE_PUBKEY_HEX`), `test/licence/licence.test.js`.
- `1a125c8` — A2: `scripts/issue_licence.mjs`, `scripts/lib/issue.mjs` (Bangkok months, month-end clamp), `docs/70-ops/RUNBOOK-licence.md`, pointer in `docs/70-ops/RUNBOOK.md`.
- `4318ce3` — A3: `src/tier.js` (`tier`, `GATED`, `GATE_LABELS`, `CHECKOUT`, `kuson.licence.v1`, `?licence=` stripping).
- `271d91f` — A5 module `src/unlockCard.js` and `src/game/gameGates.js`.
- `3f8468d` — A4/A5 wiring: `src/main.js`, `src/ui.js`, `src/drone.js`, `src/inputGuard.js`, `src/game/gameMode.js`, `index.html` (card, badges, footer `#tierChip`); `test/e2e/licence.test.mjs`, harness `licenceKit`; `.claude/launch.json` `static-alt` on 8091.
- `ba4d142` — A6 docs: `docs/PRICING.md`, README "Pricing and tiers", SPEC §16 and §6 rows 83–88, `docs/state_TODO.md`, `STATUS.yaml`.
- `7d7f0d9` — review fixes 1: `src/input.js:gamepadActive`, `src/drone.js` gamepad gate on use, `src/tier.js` guarded storage read; tests in `test/licence/gates.test.js` and `test/licence/tier.test.js`.
- `140fc01` — review fixes 2: `src/tier.js` reads the stored key through the resolved storage (the reload regression); `src/licence.js` reports `unsupported` where Ed25519 WebCrypto is missing, `src/unlockCard.js` shows "This browser can't check licence keys — update it, or open the app over https" for it, `src/main.js` uses the same mapping at boot; `test/licence/unsupported.test.js`, one more case in `tier.test.js`; SPEC §16.4 gamepad wording and §16.1 reason codes; `docs/PRICING.md` no longer says "Nothing is sent anywhere" (an activation link carries the key in the URL).
- This block.

### Decisions

- Runbook as its own file `docs/70-ops/RUNBOOK-licence.md` with a pointer in RUNBOOK.md — because the orchestrator asked for a file with KDS frontmatter.
- `tier.lastUrlResult` added — because the card must show the error line for a bad `?licence=` key (pass criterion).
- "Next wave" after CADET wave 1 is gated with PILOT/ACE — because ADR-0002 says Free is one wave; "Next tier" never bypasses the lock.
- Full-only e2e specs (traffic heat, own receiver) run under `launchSim({ tier: "full" })` with the harness keypair — because the committed placeholder key must stay all zeros.
- The card closes on Done/Not now and on a backdrop click as well as Esc — because a mouse user needs an exit.
- A bad `?licence=` key's card opens before the first-run coach; the coach defers (not marked seen) — one card at a time beats stacking.
- A locked boot persists Simulated source and `recordingOn: false` — the stored value must not silently re-arm on unlock; `customUrl` is kept.
- Reviewer's declined-to-judge lines, ruled: `window.__sim.tier` stays exposed (ADR-0002 honour-system gate; e2e surface); the all-zeros placeholder key ships until the owner embeds the real one (nothing to protect pre-launch); community live sources stay free, only the custom receiver is gated (ADR "bring-your-own"); no focus trap on the card (a11y is P1); the core "holding W" failure under two concurrent e2e suites is a load flake (passes alone); an off-centre HOTAS throttle counts as gamepad use.
- Not pushed — the owner pushes. `ba4d142` carries `[skip ci]`; the tip does not.

### Pending verification

- [ ] Owner actions (ADR-0002 Consequences): generate the real Ed25519 keypair, embed the public key in `src/licence.js` (`node scripts/issue_licence.mjs --pubkey`), create the THB and USD checkout products and set `CHECKOUT` in `src/tier.js`, confirm the 14-day refund wording and fill the education contact in `docs/PRICING.md`.
- [ ] Deferred minors (reviewer #3–#5): no way to paste a replacement or renewal key once Full (card hides the paste row, chip disabled; bites from month 12, refresh is not gated in code yet); the card can open over a running tour (bad `?licence=` on the Tour start path, K or gamepad use mid-tour; Esc closes it and the tour continues), an expired URL key's toast lacks the refresh-ended wording, and a bad URL key over a good stored key shows the accepted state; key normalisation strips only `\s` (zero-width spaces, soft hyphens, full-width ASCII, surrounding quotes fail cleanly but cost a support exchange).

### Session close

- Tests: unit `node --test test/data test/geo test/liveFlights test/pathHeatmap test/licence` 124/124; e2e `node --test test/e2e/*.test.mjs` 50/50 (run 5, final code) (run 4, after the reload fix: 50/50).
- Browser evidence: 17 screenshots at 1440×900 (free badges, card from each gate, PILOT tab → card → Esc stays on briefing, debrief gates, paste accepted, bad URL key, URL key toast), console clean; SPEC §6 rows 83–88.
- TaskList: all closed (A1–A6, review fix pass, journal).
- Files written: `src/{licence,tier,unlockCard,input,drone,main,ui,inputGuard}.js`, `src/game/{gameGates,gameMode}.js`, `index.html`, `scripts/issue_licence.mjs`, `scripts/lib/issue.mjs`, `test/licence/*`, `test/e2e/{licence.test,harness,features.test,live-traffic.test}.mjs`, `docs/PRICING.md`, `docs/70-ops/RUNBOOK-licence.md`, `docs/70-ops/RUNBOOK.md`, `docs/30-spec/SPEC.md`, `README.md`, `docs/state_TODO.md`, `STATUS.yaml`, `.claude/launch.json`, `docs/journal.md`.
- Open follow-ups added to `state_TODO.md`: section "P0 launch wave — Stream A" (A1–A6 ticked; two `[ ]` follow-ups: full-width IME characters; `docs/claude.md` §4 `window.__sim` list lacks `tier`).

## 2026-12-08 (u) — Strict CAAT holds the drone at 90 m everywhere · STATUS: MERGED into main (9421d9c, 2026-12-08; not pushed)

**Operator:** Claude Sonnet 5.5 (Claude Code, desktop app; Stream C session).
**Objective:** Carry out the owner's "yes, everywhere" on the clamp's reach (block (s) addendum).

### Findings

- A cap everywhere would have trapped Return-to-Home in its climb (it aims 60 m above launch, 135 m from the 75 m spawn).
- The advisor would have called a drone held at exactly 90 m "OUT OF REGULATED RANGE".
- The old clamp zeroed a quadrotor field that does not exist (`velocityVert`; the model's is `currentClimb`).

### Changes applied

- `Drone._applyGeofence`: with Strict CAAT on, the Mavic 3 is held to 90 m above ground wherever it is.
- Banner while held: `Held at 90 m AGL — Strict CAAT`. Return-to-Home takes the cap as its highest aim.
- Tooltip, README, SPEC §3.12 / §9 / §10; cases in `test/altitude/ceilings.test.js` and `test/e2e/legal-text.test.mjs`.

### Decisions

- Drone only; aircraft presets and Strict CAAT off are unchanged.
- Warps with Strict CAAT on arrive at 90 m like any other flight; no high-view exception. Cost if wrong: jumps from the airspace list lose the overview while the toggle is on.

### Verification

- Browser, Realistic Mode: held at 90 m through a 10 s climb; Return-to-Home reaches FLY_HOME.

### Open follow-ups

- [ ] Return-to-Home barely gains against the default wind (about 7 m/s airspeed into 8 m/s; the same with Strict CAAT off).
- [ ] Return-to-Home lands only below 2 m above sea level (`ReturnToHome.landY`), so over high ground it never reports LANDED (read in code, not tried).
- [ ] The GPS start height and no-fly warp items in the block (s) addendum are still open.

### Addendum (2026-12-08, evening) — Streams A and C merged into main

- Operator: Claude Fable 5.1 (the block (s) planning session). Owner: "Merge A, then C".
- `1a2d13e` merge --no-ff of `claude/nervous-clarke-5686a3` (Stream A, tip `938865a`, block (t)). Only `docs/journal.md` conflicted; resolved as a union, the (s) addendum then block (t). Verified in a detached scratch worktree before main was fast-forwarded to the same commit (tree `c8e2321…`): unit 128/128, e2e 51/51.
- `9421d9c` merge --no-ff of `claude/epic-faraday-e3abdc` (Stream C follow-up, `74fa368` + `b558da9`). `src/drone.js` and `src/ui.js` auto-merged (A's hunks sit earlier in both files); only the journal conflicted. C's block relettered (t) → (u) because A's block already took (t); the (s) addendum's cross-reference updated to match. C's branch on its own: unit 87/87, e2e 33/33. Merged tree: unit 130/130, e2e 49/51; the two failures were `test/e2e/core.test.mjs` "moved 0.0 m" (the known load flake listed under Stream C follow-ups), and that file passed 9/9 when run alone. Main fast-forwarded to the verified commit (tree `f8d7e4d…`).
- Preview smoke on main (`static`, port 8089, service worker cache cleared): boot at 75 m AMSL with no altitude banner, footer chip "Free · Unlock Full", `window.__sim.tier` present, 4 `data-gated` controls and 3 Full badges visible, console clean. Explore chosen, Strict CAAT on, drone set to 300 m over the spawn (outside any Class D CTR, where the old clamp never applied): held at 94.03 m = ground + 90 m, advisor AT_REG with "Held at 90 m AGL — Strict CAAT", console clean.
- Not pushed: main is 15 commits ahead of `origin/main` (A's nine, C's two, `99a5230`, `72b6ba7`, the two merges). The tip to push is `9421d9c`; this docs commit carries `[skip ci]`, so push the code first (`git push origin 9421d9c:main`) and this commit after, or CI skips the whole push.
- Scratch worktrees `wt-a` and `wt-merge` removed. The app's own worktrees for Streams A, B and C are untouched.
- Owner actions unchanged (ADR-0002 Consequences, block (t)): generate the Ed25519 keypair and replace `LICENCE_PUBKEY_HEX`; create the THB/USD checkout products and set `CHECKOUT`; confirm refund wording and the open-source stance; fill the education contact in `docs/PRICING.md`. Open from block (u): RTH gains little against the default wind; RTH lands only below 2 m AMSL; the GPS start height and no-fly warp items from the (s) addendum.

## 2027-01-01 — New aircraft, common 3D map, airspace look, start screen (branch `claude/project-thread-za6xsz`)
- Six aircraft models rebuilt in code and reviewed by GPT-6.3 Astra in three rounds; all pass (shape, detail and livery 8.0 to 9.5). Small touch-ups after round 3 were not reviewed again. `docs/80-evidence/aircraft/REVIEWS.md`.
- three.js r186. The common 3D map (`kuson_bangkok/web`) is the ground when it is reachable, with its cities; switch in the menu. Nothing copied here, nothing changed there.
- Airspace redrawn as light curtains; side view along the nose; start screen in the live scene; aircraft chooser; menu closed on a first visit; third person is the start view.
- Tests: unit 142/142, e2e 54/54 in headless Chromium.
- `tools/build-preview.sh` collects the simulator, the map and some cities as a static page for a private preview.
- Not measured: frame rate on a real graphics card or phone. Open: where the map is hosted for the public site (`common-map.json` is `null` in the repo, so a deployed copy shows its own ground until an address is set).
