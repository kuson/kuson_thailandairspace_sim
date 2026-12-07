---
id: plan-2026-12-07-p0-launch-wave
title: P0 Launch Wave Implementation Plan
class: spec
version: 1.0.0
status: active
updated: 2026-12-07
owner: kuson
applies_to: [src/, scripts/, test/, docs/PRICING.md, index.html]
supersedes: []
superseded_by: []
---

# P0 Launch Wave Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the app sellable under ADR-0002 (free tier + ฿349 / US$9.99 Full unlock + education site licence) by landing the three P0 streams from the 2026-10-20 audit plus the tiering work the pricing decision adds.

**Architecture:** Four streams. Stream 0 commits the seven-week-old data pass in this checkout. Streams B (UX exits, default spawn, panel order) and C (licence hygiene, rules card, privacy) run in parallel worktrees. Stream A (licence keys, tier gating, unlock card, pricing page) runs after B and C merge because it hooks the panel, briefing and footer they touch. Everything stays zero-build ES modules; the only new runtime code paths are `src/licence.js`, `src/tier.js`, `src/unlockCard.js` and a point-in-polygon lookup.

**Tech Stack:** Vanilla ES modules + importmap, three@0.170.0 (to be vendored in C4), WebCrypto Ed25519 (browser and Node ≥ 22 share `crypto.subtle`), `node --test`, Playwright library e2e (optional on this Mac).

**Spec:** `docs/LaunchAuditReport-2026-10-20.md` §4–§6 and §10, `docs/40-decisions/ADR-0002-launch-pricing.md`.

## Global Constraints

- No build step, no `node_modules` in the repo, no new runtime dependency beyond three.js (`docs/claude.md` §3–4).
- three.js stays pinned at `0.170.0`; after C4 it is served from `vendor/three/`.
- `MeshBasicMaterial` only; no lit materials.
- The disclaimer text "Educational visualization only. Not for flight planning. Data may be approximate or out of date. Consult CAAT and current AIP Thailand." is never weakened.
- localStorage keys live under `kuson.*`; every read and write is wrapped so private mode and quota errors fall back to in-memory state.
- Contract changes update `docs/30-spec/SPEC.md` first; every session appends one `docs/journal.md` block (template in `docs/claude.md` §5).
- Tests: `node --test` with `node:test` + `node:assert/strict`, ESM, no framework. Baseline is 49 passing (`test/data`, `test/pathHeatmap`) plus 27 e2e when Playwright resolves.
- Prices and copy are fixed by ADR-0002: "฿349 one-time in Thailand · US$9.99 elsewhere"; refresh entitlement 12 months; no 300 km geo-cut; CADET wave 1 free.
- Nothing is pushed by an agent; commits only, one per task, conventional messages, attribution line per the session's reminder.

## Review Focus

1. A key pasted with surrounding or embedded whitespace, line breaks, or from a Thai IME (full-width characters) must either verify after normalisation or fail with "That key is not valid", never throw. Pinned in A1 (`parseKey` whitespace test) and A5 (card status test).
2. A key whose `exp` is in the past must still unlock Full features and only lose the data-refresh entitlement. Pinned in A1 (`refreshEntitled`) and A3 (`tier.current === "full"` with expired key).
3. localStorage unavailable (private mode, quota) must not block unlocking for the session or crash boot. Pinned in A3 (fake storage that throws).
4. A gate must never interrupt a running wave or tour: locks apply at selection time (briefing tabs, panel buttons), not mid-flight. Pinned in A4 (gameMode test that a PILOT tier cannot be entered while free, and a running CADET wave is untouched by `tier:change`).
5. After B2/B6, Esc from the briefing's locked-tier state must stay on the briefing and Esc on the abort dialog must do what its label says. Pinned in B2 and B6 verification rows.

---

## Wave order and session mapping

| Stream | Where | Depends on | Session model |
|---|---|---|---|
| 0 — Commit data pass | this checkout, `main` | — | Sonnet |
| B — UX exits, spawn, coach, panel order | worktree `p0-ux-exits` | 0 | inherit |
| C — Licence hygiene, rules card, privacy | worktree `p0-licence-hygiene` | 0 | Sonnet |
| A — Licence keys, tiers, unlock, pricing | worktree `p0-tiers` | B and C merged | inherit |

Merge order into `main`: 0 → B → C → A. B and C may run at the same time (different files except two small regions of `src/ui.js`: B edits the panel-group order and help card, C edits `DRONE_RULES_HTML` at lines 45–55 and `_drawMapUnderlay`). A rebases onto `main` after both.

---

## Stream 0 — Commit the data-accuracy pass

### Task 0.1: Land journal (l)/(m) work

**Files:**
- Modify (already modified in the working tree): `STATUS.yaml`, `data/airspaces.json`, `docs/journal.md`, `docs/state_TODO.md`, `scripts/build_airspaces.py`, `scripts/data/curated_prd.json`, `test/e2e/README.md`, `test/e2e/features.test.mjs`, `test/e2e/harness.mjs`
- Add: `test/data/airspaces.test.js`

- [ ] **Step 1: Run the unit and data suites**

Run: `node --test test/data/*.test.js test/pathHeatmap/*.test.js`
Expected: `ℹ pass 49`, `ℹ fail 0`; `git diff --stat data/airspaces.json` unchanged afterwards (the test restores the file it rewrites, `test/data/airspaces.test.js:187-190`).

- [ ] **Step 2: Try the e2e suite without installing anything**

Run: `P=$(find / -path '*/node_modules/playwright/index.mjs' 2>/dev/null | head -1); [ -n "$P" ] && PLAYWRIGHT_LIB="$P" node --test test/e2e/*.test.mjs || echo SKIP`
Expected: 27 pass, or `SKIP`. On SKIP, add a dated `[?]` line to `docs/state_TODO.md` §2 ("e2e not run on 2026-12-07: Playwright not on module path").

- [ ] **Step 3: Fix stale boxes**

`docs/state_TODO.md` ~341–343 (VTR8, VTR62, arc sampling) → `[x] 2026-08-28`. `STATUS.yaml`: add a `recent` entry for the data pass, set `health: yellow` with a `notes` line pointing at `docs/LaunchAuditReport-2026-10-20.md §10`.

- [ ] **Step 4: Commit**

```bash
git add STATUS.yaml data/airspaces.json docs/journal.md docs/state_TODO.md scripts/build_airspaces.py scripts/data/curated_prd.json test/e2e test/data/airspaces.test.js
git commit -m "fix(data): airspace geometry + vertical-limit accuracy pass (journal l, m) + catalog invariant tests"
```

- [ ] **Step 5: Journal block (o) and `[skip ci]` commit**; propose tag `data-accuracy-complete` in the handoff, do not create it.

---

## Stream A — Licence keys, tiers, unlock card, pricing

### Task A1: Licence key format and verifier

**Files:**
- Create: `src/licence.js`
- Test: `test/licence/licence.test.js`

**Interfaces:**
- Produces: `KEY_PREFIX = "TAS1"`; `LICENCE_PUBKEY_HEX` (64 hex chars, placeholder `"00".repeat(32)` until the owner embeds the real key); `parseKey(str) → { payloadBytes: Uint8Array, sigBytes: Uint8Array, payload: object } | null`; `async verifyKey(str, { pubkeyHex = LICENCE_PUBKEY_HEX, now = Date.now(), subtle = globalThis.crypto.subtle } = {}) → { ok: boolean, tier: "free"|"full"|"edu", payload: object|null, reason?: "format"|"signature"|"payload" }`; `refreshEntitled(payload, now = Date.now()) → boolean`.
- Key format: `TAS1.<base64url(payloadJSON)>.<base64url(ed25519 sig over the decoded payload bytes)>`. Payload fields: `v: 1`, `t: "full"|"edu"`, `id` (8 lowercase hex), `iss` and `exp` as `YYYY-MM-DD`, `site` and `seats` (edu only; `seats: 0` = unlimited). Verification signs/verifies the decoded payload bytes exactly, never a re-serialisation.
- Normalisation: `str.replace(/\s+/g, "")` before parsing; anything else that fails base64url or JSON returns `null`.

- [ ] **Step 1: Write the failing tests**

```js
// test/licence/licence.test.js
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { parseKey, verifyKey, refreshEntitled, KEY_PREFIX } from "../../src/licence.js";

const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const pubHex = Buffer.from(publicKey.export({ format: "jwk" }).x, "base64url").toString("hex");
const b64u = (buf) => Buffer.from(buf).toString("base64url");
function makeKey(payload) {
  const bytes = Buffer.from(JSON.stringify(payload));
  return `${KEY_PREFIX}.${b64u(bytes)}.${b64u(sign(null, bytes, privateKey))}`;
}
const full = { v: 1, t: "full", id: "a1b2c3d4", iss: "2026-12-07", exp: "2027-12-07" };

describe("licence keys", () => {
  it("parses a well-formed key", () => assert.equal(parseKey(makeKey(full)).payload.t, "full"));
  it("tolerates whitespace and line breaks inside the key", async () => {
    const k = makeKey(full).replace(".", ".\n  ");
    assert.equal((await verifyKey(k, { pubkeyHex: pubHex })).ok, true);
  });
  it("rejects a tampered payload", async () => {
    const [p, body, sig] = makeKey(full).split(".");
    const forged = b64u(Buffer.from(JSON.stringify({ ...full, t: "edu" })));
    assert.deepEqual(await verifyKey(`${p}.${forged}.${sig}`, { pubkeyHex: pubHex }), { ok: false, tier: "free", payload: null, reason: "signature" });
  });
  it("rejects garbage and a missing prefix", async () => {
    assert.equal((await verifyKey("hello", { pubkeyHex: pubHex })).reason, "format");
    assert.equal(parseKey(makeKey(full).slice(5)), null);
  });
  it("an expired key still verifies as full but is not refresh-entitled", async () => {
    const r = await verifyKey(makeKey({ ...full, exp: "2025-01-01" }), { pubkeyHex: pubHex });
    assert.equal(r.ok, true); assert.equal(r.tier, "full");
    assert.equal(refreshEntitled(r.payload, Date.parse("2026-12-07")), false);
    assert.equal(refreshEntitled(full, Date.parse("2026-12-07")), true);
  });
  it("edu keys carry site and seats", async () => {
    const r = await verifyKey(makeKey({ ...full, t: "edu", site: "Hua Hin FTC", seats: 0 }), { pubkeyHex: pubHex });
    assert.equal(r.tier, "edu"); assert.equal(r.payload.site, "Hua Hin FTC");
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `node --test test/licence/licence.test.js`
Expected: FAIL, "Cannot find module '../../src/licence.js'".

- [ ] **Step 3: Implement `src/licence.js`**

Base64url decode by hand (`atob` after `-_` → `+/` and padding); `subtle.importKey("raw", pubBytes, { name: "Ed25519" }, false, ["verify"])`; `subtle.verify("Ed25519", key, sigBytes, payloadBytes)`. Tier is `payload.t` when `ok`, else `"free"`. `refreshEntitled` compares `Date.parse(payload.exp + "T23:59:59+07:00")` with `now`.

- [ ] **Step 4: Run to verify pass**

Run: `node --test test/licence/licence.test.js` → 6 pass.

- [ ] **Step 5: Commit** — `feat(licence): Ed25519 licence key format + verifier`

### Task A2: Key issuer CLI

**Files:**
- Create: `scripts/lib/issue.mjs`, `scripts/issue_licence.mjs`
- Modify: `docs/70-ops/RUNBOOK.md`
- Test: `test/licence/issue.test.js`

**Interfaces:**
- Consumes: A1's key format and `KEY_PREFIX`.
- Produces: `issue({ privateKeyPem, tier, months = 12, site, seats = 0, now = Date.now(), id = randomHex8() }) → string` in `scripts/lib/issue.mjs`; CLI `node scripts/issue_licence.mjs --tier full|edu [--months 12] [--site "..."] [--seats 0]` reading `LICENCE_PRIVKEY_PEM` from the environment and printing the key; `--pubkey` prints `LICENCE_PUBKEY_HEX` for embedding in `src/licence.js`.

- [ ] **Step 1: Write the failing test** — round trip: `issue()` with a temp keypair → `verifyKey()` from A1 with that pair's `pubkeyHex` returns `ok: true`, `tier` as issued, `exp` exactly `months` months after `now` in `YYYY-MM-DD`; `issue` without `privateKeyPem` throws `"LICENCE_PRIVKEY_PEM missing"`.
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement** with `node:crypto` `createPrivateKey` + `sign(null, bytes, key)`; months arithmetic in Asia/Bangkok calendar terms (same day-of-month, clamp to month end).
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: RUNBOOK section "Licence keys"**: keygen `openssl genpkey -algorithm ed25519 -out licence_private.pem` (kept in the password manager, never in the repo), `node scripts/issue_licence.mjs --pubkey` → paste into `src/licence.js`, issuing after a checkout, and the statement that keys are not revocable offline.
- [ ] **Step 6: Commit** — `feat(licence): issuer CLI + runbook`

### Task A3: Tier state

**Files:**
- Create: `src/tier.js`
- Test: `test/licence/tier.test.js`

**Interfaces:**
- Consumes: `verifyKey`, `refreshEntitled` from A1.
- Produces: `GATED = Object.freeze({ fullTour: "fullTour", gamePilotAce: "gamePilotAce", realistic: "realistic", themes: "themes", trafficHeat: "trafficHeat", liveCustom: "liveCustom" })`; `CHECKOUT = { th: "<PromptPay URL>", intl: "<Lemon Squeezy URL>" }` (placeholders `"docs/PRICING.md"` until the owner supplies them); `const tier = { current: "free", payload: null, isFull(), gated(featureId) → boolean, async unlock(keyStr) → { ok, reason? }, async load({ storage = globalThis.localStorage, location = globalThis.location, history = globalThis.history } = {}), on(cb) → unsubscribe }`; `load()` reads `kuson.licence.v1` (`{ key }`) and `?licence=` from the URL (then `history.replaceState` without the param), re-verifies, never trusts a stored tier; `unlock()` persists `{ key }` on success and calls listeners with `tier.current`.
- `gated(id)` is `true` only when `current === "free"`; `edu` behaves as `full` everywhere.

- [ ] **Step 1: Write the failing tests** — inject `verify` via `tier._verify = async () => ({ ok, tier, payload })` in tests; cases: load with nothing → `free`; load with stored valid key → `full`; load with `?licence=` → `full` and URL param stripped; storage whose `setItem` throws → `unlock` still returns `ok: true` and `current === "full"`; expired payload → `full` with `tier.refreshUntil` null; `gated("themes")` true when free, false when full/edu; listener called once per change.
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement `src/tier.js`** (no DOM; all globals injectable).
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Commit** — `feat(tier): tier state, persistence and gate table`

### Task A4: Gate points

**Files:**
- Modify: `src/main.js` (boot: `await tier.load()` before `startScreen.ready`), `src/ui.js:309-330` (Full tour button), `src/game/gameMode.js:297-330` (tier tabs), `src/drone.js` and the `K` handler (Realistic toggle), `src/theme.js` select wiring in `src/ui.js`, traffic-heat group in `src/ui.js` (~620–648), the live-flights source selector (after C2 adds `custom`).
- Test: `test/licence/gates.test.js` (pure logic only: `gameMode` tier selection; UI wiring verified in browser)

**Interfaces:**
- Consumes: `tier`, `GATED` from A3; `openUnlockCard(reason)` from A5.
- Produces: `gameMode.canSelectTier(name) → boolean` (CADET always; PILOT/ACE iff `!tier.gated(GATED.gamePilotAce)`); each gated control gets `data-gated="<id>"` and a `.badge-full` element reading "Full".

- [ ] **Step 1: Write the failing test** — `canSelectTier("PILOT")` false while free, true after `tier.current = "full"`; a running CADET wave's state is unchanged when `tier` emits a change.
- [ ] **Step 2: Run to verify failure.**
- [ ] **Step 3: Implement**: a gated click or key opens the unlock card with the feature name and does nothing else; theme `<select>` options other than Classic carry " · Full" and revert to Classic when free; traffic-heat controls `disabled` with an "Unlock Full" link; `K` while free shows the existing toast mechanism with "Realistic mode is in Full" then opens the card.
- [ ] **Step 4: Run tests; browser checklist**: free → Full tour click opens card, PILOT tab opens card, CADET wave plays, K opens card, theme stays Classic, traffic heat disabled; after pasting a test key (issued with a test keypair whose pubkey is temporarily set via `?pubkey=` **no** — instead set `LICENCE_PUBKEY_HEX` to the test key for the check and revert) all six gates open. Record rows in `docs/30-spec/SPEC.md` §6.
- [ ] **Step 5: Commit** — `feat(tier): gate full-tour, PILOT/ACE, realistic, themes, traffic heat, custom feed`

### Task A5: Unlock card and footer chip

**Files:**
- Create: `src/unlockCard.js`
- Modify: `index.html` (card markup + styles next to the existing confirm cards; footer chip), `src/ui.js` (footer chip refresh on `tier.on`)
- Test: `test/licence/unlockCard.test.js` (status-line logic only, via an injected `unlock`)

**Interfaces:**
- Consumes: `tier.unlock`, `tier.refreshUntil`, `CHECKOUT` from A3.
- Produces: `openUnlockCard(reason?: string)`, `closeUnlockCard()`; Esc closes; the card is hidden while `uiProfiles` is in `game_wave`.
- Exact copy (ADR-0002): title **"Unlock Full"**; price line **"฿349 one-time in Thailand · US$9.99 elsewhere"**; bullets: "Full country tour (28 stops)", "Sky Guardian PILOT and ACE tiers", "Realistic flight model and gamepad", "Daylight, NVG and Amber themes", "Traffic-heat recorder and your own live-traffic feed", "Airspace data refreshes for 12 months"; buttons **"Buy in Thailand (PromptPay)"**, **"Buy internationally (card)"**; textarea placeholder **"Paste your licence key (TAS1.…)"**; button **"Activate"**; status lines **"Key accepted — Full unlocked"**, **"Key accepted — data refresh ended <YYYY-MM-DD>"**, **"That key is not valid"**. Footer chip: **"Free · Unlock Full"** (click opens card) or **"Full · refresh until <YYYY-MM-DD>"** / **"Full · refresh ended"**.

- [ ] **Step 1: Write the failing test** — `statusFor({ ok: true, payload: { exp: "2027-12-07" } }, now)` → "Key accepted — Full unlocked"; expired → "Key accepted — data refresh ended 2025-01-01"; `{ ok: false }` → "That key is not valid"; input with whitespace reaches `unlock` unchanged (normalisation is A1's job).
- [ ] **Step 2: Run to verify failure.** **Step 3: Implement.** **Step 4: Run; browser check** that the card opens from every A4 gate and from the footer chip, Esc closes it, and it never appears during a wave.
- [ ] **Step 5: Commit** — `feat(tier): unlock card + footer tier chip`

### Task A6: Pricing page, docs and owner checklist

**Files:**
- Create: `docs/PRICING.md`
- Modify: `README.md` (Pricing section after Audience), `docs/30-spec/SPEC.md` (new "Tiers" section + §6 rows from A4/A5), `STATUS.yaml` (`next_action`), `src/tier.js` `CHECKOUT` once URLs exist.

- [ ] **Step 1: Write `docs/PRICING.md`**: the ADR-0002 table, the refund default (14 days, no questions), the education enquiry line (owner's contact), the refresh-entitlement explanation, and the sentence that self-hosting the open-source build is allowed under MIT and the licence buys the hosted build, content, refresh and support.
- [ ] **Step 2: README and SPEC** sections; SPEC §6 rows for gates and card.
- [ ] **Step 3: Owner checklist** in the handoff (not code): create THB and USD checkout products; generate keypair; embed pubkey; confirm open-source stance; confirm refund wording.
- [ ] **Step 4: Commit** — `docs(pricing): tiers page, README/SPEC sections [skip ci]`

---

## Stream B — UX exits, default spawn, first-run coach, panel order

Audit §5 table is the spec. UI/Three.js code is exempt from TDD per `docs/claude.md`; each task ends with a browser checklist row added to `docs/30-spec/SPEC.md` §6 and, when Playwright resolves, an e2e row in `test/e2e/features.test.mjs`.

### Task B1: Default spawn and preset
- Modify: `src/drone.js:928` (`speedPresetId` default → the 1× Mavic preset id), the spawn in `src/main.js` (120 m AMSL, Chao Phraya just outside VTR1, heading at the Bangkok CTR wall; record the chosen lat/lon in SPEC §3 and README).
- Guard: the game and the UFO preset set 100× themselves (`src/game/gameMode.js`, `src/game/ufo.js`); grep `speedPresetId` and keep those paths.
- Verify: Explore start shows `1×` highlighted, `window.__sim.drone.speedPresetId !== "100x"`, HUD reads ≤ 50 km/h after one `W` tap. Commit `fix(ux): spawn at 1x Mavic outside VTR1`.

### Task B2: Tutorial Esc returns to briefing
- Modify: `src/game/gameMode.js:297-330,415`, `src/game/tutorial.js` skip path.
- Verify: Play → T → Esc → briefing visible, `window.__sim.game.state` is the briefing state (not `IDLE`), Esc again → Explore with no game running. Commit `fix(game): tutorial skip returns to briefing`.

### Task B3: Debrief card on abort and completion
- Modify: `src/game/gameMode.js` abort path and wave-complete path; `src/uiProfiles.js:18-23` (`game_debrief` exists).
- Card: score line, buttons **"Retry wave"**, **"Next tier"** (only when earned; shows "Full" badge once A4 lands), **"Back to Explore"**.
- Verify: Esc → Abort → debrief card; completion → debrief card; "Back to Explore" restores the panel. Commit `feat(game): debrief card with retry / next tier / explore`.

### Task B4: Play reachable from Explore
- Modify: `src/ui.js:309-330` (add `#playBtn` "Play — Sky Guardian" to the TOUR group), `src/main.js:780` (export the Play handler, reuse it), briefing Cancel → Explore cleanly.
- Verify: Explore → panel Play → briefing; Cancel → Explore; Play again works without reload. Commit `feat(ui): Play entry in panel`.

### Task B5: Tour-ended card and panel title reset
- Modify: `src/tourGuide.js` (stop and natural finish emit `tour:ended`), `src/ui.js` (panel title back to the explore title; card with **"Return to Bangkok"** → existing Reset handler, **"Explore here"**, **"Play"**).
- Verify: End tour → card; panel title no longer "Airspace Tour · In flight" (`tourGuide.running === false`); natural finish → same card after "Welcome to Explore". Commit `fix(tour): ended card + title reset`.

### Task B6: Abort dialog label matches Esc
- Modify: `src/game/gameMode.js` abort dialog: buttons **"Continue (Esc)"** and **"Abort (Enter)"**; keep README's Esc-steps-back rule.
- Verify: Esc opens dialog, Esc closes it and the wave continues, Enter aborts to the B3 debrief. Commit `fix(game): abort dialog keys match labels`.

### Task B7: First-run coach and help card
- Modify: `src/ui.js:284,2351` (controls hint timer and HTML), `src/ui.js:2355` (intro card pattern), `src/uiProfiles.js` (tour profile hides `controlsHint`).
- Coach: three cards shown once per browser under `kuson.coach.v1`: **"Fly: W A S D move · Q / E down and up"**, **"Look: click the scene to capture the mouse · Esc releases it"**, **"Identify: press I inside a volume to read its card"**; "Next" / "Skip". Help (`?` / `C`): a grouped key card (Fly · Look · Instruments · Modes · Tour and Play) that Esc closes and that hides while a tour or identify card is up.
- Verify: fresh profile sees the coach once; second load does not; `?` opens the card, Esc closes it; during Express tour the hint is hidden. Commit `feat(ux): first-run coach + grouped help card`.

### Task B8: Panel order and Advanced grouping
- Modify: `src/ui.js` panel construction (group order and default open state), `src/uiPrefs.js` (respect a persisted layout when one exists).
- Default: Info (Legend · Rules · Airspaces) open → Tour open → View collapsed → **Advanced:** World, Traffic, Flight collapsed.
- Verify: fresh profile shows Legend at the top of the panel at 1440×900 without scrolling; a profile with saved prefs keeps its layout. Commit `feat(ui): info-first panel order, Advanced group`.

---

## Stream C — Licence hygiene, rules card, privacy

### Task C1: Basemap tile source
- Modify: `src/ground.js:19`, `src/ui.js` `_drawMapUnderlay`, `index.html` footer attribution; Create: `docs/40-decisions/ADR-0003-tile-source.md`.
- Decision to make and record: a source whose terms permit commercial use with attribution at this app's volume, or the procedural fallback as default with the tile URL as a Settings field. CARTO's free key is non-commercial and may not ship as the default.
- Verify: ground and minimap render from the new source or the procedural fallback with zero console errors; attribution string matches the source's requirement. Commit `fix(ground): commercial-safe tile source (ADR-0003)`.

### Task C2: Live flights become bring-your-own
- Modify: `src/flightSources.js`, `src/liveFlights.js`, `src/flightEnrich.js`, the selector in `src/ui.js`.
- Default source `mock`; community sources keep working behind the one-line notice **"Community feed — non-commercial terms; you are responsible for your use"**; new source `custom` = a tar1090/readsb `aircraft.json` URL field; planespotters/avs.io enrichment opt-in behind the same notice.
- Test: `test/liveFlights/sources.test.js` — `custom` source builds the request URL from the field and rejects a non-http(s) value. Commit `feat(traffic): BYO feed, community-source notice`.

### Task C3: Offline province lookup
- Modify: `src/geocode.js:49` (remove the periodic Nominatim call or put it behind an off-by-default toggle); Create: `src/provinceLookup.js` (`provinceAt(lat, lon) → string|null` by ray-casting against `data/provinces.geojson`, bbox pre-filter); Test: `test/geo/provinceLookup.test.js` — Bangkok 13.7563/100.5018 → "Bangkok", Chiang Mai 18.7883/98.9853 → "Chiang Mai", Phuket 7.8804/98.3923 → "Phuket", Gulf of Thailand 12.0/101.0 → `null`, ring-edge point returns a province (no exception).
- Amphoe only if a permissively licensed amphoe GeoJSON under ~2 MB is sourced; otherwise the HUD shows Province only.
- Verify: Network tab shows no request to nominatim.openstreetmap.org during five minutes of flight. Commit `feat(geo): offline province lookup, no periodic Nominatim`.

### Task C4: Vendor three.js
- Modify: `index.html:1628` importmap → `./vendor/three/…`; Create: `vendor/three/` with the exact `three@0.170.0` files the importmap references plus its LICENSE; README Run section.
- Verify: DevTools "Offline" + reload → app boots to the start screen. Commit `chore(deps): vendor three@0.170.0`.

### Task C5: Rules card and data-date line
- Modify: `src/ui.js:45-55` (`DRONE_RULES_HTML`), the footer in `index.html` + `src/ui.js` (append **"AIP data: <meta.sourceAIRAC>"** read from the loaded catalog, never hard-coded), `docs/30-spec/SPEC.md` (sources list).
- Content: a **"Rules as of <date>"** line and a link to `https://uasportal.caat.or.th`; CAAT registration for any camera-equipped drone and for >2 kg, NBTC registration for all; UAS Portal flight registration before each flight; ฿1 000 000 third-party insurance minimum; May 2026 Specific-category CAAT-approved training; licence validity 5 years; keep 90 m AGL and 9 km-from-airport lines only if the cited sources still state them. Every line carries a source in an HTML comment.
- Verify: card renders; footer shows "AIP data: AIP Thailand ENR 2.1 + ENR 5.1 (2025-08-07 AIRAC)". Commit `fix(rules): current Thai drone rules card, dated, with AIRAC line`.

### Task C6: Privacy notice
- Create: `PRIVACY.md` (what the app collects: nothing server-side; what leaves the browser and to whom: geolocation prompt result stays local after C3; optional live-traffic requests to the chosen feed; localStorage/IndexedDB keys `kuson.*` and the traffic-heat store; no analytics); Modify: footer link in `index.html`, README link.
- Verify: footer link opens the notice. Commit `docs: privacy notice [skip ci]`.

---

## Self-review notes

- Spec coverage: ADR-0002 → A1–A6; audit §5 rows → B1–B8; audit §10 P0-4/P0-5 → C1–C6; P0-1 → Task 0.1. Not in this wave (by design): Thai UI, mobile, a11y pass, Steam build, instructor pack (P1/P2).
- Names used across tasks: `tier.gated`, `GATED.*`, `openUnlockCard`, `gameMode.canSelectTier`, `provinceAt`, `verifyKey`, `issue` — each defined in exactly one task's Interfaces block.
- Proportion: A carries the only new logic and therefore the only full TDD cycles; B and C are UI and data plumbing verified in the browser per the project's own rule.
