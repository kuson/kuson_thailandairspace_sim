---
id: launch-audit-2026-10-20
title: Launch Readiness Audit — Thai Airspace Sim (US$20 release decision)
class: report
version: 1.0.0
status: active
updated: 2026-10-20
owner: kuson
applies_to: [index.html, src/, data/, docs/30-spec/SPEC.md]
supersedes: []
superseded_by: []
---

# Launch Readiness Audit — Thai Airspace Sim

**Date:** 2026-10-20 (Asia/Bangkok)
**Role:** Gaming Software Director pre-release audit, run from five reviewer personas
**Build audited:** `main` @ `eace014` (2026-08-28) plus the uncommitted working tree (airspace data-accuracy pass, journal blocks (l) and (m))
**Decision requested:** release at US$20?
**Decision taken (2026-12-07):** the owner adopted §9.2 (free tier + ฿349 / US$9.99 Full unlock + education site licence) — recorded in `docs/40-decisions/ADR-0002-launch-pricing.md`; the P0 wave is planned in `docs/superpowers/plans/2026-12-07-p0-launch-wave.md`.

---

## 1. Verdict

**Not ready for a paid US$20 launch in its current state. Ready for a free public beta after one short fix wave; a paid tier is realistic after the P0 and P1 gates in §10.**

The product is genuinely good at its core job: nothing else on the market lets a learner fly through Thailand's real airspace volumes in 3D, and the identify cards, tours, legend and strict-CAAT geofence teach the subject well. The problems are not in the simulation. They are in first-run flow, exit paths that strand the user, a settings panel that buries the learning content, a hard-coded rules card that is wrong for Thailand, and four commercial-licence questions that a paid launch would trip over.

| Question asked | Short answer |
|---|---|
| Does the UI make sense screen to screen? | Start screen and game briefing: yes. Explore first-run, tour exit, tutorial exit, game exit: no, the user is left lost (§5). |
| Is clutter confined to advanced users? | No. The default Explore screen opens a 843 px block of 20+ display toggles, while the Legend and Rules are collapsed below the fold (§6). |
| Enough polish for the category? | Rendering and instruments: above category. Onboarding, copy, a11y, metadata and exits: below. (§7) |
| Does it fill a real market gap? | Yes, a clear one (§3). |
| Best price? | Not US$20 one-time at launch. Free Explore tier plus a one-time Full unlock at ฿349 / US$9.99, and a per-site education licence (§9). |
| Target markets? | Thai drone pilots facing the 2025–26 CAAT rules, Thai aviation students and training organisations, then international sim hobbyists (§9). |

---

## 2. What was audited and how

- **Live walkthrough** in the built-in browser at 1440×900 and 375×812, through Start → Explore → Help → Identify → Express tour → End tour → Play → Tutorial → Skip → Briefing → SCRAMBLE wave → Escape → Abort, plus the panel's Info group. Screenshots are in this session's tool results; none are committed.
- **State checks** via the supported debug surface `window.__sim` after each transition (tour running flag, game state, panel group layout, default speed preset).
- **Tests run today:** `node --test test/data/*.test.js test/pathHeatmap/*.test.js` → **49/49 pass** (includes the 9 new, uncommitted catalog-invariant tests). The headless e2e suite (27 tests, green at the last commit per journal (k)) was **not** run: Playwright is not resolvable on this Mac and the repo rule forbids installing it ad hoc.
- **Console:** zero errors or warnings across the whole walkthrough.
- **Docs digest** of SPEC.md, state_TODO.md, journal.md (last three blocks + uncommitted additions), the Betterment/Facelift/Shebang reports and the tour JSON, by a read-only sub-agent.
- **Market research** by web search on 2026-10-20; sources in §11.

Two environment notes. The preview launch config hard-coded port 8080, which another local project already holds, so `.claude/launch.json` now uses 8089. And `data/airspaces.json`, `scripts/build_airspaces.py`, `scripts/data/curated_prd.json`, `test/data/airspaces.test.js`, the e2e harness and several docs are **uncommitted, seven weeks old, and only exist in this working tree** (§4.5).

---

## 3. Market gap

### 3.1 Landscape (as of 2026-10-20)

| Tier | Product | What it does | Price | Why it does not close the gap |
|---|---|---|---|---|
| Direct | None found | — | — | No shipping product lets a learner fly inside real airspace volumes in 3D for any country. The closest are a personal web demo (Telesens, desktop Chrome only, US) and an AR app gated behind a paid training course (AV8 AiRSpace). |
| Indirect, learning | Airspace Ace (iOS), Part 107 Drone Pilot Prep (iOS), Aero Trainer physical 3D model | Quiz on US sectional charts; a plastic Class B model | Free–IAP; US$59–92 for the model | US-only, 2D, no flight, no Thailand |
| Indirect, drone sims | Drone Scout, Liftoff, Velocidrone, DRL Simulator | Flight feel and racing; Drone Scout adds a US no-fly map | US$9.99–22.65 | Physics and tracks, not airspace structure; no Thai data |
| Indirect, ATC games | Endless ATC (97% positive, ~500 reviews) | Casual radar ATC | US$6.99–7.99 | 2D radar; teaches sequencing, not airspace geometry |
| Adjacent, EFB | ForeFlight (3D terrain preview on Premium), Garmin Pilot, SkyDemon | Flight planning with charts | US$110–390 / year | Professional tools; airspace is drawn flat on charts; no Thai AIP in most tiers; nothing for a learner |
| Substitute, Thailand | CAAT UAS Portal app, DJI Fly Safe GeoZone, printed AIP | Mandatory 2D zone map and flight registration | Free | 2D, regulatory, no teaching layer; users report the portal is Chrome-only and buggy; CAAT held a public consultation on its future in July 2026 |
| Substitute | Doing nothing / YouTube / a CAAT 40-question test cram | — | Free | This is the real competitor for a hobbyist |

### 3.2 The gap

**A learner-grade, 3D, flyable model of a specific country's real airspace, with the local drone rules attached, at consumer price.** Every existing product is either 2D (charts, zone maps, quizzes), a physics sim without airspace, a professional tool priced per year, or US-only. Thailand has a fresh regulatory driver that makes the gap time-sensitive:

- Since 30 June 2025 all drone and operator registration runs through the CAAT UAS Portal; since mid-2025 every flight is registered in the app and restricted zones need advance RTAF permission.
- From 17 May 2026 "Specific category" operations (commercial filming, surveys, restricted areas) require CAAT-approved training covering aviation law, air traffic regulations and risk management. Approved training organisations (for example DTI-UTC) now need airspace teaching content.
- CAAT and Boeing signed (1 Sept 2026) a national roll-out of competency-based training across Thai flight schools; CATC alone graduated 2,242 people in 2023.

### 3.3 How well the product fills it

| Capability a learner needs | This product | Nearest alternative |
|---|---|---|
| See airspace as volumes with floor and ceiling | **Strong** — 144 extruded volumes, floor/ceiling labels, altitude tape with CAAT 90 m line | Absent everywhere else |
| Fly into and out of them and get told what happened | **Strong** — inside chips, predictive NEXT chip, tiered geofence, strict-CAAT mode | Absent |
| Learn what each volume is | **Strong** — Identify cards, legend, tour narration, AIP/approx badges | Quiz apps (2D) |
| Thai data | **Adequate** — AIP 2025-08-07 AIRAC; 124 of 144 volumes flagged approximate; FIR, airways, VFR routes and NOTAMs absent | CAAT portal map (2D, current) |
| Thai rules | **Weak** — one hard-coded, undated card with an error (§4.3) | CAAT portal |
| Thai language | **Absent** | CAAT portal (Thai) |
| Fun / retention | **Adequate** — Sky Guardian typing game, 3 tiers, escalating waves | FPV sims, Endless ATC |
| Works on a phone | **Absent** — desktop gate | All substitutes |

The gap is real and the product covers the hardest two-thirds of it (3D volumes, flight, identification) better than anything found. It under-covers the easy third that buyers will judge first: current rules, Thai language, and a phone.

---

## 4. Persona walkthroughs

Severity key: 🔴 user is lost or misled · 🟡 friction · 🟢 polish.

### 4.1 Student (upper-secondary or first-year aviation student, no prior sim experience)

What they see: a crisp start card with three choices. Pressing **1/2/3 only highlights**; Enter confirms, which the card does not say (verified: `3` highlighted Play, nothing started until Enter). Choosing Explore drops them at 200 m inside Bangkok CTR and VTR1, so the first frame is a wall of purple hatching with an "ADVISORY" banner and a right-hand panel of toggles. No prompt says "press W" or "click to look around". The controls hint has already auto-collapsed because its 5 s timer starts before the start screen is dismissed (`src/ui.js:284,2351` vs `src/main.js:534,777`). The "?" opens a 230-word paragraph of key bindings; Esc does not close it.

- 🔴 **Default speed is the 100× UFO preset** (`src/drone.js:928`): 10 000 km/h. One tap of W and the student is in another province. Already rated High in `docs/afterbettermentreport.md:111` on 2026-06-01; still unchanged.
- 🔴 **No first-run guidance in Explore.** The only tutorial is inside the game briefing (`src/game/gameMode.js:309`).
- 🟡 Help is a wall of text, not a card per task ("Fly", "Look", "Identify", "Tour").
- 🟡 The Legend, the Thailand drone rules and the airspace list are the last, collapsed group of the panel, 1 216 px down a 779 px body.
- 🟢 Title bar still says "(Phase 1)". No favicon, no meta description.

Verdict: a student who picks **Tour** first has a good 5 minutes. A student who picks **Explore** first has a 50/50 chance of bouncing.

### 4.2 Gamer

What they see: Play → a well-designed briefing (mode tabs, CADET/PILOT/ACE, four-bullet rules, "First time? 60-second tutorial (T)", Begin/Cancel). In-wave the explore UI hides cleanly, a TARGET chip with bearing, range, timer and AUTOPILOT appears, and the ATC voice line reads naturally ("1 contact — Surat Thani TMA, bears 196° for 289 nm, angels 7").

- 🔴 **Tutorial → Esc strands the player.** Skipping the tutorial does not return to the briefing; it dumps the player into Explore with the game in `IDLE` and no way to start it again short of a reload (`game.start()` has one caller, `src/main.js:780`). Verified by state read.
- 🔴 **Abort → Explore, no debrief, no "play again", no route back to the game.** Same root cause.
- 🟡 **Esc semantics contradict the label.** During a wave Esc opens "ABORT MISSION? — Continue / Abort (Esc)". Pressing Esc again *continues* (dialog dismissed, timer kept running). The button must say "Continue (Esc)" or Esc must abort.
- 🟡 The first CADET target is 289 nm away with a 1:23 timer, which only works with boost or AUTOPILOT; neither is explained in the briefing.
- 🟢 The game's UFO fiction will put off the professional personas but is right for this one.

Verdict: the game loop is the most polished flow in the app, but every exit from it is a dead end.

### 4.3 Airspace learner (Thai hobby drone pilot registering with CAAT)

What they see: the Express tour is excellent teaching: "That red drum is the Bangkok CTR, a 35 NM cylinder… CAAT expects ≥9 km from any airport, and this zone is much bigger than that." Identify cards give base/ceiling in metres and feet. Strict CAAT mode clamps the Mavic to 120 m AGL and snaps it out of no-fly zones.

- 🔴 **The rules card is wrong for Thailand and undated** (`src/ui.js:45-55`). It says "Register every drone >250 g". Thai practice requires CAAT registration for any camera-equipped drone regardless of weight, and NBTC registration for all; the 250 g threshold is a UK/EU rule. It omits the 2025 UAS Portal per-flight registration, the ฿1 000 000 third-party insurance minimum, and the May 2026 Specific-category training requirement. For a paid learning product this is the single most damaging credibility issue.
- 🔴 **End tour leaves them stranded** at 40 000 ft over Sattahip at 100× with the panel header still reading "Airspace Tour · In flight" (verified: `tour.running === false`). No "Return to Bangkok" or "What next" card.
- 🟡 Full tour: 28 stops, but stop `VTBS-CTR` (`data/airspaceTour.json:167`) points at an ID removed in May 2026 and is silently skipped; dwell time totals ~11 min, not the advertised "~22 min".
- 🟡 No Thai language anywhere; Nominatim is forced to English (`src/geocode.js:49`). A Thai hobbyist reads the AIP in English, so this is survivable for v1, but it caps the market.
- 🟡 "ADVISORY — controlled airspace within 5 NM" is shown permanently at the spawn point, which is already *inside* the CTR; the banner should say so.
- 🟢 86% of volumes carry the "approx" badge. Honest, and correct, but a paid product needs the on-screen reminder that `state_TODO.md:365` has been asking for.

Verdict: this persona gets the most value and is the most likely to pay, and the rules card is what they will screenshot into a Facebook group.

### 4.4 Real pilot / ATC reviewer

A professional will check the model against ENR 1.4, 2.1 and 5.1 and the live sky.

- 🟡 **Type and class are conflated.** The legend lists CTR, TMA and "Class D" as parallel categories. CTR/TMA are airspace *types*; Thai CTRs and TMAs carry Class C or D per ENR 1.4. A pilot will ask "which class is this CTR?" and the card does not say. Fix: add `class` to the identify card and rename the category "Class D (other)".
- 🟡 **Vertical model is simplified**: UNL drawn at 60 000 ft; stacked strata merged to the envelope (VTD18-1/-2, VTD40-1, VTD50); two polygons self-intersect (VTD20, VTR68); 13 volumes still close on a straight line where the AIP says "along the border". All documented in `state_TODO.md:378-396`, none surfaced in the UI beyond "approx".
- 🟡 **Missing layers a pilot expects**: FIR boundary, ATS routes, VFR corridors, the Bangkok helicopter routes, NOTAM/TFR, ATZs of smaller aerodromes.
- 🟡 **Data age**: AIRAC 2025-08-07 is fourteen months old. There is no refresh cadence, no "data as of" line in the UI, and `README.md` and `SPEC.md:579` still cite the 2020/2021 cycles.
- 🟡 The committed build still ships the old parser's vertical limits on 55 volumes (for example VTR68 at 60 000 ft instead of 15 000). The fix is in the uncommitted tree.
- 🟢 Instruments are credible: altitude tape with reference bands, attitude indicator, HDG tape, kt/ft/NM toggle, wind crab on the minimap. An ATC reviewer will enjoy the live ADS-B overlay and the traffic-heat recorder; they will also note that the "ATC voice" is speech synthesis reading game lines, not phraseology.
- 🟢 The disclaimer is present in the footer, README and data metadata. Keep it.

Verdict: usable as a teaching aid with the caveats above; not citable. A professional reviewer will respect the honesty of the approx badges and distrust the rules card.

### 4.5 Developer reviewer

- **Architecture:** no build step, ES modules + importmap, one runtime dependency (three@0.170.0 from unpkg, `index.html:1628`). 22 647 lines in `src/`; `src/ui.js` is a 3 290-line monolith. No linter, no formatter config, no CI workflows (`.github/` absent). Last tag `betterment7-complete`; no release versioning.
- **Tests:** 49 unit/data tests green today; 27 e2e tests green at last commit but need Playwright on the module path. The data test rewrites `data/airspaces.json` in place and restores it (`test/data/airspaces.test.js:187-190`), which is why that file's mtime is today.
- 🔴 **Seven weeks of uncommitted work** (journal (l), (m); `git diff --stat`: 9 files, +2 017 / −287). It is the correction of 22 geometries and 55 vertical limits. It exists only on this disk. Commit it, run the e2e suite against the new catalog, and tag.
- 🔴 **Commercial-licence exposure** for a paid product:
  - CARTO basemap tiles: the free key is for non-commercial use; CARTO states commercial projects "may be asked to move onto a commercial agreement". A reseller quote puts that at ~US$20k/yr. Switch to self-hosted or OpenFreeMap/Protomaps tiles before charging money.
  - airplanes.live REST API is labelled "Non-Commercial Use"; adsb.fi's public API is personal, non-commercial, attribution required. Live flights must become an opt-in "bring your own feeder/key" feature or be removed from the paid SKU.
  - Nominatim: acceptable for moderate end-user-triggered use only; the app's periodic Amphoe/Province lookup is exactly the "periodic requests" the policy discourages. `state_TODO.md:366` already asks for a bundled offline lookup.
  - Repository is **public, MIT, 0 stars**. Anyone can host the full product free. Either keep it open and sell hosting + content + licence (recommended), or make it private before announcing a price.
- 🔴 **No privacy notice** although the app requests geolocation and sends coordinates to Nominatim and (opt-in) to ADS-B services. Thailand's PDPA applies to a paid consumer product.
- 🟡 Runtime dependency on a third-party CDN for the renderer. Vendor three.js (one file, pinned) so a paid product cannot go blank when unpkg is slow or blocked.
- 🟡 Accessibility: the three start-screen buttons have no accessible name; all 20+ panel checkboxes announce as "on"; 13 `aria-` attributes in the whole shell; no `prefers-reduced-motion` handling; game requires keyboard typing and mouse aim with no alternative.
- 🟡 Doc drift: `SPEC.md:15` says Betterment-2 in progress; `SPEC.md:422` says OSM tiles (code uses CARTO); `SPEC.md:40` lists terrain as out of scope (shipped); `STATUS.yaml` says health green and does not mention the uncommitted pass; `state_TODO.md:341-343` boxes are stale.
- 🟢 Debug surface, frame logger (`?debug=1`), headless e2e rig, JSON schema for the catalog and the journal discipline are better than most indie projects of this size.

Verdict: solid engineering with one dangerous habit (large uncommitted work) and a set of licence questions that are cheap to fix now and expensive to fix after a launch post.

---

## 5. Screen-to-screen flow audit ("is the user ever lost?")

| From → To | Clear next step? | What goes wrong | Fix |
|---|---|---|---|
| Load → Start screen | ✅ | Number keys only highlight; Enter not advertised | Make 1/2/3 activate; add "Enter to confirm" caption |
| Start → Explore | ❌ 🔴 | Spawn inside CTR+VTR1 at 100×; no "press W / click to look"; help collapsed | Spawn at 1× Mavic on the Chao Phraya at 120 m looking at the CTR wall; show a 3-card first-run coach (Fly · Look · Identify) once |
| Explore → Help (?) | ⚠️ 🟡 | 230-word paragraph; Esc does not close; overlaps Identify cards and tour card | Replace with a grouped key card; close on Esc; hide while a tour/identify card is up |
| Explore → Identify (I) | ✅ | Cards avalanche at country scale (known, afterbetterment #5) | Cap at 3 + "n more" (already partly done: "+1 more — expand") |
| Explore → Express tour | ✅ | Help hint stays visible under the narration card | Tour profile should hide `controlsHint` |
| Tour → End tour | ❌ 🔴 | Stranded at 40 000 ft at 100×; panel header stays "In flight" | On end: reset panel title; show "Tour ended — Return to Bangkok · Explore here · Play" card |
| Tour → natural finish | ✅ (per code) | "Welcome to Explore" stop exists | Verify in browser (not reached in this audit) |
| Start → Play → Briefing | ✅ | Best screen in the app | — |
| Briefing → Tutorial → Esc | ❌ 🔴 | Lands in Explore, game IDLE, no re-entry | Esc returns to Briefing |
| Briefing → Begin → Wave | ✅ | Boost/AUTOPILOT needed for 289 nm in 1:23, not explained | Add one line to the briefing; first CADET target within 50 nm |
| Wave → Esc | ⚠️ 🟡 | Dialog says "Abort (Esc)" but Esc continues | Relabel or rebind |
| Wave → Abort | ❌ 🔴 | Explore, no debrief, no replay, no Play entry | Show debrief with "Retry · Next tier · Explore" |
| Explore → Play (any time) | ❌ 🔴 | Impossible without reload | Add Play to the panel TOUR group and to a top-level mode switch |
| Any → Phone | ❌ 🟡 | "Desktop required" notice is drawn under the loading card and cannot be read | Z-order fix; show the notice before boot starts |

Four of fourteen transitions strand the user. All four have the same shape: a mode ends and nothing offers the next mode.

---

## 6. Clutter audit (default vs advanced)

Default Explore at 1440×900 shows: HUD (12 rows in PRO, 6 in MIN), altitude tape, alert banner, inside chips, minimap with 2 toggle rows, district label, footer, and the right panel with **Tour (open) · View (collapsed) · World (open, 843 px, 23 controls) · Traffic · Flight · Info (collapsed)**.

- The MIN/PRO HUD switch and the per-mode View registry (`src/uiPrefs.js`, `src/uiProfiles.js:18-23`) are the right mechanism, and the game wave profile proves it works: during a wave the screen is clean.
- The failure is the **panel order**. World display options (terrain shading, water shimmer, bloom, flight source, update interval, traffic-heat writer, sidecar import…) are developer and enthusiast settings and they are the first thing open. Legend, Rules and the airspace list, which are the product, are last and closed.
- Fresh profiles get MIN HUD, which is correct, but the panel does not have an equivalent "learning" default.

Recommended default order and state: **Info (Legend · Rules · Airspaces) open → Tour open → Play → View → World collapsed → Traffic collapsed → Flight collapsed**, with "Advanced" as the label on the World/Traffic/Flight trio. One evening of work in `src/ui.js`.

---

## 7. Polish benchmark against the category

| Dimension | Category bar (Endless ATC, Liftoff, Drone Scout, ForeFlight 3D) | This product | Gap |
|---|---|---|---|
| Rendering & atmosphere | Good | **Above bar**: sky dome, hillshade, night city-light carpet, bloom, interior fade | — |
| Instruments | Adequate | **Above bar** | — |
| Onboarding | Tutorial or guided first level in all four | Game only | 🔴 |
| Copy & tone | Consistent, short | Tour narration excellent; help and rules card inconsistent | 🟡 |
| Exits & mode switching | Always a menu | Four dead ends | 🔴 |
| Settings hierarchy | Advanced behind a tab | Advanced open by default | 🔴 |
| Metadata (title, icon, OG) | Present | "(Phase 1)", no favicon/meta | 🟢 |
| Accessibility | Weak across the category | Weak; unnamed controls | 🟡 |
| Localisation | EN + regional | EN only | 🟡 for Thailand focus |
| Mobile | Drone Scout, EFBs: yes; ATC/FPV sims: no | No | 🟡 |
| Stability | — | 0 console errors; 49/49 tests | ✅ |

Net: the visual and simulation layer is at or above the bar; the product-wrapper layer is below it. That is the cheapest kind of gap to close.

---

## 8. Strengths, residual weaknesses, opportunities, threats

**Strengths**
- Only 3D flyable model of Thai airspace; 144 volumes parsed from the current AIP with honest approx badges and AIP source strings per volume.
- Teaching layer is strong: tours with good narration, identify cards with floor/ceiling in both unit systems, legend with military operator overrides, predictive NEXT chip, strict-CAAT enforcement that makes the rules felt.
- Two flight models (hovercraft and second-order quad/fixed-wing), gamepad, battery/RTH/link failures, SRTM AGL. These are differentiators a sim audience values.
- Zero-build, single-folder deploy; runs from any static host; no backend to operate.
- Engineering hygiene: schema-validated data, 49 unit tests, 27 headless e2e tests, debug surface, journal and spec discipline.

**Residual weaknesses**
- Four stranding exits and no Explore→Play path (§5).
- 100× default speed and no first-run coach (§4.1).
- Panel hierarchy inverts product and settings (§6).
- Rules card wrong and undated; data fourteen months old with no refresh cadence or on-screen date (§4.3, §4.4).
- English-only, desktop-only, weak a11y.
- Licence exposure: CARTO, airplanes.live/adsb.fi, Nominatim, public MIT repo, no privacy notice (§4.5).
- Seven weeks of uncommitted corrections; docs drift.

**Opportunities**
- The May 2026 Specific-category training mandate creates buyers who did not exist a year ago: CAAT-approved training organisations need a visual airspace module. A per-site licence with an instructor pack (projector theme, lesson scripts aligned to the CAAT 40-question test) is the highest-margin product here.
- Boeing–CAAT CBTA roll-out across flight schools (Sept 2026) and CATC's 2 000+ graduates a year: an "airspace familiarisation" lab for cadet ground school.
- Tourist and expat drone flyers: an English product that explains why the Pattaya ban was lifted and why the Cambodian border provinces are closed is directly sellable through the drone-travel blogs that already rank for "Thailand drone laws".
- Thai localisation plus a phone/tablet build would open secondary-school STEM and geography.
- Monthly AIRAC refresh as the paid feature: the pipeline (`scripts/build_airspaces.py`) already exists; "always current" is a subscription-worthy promise the free CAAT map cannot match for 3D.
- Regional clones: the pipeline is AIP-generic; Vietnam, Malaysia, Indonesia have the same gap.

**Threats**
- CAAT adds a 3D view to the UAS Portal (a Google-Earth KML export would do 60% of this product's job for free).
- DJI GeoZone or a Google Earth community layer covers the "where can't I fly" question at zero cost.
- Any data-source provider enforces non-commercial terms after launch publicity.
- The public MIT repo gets forked and hosted free by a Thai drone community the day a price is announced.
- A rules-card screenshot with the 250 g error circulates before it is fixed.

---

## 9. Pricing and target markets

### 9.1 Why not US$20 one-time now

- Price anchors the buyer will compare against: Endless ATC US$7.99, DRL US$9.99, Liftoff US$19.99 with multiplayer and years of tracks, Velocidrone ~US$20–23, a physical Aero Trainer model US$59–92, EFB subscriptions US$110–390/yr. At US$20 this product sits beside Liftoff and must survive that comparison on the first screen it shows, which today is a purple wall at 10 000 km/h.
- Thailand purchasing power: Steam's PPP-based recommendation for a US$19.99 title lands well under the USD figure in THB; Thai buyers will see ฿700 as a premium-game price.
- Four of the paid product's differentiators (live traffic, basemap, geocoding, the open code) depend on non-commercial terms or an open licence.
- 86% of volumes are approximate and the rules card is wrong. Charge after those are honest and current, not before.

### 9.2 Recommended model

| Tier | Contents | Price | Purpose |
|---|---|---|---|
| **Free (web)** | Explore within 300 km of Bangkok, Express tour, Legend, Rules, Identify, MIN HUD | ฿0 | Funnel, SEO, community goodwill, keeps the open-source promise |
| **Full (one-time unlock)** | Full country tour, Sky Guardian (all tiers), Realistic mode + gamepad, themes, traffic-heat, "bring your own feed" live traffic, monthly AIRAC data refresh for 12 months | **฿349 in Thailand / US$9.99 international** at launch; move to US$14.99–19.99 only after the P1 list, Thai UI and a visible data-refresh cadence have shipped | Consumer revenue |
| **Education / Training site licence** | Full + instructor pack (projector theme, lesson scripts mapped to the CAAT test topics, classroom reset), offline tiles, priority data refresh | **฿6 000–15 000 per site per year** (flight schools, CAAT ATOs, universities, drone clubs), ฿30 000+ for CATC-scale | The margin |
| **Steam / itch (later)** | Full tier as a desktop build with regional pricing | US$14.99 with Thai regional price | International hobbyists, after P1 |

### 9.3 Target markets, ranked by willingness to pay × fit

1. **Thai hobby and semi-pro drone pilots** registering with CAAT, preparing for the 40-question test, or entering Specific-category training. Largest, most motivated, reachable through the drone-travel blogs, Drone Association Thailand, DJI dealers and Facebook groups. Needs: current rules card, Thai UI, phone support eventually.
2. **Training organisations and schools**: CAAT-approved ATOs (DTI-UTC and the new entrants the May 2026 rule creates), CATC and university aviation programmes, flight schools under the Boeing–CAAT CBTA roll-out. Needs: site licence, instructor pack, offline tiles, invoice in THB.
3. **International flight-sim and ATC hobbyists, expat and tourist drone flyers.** English is fine; wants Steam/itch, gamepad, Realistic mode. Needs: the exits fixed and a store page.
4. **Secondary-school STEM and geography** (after Thai localisation and tablet support). Lowest price point, highest volume, best long-term brand.

---

## 10. Release gates

Effort is in focused developer-days for one person familiar with the codebase.

**P0 — must ship before any price is announced (≈ 5–7 days)**
1. Commit the data-accuracy pass; run the 27 e2e tests against the new catalog; tag `v1.0.0-beta`. (0.5 d)
2. Fix the four stranding exits (§5): tutorial Esc → briefing; abort → debrief with Retry/Explore; End tour → "what next" card and panel-title reset; add Play to the panel. (2 d)
3. Default Explore spawn at 1× Mavic, 120 m, facing the CTR wall; three-card first-run coach; help as a grouped key card that Esc closes. (1.5 d)
4. Rewrite the rules card from current CAAT/NBTC sources, date it, link the UAS Portal, show "AIP data: AIRAC 2025-08-07" in the footer. (0.5 d, plus a domain review)
5. Licence hygiene: replace CARTO with self-hosted or OpenFreeMap tiles; make live traffic "bring your own key/feeder"; bundle the offline Amphoe/Province lookup; vendor three.js; add a privacy notice (PDPA) and decide the open-source stance. (2 d)

**P1 — before raising the price above ฿349 / US$9.99 (≈ 6–8 days)**
6. Panel reorder: Info first and open; World/Traffic/Flight collapsed under "Advanced". (1 d)
7. Esc label/binding consistency; tour profile hides the controls hint; identify-card cap. (0.5 d)
8. Fix the dead `VTBS-CTR` tour stop; correct tour durations; "Desktop required" z-order. (0.5 d)
9. Accessibility pass: named start buttons, labelled checkboxes, reduced-motion, focus order. (1 d)
10. Title, favicon, meta/OG, a landing page with a 30-second video. (1 d)
11. Thai UI strings and tour narration (translation is the long pole). (3 d + translator)
12. Doc sync: README, SPEC §scope/§data, STATUS.yaml, state_TODO boxes. (0.5 d)

**P2 — roadmap for the education licence and the US$15–20 tier**
13. Instructor pack and projector theme; classroom reset. 14. Monthly AIRAC refresh job with a changelog in-app. 15. Class (C/D) on identify cards; FIR and ATS routes layer; helicopter routes. 16. Tablet/phone mode with touch controls. 17. Steam/itch desktop wrapper with regional pricing.

---

## 11. Evidence appendix

**Local evidence**
- `node --test test/data/*.test.js test/pathHeatmap/*.test.js`: 49 tests, 49 pass, 0 fail (2026-10-20).
- `window.__sim` reads: `drone.speedPresetId === "100x"` at Explore start; after End tour `tourGuide.running === false` while the panel title read "Airspace Tour · In flight"; after tutorial-Esc `game.state === "IDLE"` with no briefing; panel groups `[Tour open, View collapsed, World open 843 px, Traffic, Flight, Info collapsed]`, Info group at y=1216 in a 779 px body.
- Console: no errors across all transitions.
- `data/airspaces.json` meta: 144 volumes, AIRAC 2025-08-07; categories CTR 33 · TMA 13 · Class D 1 · Danger 71 · Restricted 21 · Prohibited 5; 124 approximate.
- `git diff --stat`: 9 files, +2 017 / −287 uncommitted; HEAD `eace014` 2026-08-28; 258 commits since 2026-05-20; public repository, MIT, 0 stars.
- External hosts referenced by `src/` and `index.html`: unpkg.com, nominatim.openstreetmap.org, carto.com, api.airplanes.live, api.adsb.fi, api.adsb.lol, api.adsbdb.com, api.planespotters.net, pics.avs.io.

**Web sources consulted (2026-10-20)**
- Market: Telesens 3D airspace demo (telesens.co/?p=1725); AV8 AiRSpace (iphoneaddict.fr/apps/education/av8-airspace.html); Drone Scout (mwm.ai/apps/drone-scout-flight-simulator/6777682909); Airspace Ace (mwm.ai/apps/airspace-ace/6779280998); Part 107 Drone Pilot Prep (apps.apple.com/us/app/id6789986693); Aero Trainer 3D model (aircraftspruce.com/catalog/pnpages/13-24573.php); DroneDesk airspace guide (blog.dronedesk.io/map-of-airspace/).
- Pricing: Endless ATC (steambase.io/games/endless-atc, startgrid.itch.io/endlessatc/purchase); FPV sims (oscarliang.com/fpv-simulator/, dronesgator.com/best-drone-flight-simulators); ForeFlight tiers (e3aviationassociation.com/aviation-articles/foreflight-complete-guide/); Garmin Pilot vs ForeFlight (pilotmall.com/blogs/news/garmin-pilot-vs-foreflight); SkyDemon (ipadpilotnews.com/2026/03/skydemon-offers-simple-vfr-only-app-experience-is-it-enough-for-us-pilots/, pricingsaas.com/companies/skydemon); Steam regional pricing (steampageanalyzer.com/blog/steam-regional-pricing-guide, partner.steamgames.com/pricing/explorer).
- Thailand regulation and market: thailand.go.th tourist drone guide; pattayamail.com CAAT order articles (2025); khaosodenglish.com "Thailand tightens drone rules effective 17 May" (2026); droneth.or.th 2026 laws guide; drone-traveller.com/drone-laws-thailand/; mydronethailand.com UAS Portal guide; feic.co.th UAS Portal app note; caat.or.th UAS Portal consultation (July 2026); unmannedairspace.info DTI-UTC certification; halldale.com and asianaviation.com Boeing–CAAT CBTA (Sept 2026); ICAO APAC CATC presentations (icao.int, 2024–2025).
- Data-source terms: airplanes.live/api-guide; flyitalyadsb.com ADS-B API comparison (adsb.fi, adsb.lol); operations.osmfoundation.org/policies/nominatim/; carto.com/basemaps/apikey/ and carto.com/legal/basemap-terms/; community.plotly.com CARTO commercial thread.

**Not verified in this audit**: natural tour completion, Realistic-mode flight feel, gamepad, live ADS-B against a real feed, traffic-heat recording, theme contrast on a projector, the 27 e2e tests against the uncommitted catalog, and frame rate on a mid-range laptop. Each is a 15-minute check for the owner before the beta tag.
