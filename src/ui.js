// ui.js — HUD, minimap, educational panel, display options.
import {
  worldToGeo, formatLatLon, bearingToCompass, M_TO_FT, FT_TO_M, ORIGIN,
  lonToTileX, latToTileY, tileXToLon, tileYToLat, geoToWorld,
} from "./coords.js";
import { isMilitaryAirspace, groupKeyFor, AIRSPACE_GROUPS, getAirspaceGroupSettings, setAirspaceGroupSettings } from "./airspace.js";
import { getGroundDetailSettings } from "./groundSettings.js";
import { getDayNightSettings } from "./daynight.js";
import { elevationAt, isLoaded as terrainLoaded } from "./terrain.js";
import { SPEED_PRESETS } from "./drone.js";
import { getLiveFlightsSettings, isCommunitySource, customFeedUrl } from "./flightSources.js";
import { isolateTyping } from "./textField.js";
import { getPathHeatmapSettings } from "./pathHeatmap/settings.js";
import { airlineLogo, chipColor, etaFor, fmtEta, enrichRoute, aircraftPhoto, altColor } from "./flightEnrich.js";
import { FlightMode, EasyMode } from "./modes.js";
import { lookupAdmin } from "./geocode.js";
import { simState } from "./simState.js";
import { alerts, AlertTier } from "./alerts.js";
import { AltitudeAdvisor } from "./altitudeAdvisor.js";
import { getCeilings, setCeiling, resetCeilings } from "./ceilings.js";
import { MinimapTileCache } from "./ground.js";
import { getInputSettings, setInputSettings, DEFAULT_INPUT_SETTINGS } from "./input.js";
import { getAudioSettings, setAudioSettings } from "./audio.js";
import * as uiPrefs from "./uiPrefs.js";
import * as uiProfiles from "./uiProfiles.js";
import { theme, applyTheme, canvasAlpha, THEMES, onThemeChange } from "./theme.js";
import { getGfxSettings } from "./gfx.js";
import { inputAllowed } from "./inputGuard.js";
import { tier, GATED } from "./tier.js";
import { openUnlockCard, refreshGateBadges, makeFullBadge } from "./unlockCard.js";

// Betterment-2 P3.T3: glyph per history event type for the collapsible list.
const HISTORY_GLYPHS = {
  start: "●", reset: "⟲", flyto: "→", tour: "◎",
  course: "↻", position: "⇢", preset: "✈", mode: "⚙",
  pause: "⏸", rth: "⌂", boundary: "▢",
};

const CAT_DESCR = {
  CTR: "Control Zone — controlled airspace surrounding an airport from the ground up. ATC clearance required.",
  TMA: "Terminal Manoeuvring Area — controlled airspace where arrivals and departures sequence.",
  "Class D": "Class D — controlled, both VFR and IFR with clearance, two-way radio.",
  Prohibited: "Prohibited (P) — flight is forbidden. Special permission only.",
  Restricted: "Restricted (R) — flight is restricted; requires authorisation/conditions.",
  Danger: "Danger (D) — activities hazardous to aircraft may exist (often military training).",
};

// Drone-rules card. Every line names its source; re-check all of them before
// moving the date. Last checked 2026-12-08 (CAAT Notice No. 16 in force).
const RULES_AS_OF = "8 December 2026";
const SRC_CAAT_FLY = "https://www.caat.or.th/wp-content/uploads/2025/09/Flying-a-drone-in-Thailand-ENG.pdf";
const SRC_TAT = "https://www.tatnews.org/2026/06/flying-a-drone-in-thailand-updated-guide-for-tourists/";
const SRC_NATION = "https://www.nationthailand.com/news/general/40066155";

const DRONE_RULES_HTML = `
  <p><strong>Thailand drone rules — the short version</strong><br><span style="opacity:0.7">Rules as of ${RULES_AS_OF}</span></p>
  <ul>
    <li><!-- ${SRC_TAT} -->Register before flying: <strong>every drone with NBTC</strong>, and drone and pilot with <strong>CAAT</strong> if it has a camera or weighs over 2 kg. Over 25 kg also needs the Transport Minister's written approval.</li>
    <li><!-- ${SRC_CAAT_FLY} -->Hold third-party insurance of at least <strong>฿1,000,000</strong>.</li>
    <li><!-- ${SRC_TAT} -->For <strong>each flight</strong>, file area, date, time and purpose on the UAS Portal at least 3 days ahead, and tell the police Anti-Drone Centre before the approved flight.</li>
    <li><!-- ${SRC_TAT} -->No flying in listed border districts of Ubon Ratchathani, Si Sa Ket, Surin, Buri Ram, Sa Kaeo, Chanthaburi and Trat (CAAT Notice No. 16).</li>
    <li><!-- ${SRC_CAAT_FLY} -->No higher than <strong>90 m (300 ft) above ground</strong>.</li>
    <li><!-- ${SRC_CAAT_FLY} -->Not within <strong>9 km of an aerodrome</strong> without approval.</li>
    <li><!-- ${SRC_TAT} -->Daylight and clear weather only, drone in your own sight (no FPV-only flying).</li>
    <li><!-- ${SRC_TAT} -->Not over towns or crowds, or near government buildings, hospitals, military or restricted areas, without permission.</li>
    <li><!-- ${SRC_NATION} -->Commercial, filming, survey and other <strong>Specific category</strong> flying (from 17 May 2026) needs CAAT-certified training, a risk assessment and CAAT approval. New permits last 5 years.</li>
    <li><!-- ${SRC_TAT} -->Breaking the CAAT notice: up to 1 year in prison, a ฿40,000 fine, or both.</li>
  </ul>
  <p style="opacity:0.8;font-size:11px">Check before you fly: <a href="https://uasportal.caat.or.th" target="_blank" rel="noopener">uasportal.caat.or.th</a>. A summary for learning, not legal advice.</p>`;

// B11.T2 — View panel: key hints, registry-group display order, and which
// ids get the ⚠ prefix. See uiPrefs.js UI_ELEMENTS for the registry itself.
// P0-B7: `C` (and `?`) now opens/closes the help card itself, not the registry
// entry, so the View row carries no key hint for controlsHint any more.
const VIEW_KEY_HINTS = { altTape: "J", attitude: "H", panel: "T", debugOverlay: "`" };
const VIEW_GROUP_ORDER = ["FLIGHT", "NAV", "INFO", "ALERTS", "HELP"];
const VIEW_ALERT_IDS = new Set(["alertBanner", "alertChips"]);

// B8.T8 — HUD settings (pro/minimal toggle).
// Default resolution: pro:true if any kuson./thairspace. key already exists
// in localStorage (existing user), pro:false for a completely fresh profile.
// Once resolved the value is written back so the heuristic runs only once.
const HUD_KEY = "kuson.hud.v1";

export function getHudSettings() {
  try {
    const raw = localStorage.getItem(HUD_KEY);
    if (raw !== null) return { pro: true, ...JSON.parse(raw) };
  } catch { /* private mode or bad JSON */ }
  // First-run resolution: detect any existing kuson./thairspace. key.
  let existingUser = false;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k.startsWith("kuson.") || k.startsWith("thairspace."))) {
        existingUser = true;
        break;
      }
    }
  } catch { /* ignore */ }
  const defaults = { pro: existingUser };
  try { localStorage.setItem(HUD_KEY, JSON.stringify(defaults)); } catch { /* ignore */ }
  return defaults;
}

export function setHudSettings(patch) {
  const current = getHudSettings();
  const next = { ...current, ...patch };
  try { localStorage.setItem(HUD_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  return next;
}

// B11.T4 — Panel information architecture: per-group collapsed state for the
// #panel groups (TOUR/VIEW/WORLD/TRAFFIC/FLIGHT/INFO). Sparse {groupId: bool}
// object under kuson.panel.v1 — mirrors the get/set-patch shape used by
// src/groundSettings.js (kuson.grounddetail.v1) and getHudSettings above.
// Fresh default (no stored key, or a group missing from the stored object),
// P0-B8 order: INFO + TOUR expanded; VIEW collapsed; ADVANCED (the nested
// WORLD / TRAFFIC / FLIGHT) collapsed. setPanelGroupSettings persists the
// full merged object, so a stored kuson.panel.v1 keeps its whole layout;
// only a key it lacks (ADVANCED for pre-B8 profiles) takes these defaults.
const PANEL_KEY = "kuson.panel.v1";
// No "kuson." in front: harness and first visits must not look like an old user to getHudSettings().
const PANEL_OPEN_KEY = "sim.panelOpen";
const PANEL_GROUP_DEFAULTS = { INFO: false, TOUR: false, VIEW: true, ADVANCED: true, WORLD: true, TRAFFIC: true, FLIGHT: true };
// ^ value = collapsed. INFO/TOUR start expanded (false); rest start collapsed (true).

export function getPanelGroupSettings() {
  try {
    const raw = localStorage.getItem(PANEL_KEY);
    if (raw !== null) return { ...PANEL_GROUP_DEFAULTS, ...JSON.parse(raw) };
  } catch { /* private mode or bad JSON — fall through to defaults */ }
  return { ...PANEL_GROUP_DEFAULTS };
}

export function setPanelGroupSettings(patch) {
  const next = { ...getPanelGroupSettings(), ...patch };
  try { localStorage.setItem(PANEL_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  return next;
}

const COMPASS_TAU = 0.14;

export class UI {
  constructor({ drone, camera, airspaceLayer, liveFlights, tourGuide, onFlyTo, onUndo, onRedo, onReset }) {
    this.drone = drone;
    this.liveFlights = liveFlights;
    this._gameBlipProvider = null;  // B9.T5: set via setGameBlipProvider()
    this.camera = camera;
    this.layer = airspaceLayer;
    this.tourGuide = tourGuide;
    this.onFlyTo = onFlyTo;
    this.onUndo = onUndo;
    this.onRedo = onRedo;
    this.onReset = onReset;

    this.hud = document.getElementById("hud");
    this.minimap = document.getElementById("minimap");
    this.minimapCtx = this.minimap.getContext("2d");
    this.panel = document.getElementById("panel");
    this.panelTitle = document.getElementById("panelTitle");
    this.panelToggle = document.getElementById("panelToggle");
    this.controlsHint = document.getElementById("controlsHint");
    this.controlsToggle = document.getElementById("controlsToggle");
    this.airspaceList = document.getElementById("airspaceList");
    this.resetBtn = document.getElementById("resetBtn");
    this.playBtn = document.getElementById("playBtn");   // P0-B4: main.js sets this.onPlay
    this.currentInside = document.getElementById("currentInside");
    this.speedControls = document.getElementById("speedControls");
    this.modeChip = document.getElementById("modeChip");
    this.easyModeIntro = document.getElementById("easyModeIntro");
    this.easyModeIntroClose = document.getElementById("easyModeIntroClose");
    this.undoBtn = document.getElementById("undoBtn");
    this.redoBtn = document.getElementById("redoBtn");
    this.historyToggle = document.getElementById("historyToggle");
    this.historyToggleIcon = document.getElementById("historyToggleIcon");
    this.historyPanel = document.getElementById("historyPanel");
    this.historyList = document.getElementById("historyList");
    this.historyCount = document.getElementById("historyCount");
    this.historyCursor = document.getElementById("historyCursor");
    this.airspaceFilter = document.getElementById("airspaceFilter");
    this.crosshairs = document.getElementById("crosshairs");
    this.crosshairInfo = document.getElementById("crosshairInfo");
    this.viewModeBadge = document.getElementById("viewModeBadge");
    this.minimapLabel = document.getElementById("minimapLabel");
    this.hdgCompass = document.getElementById("hdgCompass");
    this.headingDigital = document.getElementById("heading");
    this.identifyPanel = document.getElementById("identifyPanel");
    this.placeLabel = document.getElementById("placeLabel");
    this.altTape = document.getElementById("altTape");
    this.altTapeCtx = this.altTape?.getContext("2d") ?? null;
    this.attitudeCanvas = document.getElementById("attitudeIndicator");
    this.attitudeCtx = this.attitudeCanvas?.getContext("2d") ?? null;
    this.toggleAltBtn = document.getElementById("toggleAltTape");
    this.toggleAttitudeBtn = document.getElementById("toggleAttitude");
    this.togglePauseBtn = document.getElementById("togglePause");
    this.toggleStrictCaatBtn = document.getElementById("toggleStrictCaat");

    // Betterment-2 P2.T3/T4: altitude advisor + single-banner alert queue.
    // All warnings (geofence, RTH, altitude) funnel through `alerts`; one
    // banner shows the top-priority alert, the rest become chips.
    this.altitudeAdvisor = new AltitudeAdvisor(alerts);
    this.alertBanner = document.getElementById("alertBanner");
    this.alertChips = document.getElementById("alertChips");
    alerts.subscribe((payload) => this._renderAlerts(payload));

    // Cached HUD element refs (avoid per-frame querySelector in updateHUD)
    this._el = {
      latlon: this.hud?.querySelector("#latlon") ?? null,
      alt: this.hud?.querySelector("#alt") ?? null,
      speed: this.hud?.querySelector("#speed") ?? null,
      vsi: this.hud?.querySelector("#vsi") ?? null,
      wind: this.hud?.querySelector("#wind") ?? null,
      gval: this.hud?.querySelector("#gval") ?? null,
      battery: this.hud?.querySelector("#batteryChip") ?? null,
      signal: this.hud?.querySelector("#signalChip") ?? null,
      signalText: this.hud?.querySelector("#signalText") ?? null,
      nextAirspace: this.hud?.querySelector("#nextAirspaceChip") ?? null,
      nextAirspaceRow: this.hud?.querySelector("#nextAirspaceRow") ?? null,
    };
    this._signalBars = this._el.signal
      ? Array.from(this._el.signal.querySelectorAll(".bar"))
      : [];

    // P3.T7: vertical speed indicator. EMA smoothing on dy/dt with
    // alpha=0.2 (the playbook's spec) — fast enough to feel responsive
    // during pull-ups, slow enough that physicsStep substep boundaries
    // don't make the value flicker.
    this._lastAltM = null;
    this._vsiSmoothMs = 0;

    // P4.T6: world-frame velocity smoother for the predictive chip.
    // (dx/dt, dy/dt, dz/dt) from previous position, EMA-smoothed so the
    // 30 s projection doesn't jitter when the user nudges the sticks.
    this._predPrevPos = null;
    this._predVel = { x: 0, y: 0, z: 0 };
    this._predNextKey = null;

    // Visibility flags
    this.altTapeVisible = true;
    this.attitudeVisible = false;

    this._compassDisplayHeading = 0;
    this._compassHeadingReady = false;
    this._identifyPanelKey = "";
    this._identifyExpanded = false;       // P4.T3: identify-card cap expander
    this._lastIdentifyEntries = [];

    this.showMapUnderlay = true;
    this.showFov = true;
    this.radarCenterAircraft = true;
    this._minimapTiles = new MinimapTileCache(7);
    this._hudCache = {};
    // Theme swap must repaint guarded canvas draws (the compass caches its
    // last drawn heading) — reuse the existing force-repaint idiom.
    onThemeChange(() => { this._hudCache = {}; });
    this._adminCache = null;
    this._lastGeoKey = "";
    this._lastAdminPos = null; // { x, z } world-metres, for teleport-jump detection
    this._flyToTargetId = null;
    this._listFilter = "";
    this._tourRunning = false;
    this._flyToToast = document.getElementById("flyToToast");
    this._flyToToastT = null;

    this.tourSkipBtn = document.getElementById("tourSkipBtn");
    this.tourEndBtn = document.getElementById("tourEndBtn");

    // Radar pan/zoom — center in world metres, metres per pixel
    this._radarCenter = { x: 0, z: 0 };
    this._radarScale = 300_000 / (260 / 2);
    this._radarDrag = null;
    this._radarActive = false;

    // P5.T4: offscreen bake of the static airspace polygons — blitted per
    // frame instead of re-stroking ~144 rings. (re)created lazily on first
    // drawMinimap and re-baked only when appearance/position/zoom changes.
    this._minimapBake = null;
    this._bakeCenter = { x: 0, z: 0 };
    this._bakeSig = null;
    this._heatLayer2d = null;

    // U-toggle: 'metric' shows m/km/h; 'aero' shows ft/kt/NM
    this.unitSystem = "metric";
    // M-toggle: when true, orthographic map fills viewport and the 3D scene
    // becomes a small bottom-right inset. Default false (3D primary).
    this.mapPrimary = false;
    // Notification callback for main.js to resize the WebGL renderer
    this.onMapPrimaryChange = null;
    // Betterment-6: (key, on) → main flips the ground-detail layer + persists.
    this.onGroundLayerToggle = null;

    this._buildPanel();
    this._buildViewPanel();
    this._buildTourSection();
    this._buildSpeedControls();
    this._buildDisplayOptions();
    this._buildAirspaceGroups();
    this._buildQuickWarpChips();
    this._buildInputOptions();
    this._buildAltLimits();
    this._initHistoryCollapse();
    this._initRadioLogCollapse();
    this._initPanelGroups();
    this._bindRadar();
    this._bind();
    // P0-B7: the help-card collapse timer starts at startScreenDismissed(),
    // not here — the 5 s used to burn while the start screen was still up.
    this._initEasyModeIntro();
    this._initHudMode();
    this._initTourEndedCard();
    this._initTierUi();   // A4/A5: gate badges, locked controls, footer chip
  }

  setTourRunning(on) {
    this._tourRunning = on;
    if (this.tourShortBtn) this.tourShortBtn.disabled = on;
    if (this.tourFullBtn) this.tourFullBtn.disabled = on;
    if (this.tourSkipBtn) this.tourSkipBtn.disabled = !on;
    if (this.tourEndBtn) this.tourEndBtn.disabled = !on;
    if (this.playBtn) this.playBtn.disabled = on;   // game.start() refuses mid-tour anyway
    if (this.panelTitle && on) {
      this.panelTitle.textContent = "Airspace Tour · In flight";
    } else if (this.panelTitle && !on) {
      // P0-B5: the inside-chip rebuild only rewrites the title when the
      // containing set changes, so the header stayed "In flight" after a
      // tour. Put the explore title back and drop the cache key so the next
      // HUD tick recomputes it from the current position.
      this.panelTitle.textContent = "Thai Airspace · Bangkok";
      if (this._hudCache) this._hudCache.insideKey = null;
    }
    if (on) this._hideTourEndedCard();
  }

  // ── P0-B5: tour-ended card ──────────────────────────────────────────────
  // Shown on every non-silent tour stop (End tour, Esc → End, natural
  // finale) so the player is never left at 40 000 ft with no next step.
  // Reuses the gc-card idiom; Esc = Explore here, Enter = the primary.

  _initTourEndedCard() {
    window.addEventListener("tour:ended", (e) => {
      const d = e.detail ?? {};
      if (d.silent) return;   // reset-during-tour: the reset is the next step
      this._showTourEndedCard(d.reason === "finished");
    });
    window.addEventListener("keydown", (e) => {
      const card = this._tourEndedCard;
      if (!card || card.hasAttribute("hidden")) return;
      if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); this._hideTourEndedCard(); }
      else if (e.key === "Enter") { e.preventDefault(); e.stopImmediatePropagation(); card.querySelector(".gc-btn-primary")?.click(); }
    });
  }

  _buildTourEndedCard() {
    const overlay = document.createElement("div");
    overlay.id = "tourEndedCard";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Tour ended");
    overlay.setAttribute("hidden", "");
    const card = document.createElement("div");
    card.className = "gc-card";
    const title = document.createElement("div");
    title.className = "gc-title";
    title.id = "tourEndedTitle";
    const body = document.createElement("div");
    body.className = "gc-body";
    body.id = "tourEndedBody";
    const btns = document.createElement("div");
    btns.className = "gc-btns";
    const mk = (id, text, onClick) => {
      const b = document.createElement("button");
      b.type = "button"; b.id = id; b.textContent = text;
      b.addEventListener("click", () => { this._hideTourEndedCard(); onClick(); });
      btns.appendChild(b);
      return b;
    };
    mk("tourEndedReturnBtn", "Return to Bangkok", () => this._doReset());
    mk("tourEndedHereBtn",   "Explore here",      () => {});
    mk("tourEndedPlayBtn",   "Play — Sky Guardian", () => this.onPlay?.());
    card.appendChild(title);
    card.appendChild(body);
    card.appendChild(btns);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
    this._tourEndedCard = overlay;
  }

  _showTourEndedCard(finished) {
    if (!this._tourEndedCard) this._buildTourEndedCard();
    const c = this._tourEndedCard;
    c.querySelector("#tourEndedTitle").textContent = finished ? "TOUR COMPLETE" : "TOUR ENDED";
    c.querySelector("#tourEndedBody").textContent  = finished
      ? "Welcome to Explore — you are back over Bangkok. Where next?"
      : "Where next?";
    const ret  = c.querySelector("#tourEndedReturnBtn");
    const here = c.querySelector("#tourEndedHereBtn");
    const play = c.querySelector("#tourEndedPlayBtn");
    // After the finale the player is already home, so "Explore here" leads.
    ret.className  = finished ? "gc-btn-secondary" : "gc-btn-primary";
    here.className = finished ? "gc-btn-primary"   : "gc-btn-secondary";
    play.className = "gc-btn-secondary";
    ret.textContent  = finished ? "Return to Bangkok" : "Return to Bangkok (Enter)";
    here.textContent = finished ? "Explore here (Enter)" : "Explore here (Esc)";
    play.textContent = "Play — Sky Guardian";
    c.removeAttribute("hidden");
    // Review fix: onStop (→ freestyle → maybeShowCoach) runs before
    // tour:ended, so a first-run coach may already be up — park it, unseen,
    // until this card closes.
    if (this._coachEl && !this._coachEl.hidden) {
      this._coachEl.hidden = true;
      this._coachPending = true;
      this._coachShownThisSession = false;
      try { localStorage.removeItem(UI.COACH_KEY); } catch { /* private mode */ }
    }
  }

  _hideTourEndedCard() {
    this._tourEndedCard?.setAttribute("hidden", "");
    if (this._coachPending) this.maybeShowCoach();   // P0-B7: deferred first-run coach
  }

  _buildTourSection() {
    const el = document.getElementById("tourGuideSection");
    if (!el || !this.tourGuide?.data) return;
    const meta = this.tourGuide.data.meta ?? {};
    const short = this.tourGuide.variants.short;
    const full = this.tourGuide.variants.full;
    el.innerHTML = `
      <p class="tour-intro">${meta.tagline ?? "Guided flight from Bangkok through the volumes that matter."}</p>
      <div class="tour-actions">
        <button type="button" id="tourShortBtn" class="primary">${short?.label ?? "Express tour"}</button>
        <button type="button" id="tourFullBtn" data-gated="fullTour">${full?.label ?? "Full tour"}</button>
      </div>
      <p class="tour-hint">Takeoff → smooth warp to each stop → Welcome to Explore. Skip anytime.</p>`;
    this.tourShortBtn = document.getElementById("tourShortBtn");
    this.tourFullBtn = document.getElementById("tourFullBtn");
    this.tourFullBtn?.appendChild(makeFullBadge());   // A4: shown only while locked (CSS)
    this._bindTour();
  }

  /**
   * Start a tour variant and put the panel into its tour state (buttons,
   * "In flight" title). P0-B5: also the start screen's Tour entry (main.js),
   * which used to call tourGuide.start() directly and skipped this state.
   * @returns {boolean} whether the tour started
   */
  startTour(id) {
    if (!this.tourGuide || this._tourRunning) return false;
    // A4: the full country tour is Full; a locked click opens the card and nothing else.
    if (id === "full" && tier.gated(GATED.fullTour)) { openUnlockCard(GATED.fullTour); return false; }
    const ok = this.tourGuide.start(id);
    if (ok) {
      this.setTourRunning(true);
      this._flyToTargetId = null;
    }
    return !!ok;
  }

  _bindTour() {
    if (this._tourBound) return;
    this._tourBound = true;
    this.tourShortBtn?.addEventListener("click", () => this.startTour("short"));
    this.tourFullBtn?.addEventListener("click", () => this.startTour("full"));
    this.tourSkipBtn?.addEventListener("click", () => this.tourGuide?.skipToNext());
    this.tourEndBtn?.addEventListener("click", () => this.tourGuide?.stop());
  }

  _buildSpeedControls() {
    if (!this.speedControls) return;
    this.speedControls.innerHTML = SPEED_PRESETS.map((p) =>
      `<button type="button" class="speed-btn${p.id === "1x" ? " active" : ""}" data-preset="${p.id}" title="${p.kmh} km/h">${p.label}</button>`
    ).join("");
    this.speedControls.querySelectorAll(".speed-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.drone.setSpeedPreset(btn.dataset.preset);
        this.syncSpeedButtons();
        this._hudCache.speedLine = null;
        this._updateModeChip();
      });
    });
  }

  syncSpeedButtons() {
    if (!this.speedControls) return;
    const id = this.drone.speedPresetId;
    this.speedControls.querySelectorAll(".speed-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.preset === id);
    });
  }

  setRadarMapDefault(on) {
    this.showMapUnderlay = on;
    const radarMapHud = document.getElementById("optRadarMapHud");
    if (radarMapHud) radarMapHud.checked = on;
  }

  setRadarCenterDefault(on) {
    this.radarCenterAircraft = on;
    const centerCb = document.getElementById("optRadarCenter");
    if (centerCb) centerCb.checked = on;
    if (on) {
      this._radarCenter.x = this.drone.position.x;
      this._radarCenter.z = this.drone.position.z;
    }
    this._updateRadarLabel();
  }

  // Betterment-2 P3.T3/T4 (E2): render the collapsible flight-history block —
  // count badge, cursor, undo/redo state, and the newest-first list.
  updateHistoryButtons({ canUndo, canRedo, index, total, entries = [] }) {
    if (this.undoBtn) this.undoBtn.disabled = !canUndo;
    if (this.redoBtn) this.redoBtn.disabled = !canRedo;
    if (this.historyCount) this.historyCount.textContent = String(total);
    if (this.historyCursor) {
      this.historyCursor.textContent = total ? `${index + 1}/${total}` : "—";
    }
    if (this.historyList) {
      this.historyList.innerHTML = entries.map((e) => {
        const glyph = HISTORY_GLYPHS[e.type] ?? "·";
        const cls = e.i === index ? ' class="current"' : "";
        const label = (e.label || e.type).replace(/[<>&]/g, "");
        return `<li${cls}><span class="h-type">${glyph}</span><span class="h-label">${label}</span></li>`;
      }).join("");
    }
  }

  _initHistoryCollapse() {
    if (!this.historyToggle || !this.historyPanel) return;
    let collapsed = true;
    try {
      collapsed = localStorage.getItem("kuson.history.collapsed") !== "0";
    } catch { /* default collapsed */ }
    const apply = () => {
      this.historyPanel.classList.toggle("collapsed", collapsed);
      this.historyToggle.classList.toggle("expanded", !collapsed);
    };
    apply();
    this.historyToggle.addEventListener("click", () => {
      collapsed = !collapsed;
      try { localStorage.setItem("kuson.history.collapsed", collapsed ? "1" : "0"); } catch { /* ignore */ }
      apply();
    });
  }

  // B11.T2 — View panel: one checkbox row per uiPrefs.UI_ELEMENTS registry
  // entry, grouped under its registry `group`, plus a mode-tab switcher
  // (B11.T6) and a "Reset layout" button.
  //
  // Tabs: Auto previews/edits the persisted `global` bucket (today's
  // pre-T6 behavior — a click routes through uiPrefs.set(id, v), which
  // while a profile mode is actually live routes to the SESSION layer per
  // the T6 routing rule; that's intentional "live" behavior, see the
  // routing-rule comment in uiPrefs.js set()). Freestyle/Learning/Game
  // preview/edit that mode's persisted `modes[mode]` bucket via
  // uiProfiles.effectiveFor(mode) / uiPrefs.set(id, v, {mode}) — independent
  // of whatever mode is actually live right now.
  _buildViewPanel() {
    const tabsEl = document.getElementById("viewModeTabs");
    const rowsEl = document.getElementById("viewRows");
    const resetBtn = document.getElementById("viewResetLayout");
    if (!rowsEl) return;

    // B11.T3: theme row — sits above the mode tabs so it's the first
    // control in the View section body. Initializes to the persisted
    // theme (theme.current, resolved at module load) and applies on change.
    const themeRowEl = document.getElementById("themeRow");
    if (themeRowEl) {
      themeRowEl.innerHTML = `
        <label class="opt" data-gated="themes">
          Theme <span class="badge-full">Full</span>
          <select id="optTheme" class="opt-select">
            ${Object.entries(THEMES).map(([name, t]) => `<option value="${name}">${t.label}</option>`).join("")}
          </select>
        </label>`;
      const themeSel = themeRowEl.querySelector("#optTheme");
      if (themeSel) {
        // A4: Daylight/NVG/Amber are Full. A persisted one does not survive a
        // locked boot; a locked pick reverts to Classic and opens the card.
        if (tier.gated(GATED.themes) && theme.current !== THEMES.classic) applyTheme("classic");
        themeSel.value = Object.keys(THEMES).find((name) => THEMES[name] === theme.current) ?? "classic";
        themeSel.addEventListener("change", () => {
          if (themeSel.value !== "classic" && tier.gated(GATED.themes)) {
            themeSel.value = "classic";
            openUnlockCard(GATED.themes);
            return;
          }
          applyTheme(themeSel.value);
        });
        this._themeSel = themeSel;
      }
    }

    // B11.T6: mode tabs — Auto/Freestyle/Learning/Game all clickable now.
    // TAB_MODES maps a tab index to the uiPrefs `modes` key it edits; Auto
    // (index 0) has no mode key — it edits `global`.
    const TAB_LABELS = ["Auto", "Freestyle", "Learning", "Game"];
    const TAB_MODES = [null, "freestyle", "learning", "game"];
    let activeTab = 0;
    const renderTabs = () => {
      if (!tabsEl) return;
      tabsEl.innerHTML = TAB_LABELS.map((label, i) =>
        `<button type="button" class="${i === activeTab ? "active" : ""}" data-tab-index="${i}">${label}</button>`
      ).join("");
      tabsEl.querySelectorAll("button[data-tab-index]").forEach((btn) => {
        btn.addEventListener("click", () => {
          activeTab = Number(btn.dataset.tabIndex);
          renderTabs();
          refreshRows();
        });
      });
    };
    renderTabs();

    const byGroup = new Map();
    for (const entry of uiPrefs.UI_ELEMENTS) {
      if (!byGroup.has(entry.group)) byGroup.set(entry.group, []);
      byGroup.get(entry.group).push(entry);
    }
    const rowHtml = (entry) => {
      const warn = VIEW_ALERT_IDS.has(entry.id) ? "⚠ " : "";
      const key = VIEW_KEY_HINTS[entry.id];
      return `
        <label class="view-row" data-view-id="${entry.id}">
          <input type="checkbox" id="view_${entry.id}" />
          <span class="view-label">${warn}${entry.label}</span>
          ${key ? `<span class="view-key">${key}</span>` : ""}
        </label>`;
    };
    rowsEl.innerHTML = VIEW_GROUP_ORDER
      .filter((g) => byGroup.has(g))
      .map((g) => `<div class="view-group-head">${g}</div>${byGroup.get(g).map(rowHtml).join("")}`)
      .join("");

    const checkboxFor = (id) => document.getElementById(`view_${id}`);
    // Auto (index 0): effective global state (uiPrefs.isVisible, no mode arg
    // — session-aware, "what's on screen right now"). Freestyle/Learning/
    // Game: that mode's persisted-override preview (uiProfiles.effectiveFor
    // — session-free, "what does this mode's saved layout look like").
    const refreshRows = () => {
      const mode = TAB_MODES[activeTab];
      const map = mode ? uiProfiles.effectiveFor(mode) : null;
      for (const entry of uiPrefs.UI_ELEMENTS) {
        const cb = checkboxFor(entry.id);
        if (cb) cb.checked = mode ? map[entry.id] : uiPrefs.isVisible(entry.id);
      }
    };
    refreshRows();

    rowsEl.querySelectorAll("input[type=checkbox]").forEach((cb) => {
      const id = cb.id.slice("view_".length);
      cb.addEventListener("change", () => {
        const mode = TAB_MODES[activeTab];
        if (mode) {
          uiPrefs.set(id, cb.checked, { mode });
        } else {
          // Auto tab: plain set() — while a profile mode is actually live
          // this routes to the SESSION layer instead of persisting global
          // (uiPrefs.js set()'s B11.T6 routing rule). Intentional.
          uiPrefs.set(id, cb.checked);
        }
      });
    });

    // Any other path (keys, HUD buttons, pro-chip, radar ⚙) that changes a
    // registry id's visibility also fires this — keeps every row truthful.
    uiPrefs.onChange(() => refreshRows());

    // B11.T10 — Focus mode row, appended at the bottom of the VIEW section.
    // Deliberately NOT a uiPrefs.UI_ELEMENTS registry entry: focus is
    // session-only ACTION state (like identify mode or a fly-to in
    // progress), not a persisted layout preference — it always starts OFF
    // and is never read from or written to localStorage. Bound both ways to
    // the live focus state via main.js's onFocusToggle/setFocusState, same
    // shape as setLabelsVisible()/#optLabels just does for a different
    // owner (the layer instead of the focus closure).
    rowsEl.insertAdjacentHTML("beforeend", `
      <label class="view-row" id="focusModeRow">
        <input type="checkbox" id="optFocusMode" />
        <span class="view-label">Focus mode</span>
        <span class="view-key">F</span>
      </label>`);
    this._focusModeChk = document.getElementById("optFocusMode");
    this._focusModeChk?.addEventListener("change", () => {
      this.onFocusToggle?.();
    });

    resetBtn?.addEventListener("click", () => {
      const mode = TAB_MODES[activeTab];
      if (mode) {
        uiPrefs.resetMode(mode);
      } else {
        uiPrefs.resetGlobal();
      }
    });

    // B11.T4: the View section's own collapsible-head/body pair (B11.T2) was
    // unified into the panel-group mechanism — #viewSectionToggle/#viewSection
    // are now plain passthrough markup inside the VIEW group, whose header
    // (_initPanelGroups) is the single collapse control. No per-element click
    // wiring here anymore (that would be a second, nested collapse toggle).
  }

  _buildDisplayOptions() {
    const el = document.getElementById("displayOptions");
    if (!el) return;
    el.innerHTML = `
      <label class="opt"><input type="checkbox" id="optMilitary" checked /> Show military airspaces (RTAF/RTN)</label>
      <label class="opt"><input type="checkbox" id="optLabels" /> 3D airspace labels</label>
      <label class="opt"><input type="checkbox" id="optHeights" checked /> Label floor &amp; ceiling (ft)</label>
      <label class="opt">
        Ground detail
        <select id="optGroundQuality" class="opt-select">
          <option value="low">Low (z10)</option>
          <option value="med" selected>Medium (z11)</option>
          <option value="high">High (z12)</option>
          <option value="ultra">Ultra (z13)</option>
          <option value="auto">Auto (alt-adaptive)</option>
        </select>
      </label>
      <label class="opt">
        Time of day
        <select id="optTimeOfDay" class="opt-select">
          <option value="day" selected>Day</option>
          <option value="dusk">Dusk</option>
          <option value="night">Night</option>
          <option value="auto">Auto (Bangkok clock)</option>
        </select>
      </label>
      <label class="opt"><input type="checkbox" id="optTerrain" /> Terrain relief</label>
      <label class="opt"><input type="checkbox" id="optTerrainShade" /> Terrain shading</label>
      <label class="opt"><input type="checkbox" id="optCityLights" /> City lights</label>
      <label class="opt"><input type="checkbox" id="optWater" /> Water shimmer</label>
      <label class="opt"><input type="checkbox" id="optAirports" /> Airport markers</label>
      <label class="opt"><input type="checkbox" id="optRangeRings" /> Range rings (50/100/200 km)</label>
      <label class="opt"><input type="checkbox" id="optProvinces" /> Province names</label>
      <label class="opt"><input type="checkbox" id="optVolumeGlow" /> Volume glow</label>
      <label class="opt"><input type="checkbox" id="optInteriorFade" /> Interior fade</label>
      <label class="opt"><input type="checkbox" id="optDeclutter" /> Declutter</label>
      <label class="opt"><input type="checkbox" id="optEnhancedGfx" /> Enhanced graphics</label>
      <label class="opt"><input type="checkbox" id="optLiveFlights" /> Show air traffic</label>
      <label class="opt" data-gated="liveCustom">
        Flight source
        <select id="optFlightSource" class="opt-select">
          <option value="mock">Simulated (offline)</option>
          <option value="custom">My receiver (aircraft.json)</option>
          <option value="airplaneslive">airplanes.live (community)</option>
          <option value="adsbfi">adsb.fi (community)</option>
          <option value="adsblol">adsb.lol (community, needs proxy)</option>
          <option value="opensky-proxy">OpenSky (needs proxy)</option>
        </select>
      </label>
      <label class="opt" id="feedUrlRow">
        Receiver URL
        <input type="url" id="optFeedUrl" spellcheck="false" placeholder="http://…/data/aircraft.json" />
      </label>
      <label class="opt"><input type="checkbox" id="optFlightExtras" /> Photos, logos, routes (third-party)</label>
      <div id="communityNotice" class="opt" style="font-size:11px;color:#ffb454">Community feed — non-commercial terms; you are responsible for your use</div>
      <label class="opt">
        Update interval
        <select id="optFlightInterval" class="opt-select">
          <option value="5000">5 s</option>
          <option value="10000">10 s</option>
          <option value="15000">15 s</option>
          <option value="30000">30 s</option>
          <option value="60000">60 s</option>
        </select>
      </label>
      <div id="liveFlightsStatus" class="opt" style="opacity:.75;font-size:11px">Air traffic: off</div>
      <div id="trafficHeatBlock" data-gated="trafficHeat">
        <div class="opt" style="margin-top:6px;font-size:11px;opacity:.6;text-transform:uppercase;letter-spacing:.06em">Traffic heat <span class="badge-full">Full</span></div>
        <div class="opt gate-note" id="trafficHeatGateNote">Traffic-heat recorder is part of Full · <a href="#" id="trafficHeatUnlock">Unlock Full</a></div>
        <label class="opt"><input type="checkbox" id="optHeatRecord" /> Record traffic heat</label>
        <label class="opt">Writer
          <select id="optHeatWriter" class="opt-select">
            <option value="browser">This browser</option>
            <option value="sidecar">Sidecar import</option>
          </select>
        </label>
        <label class="opt">Window
          <select id="optHeatWindow" class="opt-select">
            <option value="1h">Last 1h</option>
            <option value="6h">Last 6h</option>
            <option value="24h">Last 24h</option>
            <option value="7d">Last 7d</option>
            <option value="all">All recorded</option>
            <option value="custom">Custom…</option>
          </select>
        </label>
        <div id="heatCustomRange" class="opt" style="display:none">
          <input type="datetime-local" id="optHeatFrom" />
          <input type="datetime-local" id="optHeatTo" />
        </div>
        <label class="opt"><input type="checkbox" id="optHeat2d" /> Show on radar</label>
        <label class="opt"><input type="checkbox" id="optHeat3d" /> Show 3D heat plane</label>
        <label class="opt">Opacity <input type="range" id="optHeatOpacity" min="10" max="100" value="65" /></label>
        <button type="button" id="optHeatClear" class="opt">Clear heat data</button>
        <button type="button" id="optHeatImport" class="opt">Import sidecar shards…</button>
        <input type="file" id="optHeatImportFile" accept=".jsonl,.json,application/json" multiple hidden />
        <div id="heatStatus" class="opt" style="opacity:.75;font-size:11px">Traffic heat: off</div>
      </div>
      <div class="opt" style="margin-top:6px;font-size:11px;opacity:.6;text-transform:uppercase;letter-spacing:.06em">Sound</div>
      <label class="opt">
        Volume
        <input type="range" id="optAudioVolume" min="0" max="100" step="1" style="width:80px" />
        <output id="optAudioVolumeOut" style="font-size:11px;color:var(--muted);min-width:2.5em;text-align:right"></output>
      </label>
      <label class="opt"><input type="checkbox" id="optAudioMute" /> Mute</label>
      <label class="opt"><input type="checkbox" id="optAudioVoice" /> Voice (ATC)</label>
    `;
    const military = el.querySelector("#optMilitary");
    const labels = el.querySelector("#optLabels");
    const heights = el.querySelector("#optHeights");
    const groundQ = el.querySelector("#optGroundQuality");

    groundQ?.addEventListener("change", () => {
      this.onGroundQualityChange?.(groundQ.value);
    });

    // B10.T4: time-of-day select — restore persisted mode, wire handler.
    const timeOfDayQ = el.querySelector("#optTimeOfDay");
    const _dnS = getDayNightSettings();
    if (timeOfDayQ) timeOfDayQ.value = _dnS.mode;
    timeOfDayQ?.addEventListener("change", () => {
      this.onTimeOfDayChange?.(timeOfDayQ.value);
    });
    // Expose setter so main.js can sync UI after bootstrap reads persistence.
    this.setTimeOfDay = (m) => { if (timeOfDayQ) timeOfDayQ.value = m; };

    // Betterment-6: ground orientation layer toggles (initial state persisted;
    // main.js owns persistence + flips the matching scene group's visibility).
    // B8.T9: volumeGlow follows the same pattern; handler calls setVolumeGlow
    // via onGroundLayerToggle so main.js owns persistence.
    const gd = getGroundDetailSettings();
    const apChk = el.querySelector("#optAirports");
    const rrChk = el.querySelector("#optRangeRings");
    const pvChk = el.querySelector("#optProvinces");
    const vgChk = el.querySelector("#optVolumeGlow");
    const ifChk = el.querySelector("#optInteriorFade");
    const dcChk = el.querySelector("#optDeclutter");
    // B11.T11: enhanced graphics gate — own key (kuson.gfx.v1), not part of
    // kuson.grounddetail.v1, so it gets its own callback rather than
    // onGroundLayerToggle.
    const gfxChk = el.querySelector("#optEnhancedGfx");
    const tnChk = el.querySelector("#optTerrain");
    const tsChk = el.querySelector("#optTerrainShade");
    const clChk = el.querySelector("#optCityLights");
    const wtChk = el.querySelector("#optWater");
    if (apChk) apChk.checked = gd.airports;
    if (rrChk) rrChk.checked = gd.rangeRings;
    if (pvChk) pvChk.checked = gd.provinces;
    if (vgChk) vgChk.checked = gd.volumeGlow;
    if (ifChk) ifChk.checked = gd.interiorFade;
    if (dcChk) dcChk.checked = gd.declutter;
    if (gfxChk) gfxChk.checked = getGfxSettings().composer;
    if (tnChk) tnChk.checked = gd.terrain;
    if (tsChk) tsChk.checked = gd.terrainShade;
    if (clChk) clChk.checked = gd.cityLights;
    if (wtChk) wtChk.checked = gd.water;
    apChk?.addEventListener("change", () => this.onGroundLayerToggle?.("airports", apChk.checked));
    rrChk?.addEventListener("change", () => this.onGroundLayerToggle?.("rangeRings", rrChk.checked));
    pvChk?.addEventListener("change", () => this.onGroundLayerToggle?.("provinces", pvChk.checked));
    vgChk?.addEventListener("change", () => this.onGroundLayerToggle?.("volumeGlow", vgChk.checked));
    ifChk?.addEventListener("change", () => this.onGroundLayerToggle?.("interiorFade", ifChk.checked));
    dcChk?.addEventListener("change", () => this.onGroundLayerToggle?.("declutter", dcChk.checked));
    gfxChk?.addEventListener("change", () => this.onGfxToggle?.(gfxChk.checked));
    tnChk?.addEventListener("change", () => this.onGroundLayerToggle?.("terrain", tnChk.checked));
    tsChk?.addEventListener("change", () => this.onGroundLayerToggle?.("terrainShade", tsChk.checked));
    clChk?.addEventListener("change", () => this.onGroundLayerToggle?.("cityLights", clChk.checked));
    wtChk?.addEventListener("change", () => this.onGroundLayerToggle?.("water", wtChk.checked));

    // Betterment-4: live-flights toggle + source + cadence (persisted settings
    // set the initial control values; handlers call into main.js → the layer).
    const liveChk = el.querySelector("#optLiveFlights");
    const liveSrc = el.querySelector("#optFlightSource");
    const liveIvl = el.querySelector("#optFlightInterval");
    const lf = getLiveFlightsSettings();
    if (liveChk) liveChk.checked = lf.enabled;
    if (liveSrc) {
      // A4: your own receiver feed is Full; a stored one shows as Simulated while locked (main.js persists the same).
      liveSrc.value = lf.source === "custom" && tier.gated(GATED.liveCustom) ? "mock" : lf.source;
      this._lastFlightSource = liveSrc.value;
      this._liveSrcSel = liveSrc;
    }
    if (liveIvl) liveIvl.value = String(lf.intervalMs);
    liveChk?.addEventListener("change", () => this.onLiveFlightsToggle?.(liveChk.checked));
    const feedUrl = el.querySelector("#optFeedUrl");
    const extras = el.querySelector("#optFlightExtras");
    if (feedUrl) feedUrl.value = lf.customUrl;
    if (extras) extras.checked = lf.enrich;
    const syncFeedRows = () => {
      el.querySelector("#feedUrlRow").style.display = liveSrc.value === "custom" ? "" : "none";
      el.querySelector("#communityNotice").style.display =
        isCommunitySource(liveSrc.value) || extras.checked ? "" : "none";
    };
    syncFeedRows();
    liveSrc?.addEventListener("change", () => {
      if (liveSrc.value === "custom" && tier.gated(GATED.liveCustom)) {   // A4: locked pick → revert + card
        liveSrc.value = this._lastFlightSource ?? "mock";
        syncFeedRows();
        openUnlockCard(GATED.liveCustom);
        return;
      }
      this._lastFlightSource = liveSrc.value;
      syncFeedRows();
      this.onFlightSourceChange?.(liveSrc.value);
    });
    extras?.addEventListener("change", () => { syncFeedRows(); this.onFlightExtrasChange?.(extras.checked); });
    isolateTyping(feedUrl);
    feedUrl?.addEventListener("change", () => {
      const value = feedUrl.value.trim();
      if (value && !customFeedUrl(value)) {
        el.querySelector("#liveFlightsStatus").textContent = "Receiver URL must start with http:// or https://";
        return;
      }
      this.onFlightUrlChange?.(value);
    });
    liveIvl?.addEventListener("change", () => this.onFlightIntervalChange?.(Number(liveIvl.value)));

    const heat = getPathHeatmapSettings();
    const heatRec = el.querySelector("#optHeatRecord");
    const heatWriter = el.querySelector("#optHeatWriter");
    const heatWindow = el.querySelector("#optHeatWindow");
    const heatCustomRange = el.querySelector("#heatCustomRange");
    const heatFrom = el.querySelector("#optHeatFrom");
    const heatTo = el.querySelector("#optHeatTo");
    const heat2d = el.querySelector("#optHeat2d");
    const heat3d = el.querySelector("#optHeat3d");
    const heatOpacity = el.querySelector("#optHeatOpacity");
    const heatClear = el.querySelector("#optHeatClear");
    const heatImport = el.querySelector("#optHeatImport");
    const heatImportFile = el.querySelector("#optHeatImportFile");
    const msToLocal = (ms) => {
      if (ms == null) return "";
      const d = new Date(ms);
      const p = (n) => String(n).padStart(2, "0");
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
    };
    const localToMs = (s) => {
      if (!s) return null;
      const t = Date.parse(s);
      return Number.isFinite(t) ? t : null;
    };
    if (heatRec) heatRec.checked = heat.recordingOn;
    this._heatRecChk = heatRec || null;
    if (heatWriter) heatWriter.value = heat.writer;
    if (heatWindow) heatWindow.value = heat.viewPreset;
    if (heatCustomRange) heatCustomRange.style.display = heat.viewPreset === "custom" ? "" : "none";
    if (heatFrom) heatFrom.value = msToLocal(heat.customFrom);
    if (heatTo) heatTo.value = msToLocal(heat.customTo);
    if (heat2d) heat2d.checked = heat.show2d;
    if (heat3d) heat3d.checked = heat.show3d;
    if (heatOpacity) heatOpacity.value = String(Math.round(heat.opacity * 100));
    heatRec?.addEventListener("change", () => {
      if (heatRec.checked && tier.gated(GATED.trafficHeat)) {   // A4: controls are disabled while locked; belt and braces
        heatRec.checked = false;
        openUnlockCard(GATED.trafficHeat);
        return;
      }
      this.onHeatRecordToggle?.(heatRec.checked);
    });
    heatWriter?.addEventListener("change", () => this.onHeatWriterChange?.(heatWriter.value));
    heatWindow?.addEventListener("change", () => {
      if (heatCustomRange) heatCustomRange.style.display = heatWindow.value === "custom" ? "" : "none";
      this.onHeatWindowChange?.(heatWindow.value);
    });
    const emitCustomRange = () => {
      this.onHeatCustomRangeChange?.(localToMs(heatFrom?.value), localToMs(heatTo?.value));
    };
    heatFrom?.addEventListener("change", emitCustomRange);
    heatTo?.addEventListener("change", emitCustomRange);
    heat2d?.addEventListener("change", () => this.onHeat2dToggle?.(heat2d.checked));
    heat3d?.addEventListener("change", () => this.onHeat3dToggle?.(heat3d.checked));
    heatOpacity?.addEventListener("input", () => {
      this.onHeatOpacityChange?.(Number(heatOpacity.value) / 100);
    });
    heatClear?.addEventListener("click", () => this.onHeatClear?.());
    heatImport?.addEventListener("click", () => heatImportFile?.click());
    heatImportFile?.addEventListener("change", () => {
      const files = heatImportFile.files ? [...heatImportFile.files] : [];
      heatImportFile.value = "";
      if (files.length) this.onHeatImportFiles?.(files);
    });

    military.addEventListener("change", () => {
      this.layer.setMilitaryVisible(military.checked);
      if (!military.checked && this._flyToTargetId) {
        const target = this.layer.airspaces.find((a) => a.id === this._flyToTargetId);
        if (target && isMilitaryAirspace(target)) {
          this._flyToTargetId = null;
        }
      }
      this._refreshAirspaceList();
    });

    // B11.T6: cache the checkbox on the instance so setLabelsVisible() (the
    // layersApi setter target — see uiProfiles.js's `layers.labels` handling)
    // can sync its checked state from outside this closure, same shape as
    // setHudPro()/_applyHudMode() syncing #hudProChip.
    this._labelsChk = labels;
    labels.addEventListener("change", () => {
      this.setLabelsVisible(labels.checked);
    });
    heights.addEventListener("change", () => {
      this.layer.setShowHeights(heights.checked);
    });

    const radarMapHud = document.getElementById("optRadarMapHud");
    const fovHud = document.getElementById("optFovHud");
    if (radarMapHud) {
      radarMapHud.checked = this.showMapUnderlay;
      radarMapHud.addEventListener("change", () => {
        this.showMapUnderlay = radarMapHud.checked;
      });
    }
    if (fovHud) {
      fovHud.checked = this.showFov;
      fovHud.addEventListener("change", () => {
        this.showFov = fovHud.checked;
      });
    }
    const lfRadar = document.getElementById("optRadarLiveFlights");
    if (lfRadar) {
      lfRadar.checked = !!this.showRadarFlights;
      lfRadar.addEventListener("change", () => { this.showRadarFlights = lfRadar.checked; });
    }
  }

  /**
   * B8.T1: bind the audio handle so the Sound settings block can drive it.
   * Called from main.js after UI is built. Safe to call before or after
   * _buildDisplayOptions — it looks up the controls by id.
   */
  bindAudio(audio) {
    this._audio = audio;
    const s    = getAudioSettings();
    const volEl  = document.getElementById("optAudioVolume");
    const volOut = document.getElementById("optAudioVolumeOut");
    const muteEl = document.getElementById("optAudioMute");
    const voiceEl= document.getElementById("optAudioVoice");
    if (!volEl) return; // displayOptions not yet in DOM — no-op

    // Restore persisted values.
    volEl.value      = String(Math.round(s.volume * 100));
    if (volOut) volOut.value = `${Math.round(s.volume * 100)}%`;
    muteEl.checked   = s.muted;
    voiceEl.checked  = s.voice;

    volEl.addEventListener("input", () => {
      const v = Number(volEl.value) / 100;
      if (volOut) volOut.value = `${Math.round(v * 100)}%`;
      audio.setVolume(v);
      setAudioSettings({ volume: v });
    });
    muteEl.addEventListener("change", () => {
      audio.setMuted(muteEl.checked);
      setAudioSettings({ muted: muteEl.checked });
    });
    voiceEl.addEventListener("change", () => {
      audio.setVoiceEnabled(voiceEl.checked);
      setAudioSettings({ voice: voiceEl.checked });
    });
  }

  /** Betterment-4: reflect LiveFlightsLayer status in the Display-options line. */
  setLiveFlightsStatus(status) {
    const el = document.getElementById("liveFlightsStatus");
    if (!el) return;
    const { state, count, lastUpdated, sourceId } = status || {};
    const name = sourceId === "mock" ? "Simulated traffic" : "Live flights";
    let txt;
    switch (state) {
      case "loading": txt = `${name}: updating…`; break;
      case "ok":
        txt = `${name}: ${count} aircraft · updated ${lastUpdated ? new Date(lastUpdated).toLocaleTimeString() : ""}`;
        break;
      case "empty": txt = `${name}: no aircraft in range`; break;
      case "error":
        txt = sourceId === "custom" ? "Receiver unreachable — check the URL and CORS" : `${name}: source unreachable`;
        break;
      default: txt = "Air traffic: off";
    }
    el.textContent = txt;
  }

  setHeatStatus({ collector, cellsInView, settings, storeError, storeBackend, importNote } = {}) {
    const el = document.getElementById("heatStatus");
    if (!el) return;
    if (this._heatRecChk && settings && typeof settings.recordingOn === "boolean") {
      this._heatRecChk.checked = settings.recordingOn;
    }
    let txt = "Traffic heat: ";
    if (importNote) {
      el.textContent = `${txt}${importNote}`;
      return;
    }
    if (!settings?.recordingOn) {
      if (collector?.state === "error") {
        txt += `error — ${collector?.detail || "write failed"}`;
      } else {
        txt += "off";
      }
    } else if (settings.writer === "sidecar") {
      txt += "sidecar mode (import shards)";
    } else {
      switch (collector?.state) {
        case "recording": txt += "recording"; break;
        case "paused": txt += "paused (tab asleep)"; break;
        case "blocked": txt += "blocked — enable Live Flights"; break;
        case "error": txt += `error — ${collector?.detail || "write failed"}`; break;
        default: txt += "off";
      }
    }
    if (storeBackend === "memory" && storeError) {
      txt += ` · storage warning (${storeError})`;
    }
    if (cellsInView > 0) txt += ` · ${cellsInView} cells in view`;
    el.textContent = txt;
  }

  // ---------------- Betterment-4.1: live-flights list + detail card ----------------

  _lfBadge(a, cs) {
    const logo = a.iata ? airlineLogo(a.iata) : null;
    if (logo && logo.complete && logo.naturalWidth > 0) return `<img class="lf-logo" src="${logo.src}" alt="">`;
    return `<span class="lf-chip" style="background:${chipColor(a.icao || a.iata || cs)}">${a.iata || (a.icao || "").slice(0, 2) || "✈"}</span>`;
  }

  _refreshLiveFlightsList() {
    const lf = this.liveFlights;
    const listEl = document.getElementById("liveFlightsList");
    const countEl = document.getElementById("liveFlightsCount");
    if (!lf || !listEl) return;
    const flights = [...lf.flights.values()].filter((f) => f.fade > 0.05);
    if (countEl) countEl.textContent = String(flights.length);
    const section = document.getElementById("liveFlightsSection");
    if (section && section.classList.contains("collapsed")) return;   // cheap when hidden
    flights.sort((a, b) => (a.dist ?? 1e12) - (b.dist ?? 1e12));
    const rows = flights.slice(0, 50).map((f) => {
      const cs = f.callsign || f.id;
      const a = f.airline || {};
      const route = f.route ? `${f.route.origin?.iata || "?"}→${f.route.dest?.iata || "?"}` : "";
      const eta = f.route?.dest ? etaFor(f.fix, f.route.dest) : null;
      const sub = [a.name || "", route, eta ? `· ${eta.minsRemaining}m` : ""].filter(Boolean).join(" ");
      return `<li class="${lf.selectedId === f.id ? "sel" : ""}" data-icao="${f.id}">${this._lfBadge(a, cs)}<span class="lf-main"><span class="lf-cs">${cs}</span><br><span class="lf-sub">${sub || "…"}</span></span><button class="lf-view" data-icao="${f.id}">View</button></li>`;
    }).join("");
    listEl.innerHTML = rows || `<li class="empty-list">No air traffic — enable in Display options.</li>`;
    listEl.querySelectorAll("li[data-icao]").forEach((li) =>
      li.addEventListener("click", () => this._selectFlight(li.dataset.icao)));
    listEl.querySelectorAll("button.lf-view").forEach((b) =>
      b.addEventListener("click", (e) => { e.stopPropagation(); this.onFollowFlight?.(b.dataset.icao); }));
  }

  _selectFlight(icao) {
    this.onSelectFlight?.(icao);
    this._renderFlightCard(icao);
    document.getElementById("liveFlightsList")?.querySelectorAll("li").forEach((li) =>
      li.classList.toggle("sel", li.dataset.icao === icao));
  }

  setFollowing(id) { if (id && this.liveFlights) this._renderFlightCard(id); }

  _renderFlightCard(icao) {
    const card = document.getElementById("liveFlightsCard");
    const lf = this.liveFlights;
    if (!card || !lf) return;
    const f = lf.flights.get(icao);
    if (!f) { card.className = ""; card.innerHTML = ""; return; }
    const a = f.airline || {};
    const route = f.route ? `${f.route.origin?.name || f.route.origin?.iata || "?"} → ${f.route.dest?.name || f.route.dest?.iata || "?"}` : "Route unknown";
    const eta = f.route?.dest ? fmtEta(etaFor(f.fix, f.route.dest)) : "";
    const altFt = Math.round(f.fix.altM * 3.28084);
    const gsKt = Math.round((f.fix.velMs || 0) * 1.94384);
    const vs = Math.round((f.fix.vertRateMs || 0) * 196.85);
    card.className = "show";
    card.innerHTML =
      `<div id="lfPhoto"></div>` +
      `<div class="lf-row"><span class="lf-cs">${f.callsign || f.id}</span><span>${a.name || ""}</span></div>` +
      `<div class="lf-row"><span class="k">Aircraft</span><span>${f.fix.desc || f.bucket}${f.fix.reg ? " · " + f.fix.reg : ""}</span></div>` +
      `<div class="lf-row"><span class="k">Route</span><span>${route}</span></div>` +
      (eta ? `<div class="lf-row"><span class="k">ETA</span><span>${eta}</span></div>` : "") +
      `<div class="lf-row"><span class="k">Alt · GS · VS</span><span>${altFt} ft · ${gsKt} kt · ${vs > 0 ? "+" : ""}${vs} fpm</span></div>` +
      `<div class="lf-btns"><button data-act="follow">▶ Follow</button><button data-act="clear">✕ Clear</button></div>`;
    card.querySelector('[data-act="follow"]')?.addEventListener("click", () => this.onFollowFlight?.(icao));
    card.querySelector('[data-act="clear"]')?.addEventListener("click", () => { this.onSelectFlight?.(null); card.className = ""; card.innerHTML = ""; });
    // Re-render only when a route arrives: an empty answer would render forever.
    if (!f.route) enrichRoute(f.callsign).then((r) => { if (!r) return; f.route = r; if (lf.selectedId === icao) this._renderFlightCard(icao); });
    aircraftPhoto(f.id).then((ph) => {
      const el = document.getElementById("lfPhoto");
      if (!ph?.thumb || !el || lf.selectedId !== icao) return;
      const by = ph.by || "photographer";
      const credit = ph.link ? `<a href="${ph.link}" target="_blank" rel="noopener">${by}</a>` : by;
      el.innerHTML = `<img class="lf-photo" src="${ph.thumb}" alt=""><div class="lf-credit">© ${credit} / planespotters.net</div>`;
    });
  }

  /**
   * P3.T6 follow-up: settings panel exposing mouse sensitivity + gamepad
   * shaping (deadzone, expo, stickMode, invertY). Writes through
   * setInputSettings() (localStorage-backed) and calls
   * drone.reloadInputSettings() so changes take effect on the next
   * physicsStep without a page reload.
   *
   * Collapsible — kept tucked behind the "Controls" header so it doesn't
   * crowd the panel for users on keyboard only.
   */
  _buildInputOptions() {
    const el = document.getElementById("inputOptions");
    if (!el) return;
    const s = getInputSettings();

    // Mouse-sensitivity slider runs in milliradians-per-pixel for
    // readability. The underlying input.js setting is rad/px.
    const mouseMilli = (s.mouseSensitivity * 1000).toFixed(2);
    const mouseDefMilli = (DEFAULT_INPUT_SETTINGS.mouseSensitivity * 1000).toFixed(2);

    el.innerHTML = `
      <label class="opt">
        Mouse sensitivity
        <input type="range" id="inpMouseSens" min="0.5" max="6" step="0.05" value="${mouseMilli}" />
        <output id="inpMouseSensOut">${mouseMilli} mrad/px</output>
      </label>
      <label class="opt">
        Gamepad deadzone
        <input type="range" id="inpDeadzone" min="0" max="0.40" step="0.01" value="${s.deadzone}" />
        <output id="inpDeadzoneOut">${(s.deadzone * 100).toFixed(0)}%</output>
      </label>
      <label class="opt">
        Gamepad expo
        <input type="range" id="inpExpo" min="0" max="0.90" step="0.05" value="${s.expo}" />
        <output id="inpExpoOut">${(s.expo * 100).toFixed(0)}%</output>
      </label>
      <label class="opt">
        Gamepad stick mode
        <select id="inpStickMode" class="opt-select">
          <option value="2" ${s.stickMode === 2 ? "selected" : ""}>Mode 2 (throttle left)</option>
          <option value="1" ${s.stickMode === 1 ? "selected" : ""}>Mode 1 (throttle right)</option>
        </select>
      </label>
      <label class="opt"><input type="checkbox" id="inpInvertY" ${s.invertY ? "checked" : ""} /> Invert gamepad pitch (Y)</label>
      <button type="button" id="inpResetDefaults" class="opt-reset">Reset to defaults (${mouseDefMilli} mrad/px)</button>
    `;

    const apply = (patch) => {
      setInputSettings(patch);
      this.drone?.reloadInputSettings?.();
    };

    const mouseSens = el.querySelector("#inpMouseSens");
    const mouseSensOut = el.querySelector("#inpMouseSensOut");
    mouseSens.addEventListener("input", () => {
      const milli = parseFloat(mouseSens.value);
      mouseSensOut.textContent = `${milli.toFixed(2)} mrad/px`;
      apply({ mouseSensitivity: milli / 1000 });
    });

    const dz = el.querySelector("#inpDeadzone");
    const dzOut = el.querySelector("#inpDeadzoneOut");
    dz.addEventListener("input", () => {
      const v = parseFloat(dz.value);
      dzOut.textContent = `${(v * 100).toFixed(0)}%`;
      apply({ deadzone: v });
    });

    const expo = el.querySelector("#inpExpo");
    const expoOut = el.querySelector("#inpExpoOut");
    expo.addEventListener("input", () => {
      const v = parseFloat(expo.value);
      expoOut.textContent = `${(v * 100).toFixed(0)}%`;
      apply({ expo: v });
    });

    const stick = el.querySelector("#inpStickMode");
    stick.addEventListener("change", () => {
      apply({ stickMode: parseInt(stick.value, 10) === 1 ? 1 : 2 });
    });

    const invY = el.querySelector("#inpInvertY");
    invY.addEventListener("change", () => {
      apply({ invertY: invY.checked });
    });

    el.querySelector("#inpResetDefaults").addEventListener("click", () => {
      setInputSettings({ ...DEFAULT_INPUT_SETTINGS });
      this.drone?.reloadInputSettings?.();
      // Re-render so the controls reflect the reset.
      this._buildInputOptions();
    });

    // Collapsible header wiring (matches drone-rules pattern).
    const toggle = document.getElementById("inputOptionsToggle");
    if (toggle && !toggle._bound) {
      toggle.addEventListener("click", () => {
        const collapsed = el.classList.toggle("collapsed");
        toggle.classList.toggle("expanded", !collapsed);
      });
      toggle._bound = true;
    }
  }

  // Betterment-2 P2.T2: per-aircraft ceiling editor. One row per preset with
  // editable operational + regulated metres and a reset. Values feed the
  // altitude advisor (src/altitudeAdvisor.js) via src/ceilings.js, persisted
  // to localStorage. UFO (null ceilings) is shown as "Unlimited", read-only.
  _buildAltLimits() {
    const el = document.getElementById("altLimits");
    if (!el) return;

    const cell = (presetId, band, c) => {
      if (!c) return `<span class="alt-unlimited">—</span>`;
      return `<input type="number" class="alt-input" data-preset="${presetId}" data-band="${band}"
        min="10" step="10" value="${Math.round(c.m)}" /> <span class="alt-ref">${c.ref}</span>`;
    };

    const rows = SPEED_PRESETS.map((p) => {
      const c = getCeilings(p.id);
      const unlimited = !c.operational && !c.regulated;
      return `
        <div class="alt-row" data-preset="${p.id}">
          <div class="alt-name">${p.display}</div>
          <div class="alt-band"><span class="alt-lab">Op</span> ${cell(p.id, "operational", c.operational)}</div>
          <div class="alt-band"><span class="alt-lab">Reg</span> ${cell(p.id, "regulated", c.regulated)}</div>
          <button type="button" class="alt-reset" data-preset="${p.id}" ${unlimited ? "disabled" : ""} title="Reset to defaults">↺</button>
        </div>`;
    }).join("");

    el.innerHTML = `
      <div class="alt-hint">Warning thresholds per aircraft (metres). Op = service ceiling · Reg = legal limit.</div>
      ${rows}`;

    el.querySelectorAll("input.alt-input").forEach((inp) => {
      inp.addEventListener("change", () => {
        const m = parseFloat(inp.value);
        if (setCeiling(inp.dataset.preset, inp.dataset.band, m)) {
          // re-read (clamps/normalises) and reflect
          const c = getCeilings(inp.dataset.preset);
          inp.value = Math.round(c[inp.dataset.band].m);
        } else {
          // invalid → restore from current effective value
          const c = getCeilings(inp.dataset.preset);
          inp.value = Math.round(c[inp.dataset.band].m);
        }
      });
    });

    el.querySelectorAll("button.alt-reset").forEach((btn) => {
      btn.addEventListener("click", () => {
        resetCeilings(btn.dataset.preset);
        this._buildAltLimits(); // re-render the row(s) at defaults
      });
    });

    const toggle = document.getElementById("altLimitsToggle");
    if (toggle && !toggle._bound) {
      toggle.addEventListener("click", () => {
        const collapsed = el.classList.toggle("collapsed");
        toggle.classList.toggle("expanded", !collapsed);
      });
      toggle._bound = true;
    }
  }

  _bind() {
    // Closed on a first visit, so the sky is the first thing seen; the choice is kept.
    const showPanel = (open) => { this.panel.classList.toggle("collapsed", !open); this.panelToggle.textContent = open ? "Close" : "Menu"; this.panelToggle.setAttribute("aria-expanded", String(open)); };
    let panelOpen = false;
    try { panelOpen = localStorage.getItem(PANEL_OPEN_KEY) === "1"; } catch { /* private mode */ }
    showPanel(panelOpen);
    this.panelToggle.addEventListener("click", () => {
      const open = this.panel.classList.contains("collapsed");
      showPanel(open);
      try { localStorage.setItem(PANEL_OPEN_KEY, open ? "1" : "0"); } catch { /* private mode */ }
    });
    this.controlsToggle.addEventListener("click", () => this.toggleHelpCard());
    this.playBtn?.addEventListener("click", () => { this._hideTourEndedCard(); this.onPlay?.(); });
    this.resetBtn.addEventListener("click", () => this._doReset());
    this.undoBtn?.addEventListener("click", () => { if (inputAllowed("historyUndo")) this.onUndo?.(); });
    this.redoBtn?.addEventListener("click", () => { if (inputAllowed("historyUndo")) this.onRedo?.(); });
    this.airspaceFilter?.addEventListener("input", () => {
      this._listFilter = this.airspaceFilter.value.trim().toLowerCase();
      this._refreshAirspaceList();
    });

    // Telemetry-pane toggles — routed through uiPrefs so the registry (and
    // the View-panel checkboxes) stay the single source of truth.
    this.toggleAltBtn?.addEventListener("click", () => uiPrefs.toggle("altTape"));
    this.toggleAttitudeBtn?.addEventListener("click", () => uiPrefs.toggle("attitude"));
    this.togglePauseBtn?.addEventListener("click", () => this._togglePauseFromButton());
    this.toggleStrictCaatBtn?.addEventListener("click", () => this._toggleStrictCaat());
    this._syncStrictCaatButton();   // reflect persisted state on load

    // Global keyboard: U units / M map-primary / + - zoom map
    window.addEventListener("keydown", (e) => {
      if (e.repeat) return;
      // Ignore when typing into the filter input (or any text-like field)
      const tag = (e.target?.tagName || "").toUpperCase();
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      const k = e.key.toLowerCase();
      if (k === "u") {
        if (!inputAllowed("layerToggles")) return;
        this.toggleUnits();
        e.preventDefault();
      } else if (k === "m") {
        if (!inputAllowed("layerToggles")) return;
        this.toggleMapPrimary();
        e.preventDefault();
      } else if (k === "+" || k === "=") {
        this.zoomRadar(1 / 1.25);   // smaller scale → tighter view (zoom in)
        e.preventDefault();
      } else if (k === "-" || k === "_") {
        this.zoomRadar(1.25);
        e.preventDefault();
      } else if (k === "j") {
        if (!inputAllowed("viewToggles")) return;
        uiPrefs.toggle("altTape");
        e.preventDefault();
      } else if (k === "h") {
        if (!inputAllowed("viewToggles")) return;
        uiPrefs.toggle("attitude");
        e.preventDefault();
      } else if (k === "t") {
        if (!inputAllowed("viewToggles")) return;
        uiPrefs.toggle("panel");
        e.preventDefault();
      } else if (k === "c" || k === "?") {
        // P0-B7: open/close the grouped help card (the View registry's
        // "Controls hint" checkbox still decides whether the pill exists).
        if (!inputAllowed("viewToggles")) return;
        this.toggleHelpCard();
        e.preventDefault();
      } else if (e.key === "Escape") {
        // P0-B7: Esc closes an open help card. No preventDefault /
        // stopPropagation — pointer-lock and follow-cam release still fire.
        this.closeHelpCard();
      } else if (e.key === "`" || e.code === "Backquote") {
        if (!inputAllowed("viewToggles")) return;
        uiPrefs.toggle("debugOverlay");
        e.preventDefault();
      } else if (k === "f") {
        // B11.T10: focus mode (design §0.5.6). 'focus' is an unlisted action
        // in inputGuard's decision table, so inputAllowed('focus') is true
        // everywhere except while a typing challenge is open — exactly the
        // spec's "wire in input.js" intent, minus the module (see report:
        // input.js is input-SETTINGS, not keyboard — every other UI key
        // lives in this listener, so 'f' joins them here instead).
        if (!inputAllowed("focus")) return;
        this.onFocusToggle?.();
        e.preventDefault();
      }
      // 'P' is handled inside Drone — it owns `paused`. We just listen via
      // drone.onPauseChange to keep the button label/active state in sync.
      // 1..5 → preset switch is also owned by Drone; we just resync speed
      // buttons via drone.onPresetKeySwitch.
    });

    if (this.drone) {
      const prev = this.drone.onPauseChange;
      this.drone.onPauseChange = (on) => {
        prev?.(on);
        this._reflectPauseUI(on);
      };
      const prevPK = this.drone.onPresetKeySwitch;
      this.drone.onPresetKeySwitch = (id) => {
        prevPK?.(id);
        this.syncSpeedButtons();
        this._hudCache.speedLine = null;
        this._updateModeChip();
      };
      const prevFM = this.drone.onFlightModeChange;
      this.drone.onFlightModeChange = (mode) => {
        prevFM?.(mode);
        this._updateModeChip();
      };
      this._updateModeChip();
    }
  }

  _updateModeChip() {
    if (!this.modeChip) return;
    const mode = this.drone?.flightMode ?? FlightMode.HOVERCRAFT;
    const easy = EasyMode.enabled;
    let label;
    switch (mode) {
      case FlightMode.HOVERCRAFT: label = easy ? "[H] HOVERCRAFT · EASY MODE" : "[H] HOVERCRAFT"; break;
      case FlightMode.AIRPLANE:   label = "[A] AIRPLANE"; break;
      case FlightMode.DRONE:      label = "[D] DRONE"; break;
      case FlightMode.UFO:        label = "[U] UFO"; break;
      default:                    label = "[?] " + String(mode).toUpperCase();
    }
    if (this._hudCache.modeChip !== label) {
      this._hudCache.modeChip = label;
      this.modeChip.textContent = label;
    }
    this.modeChip.classList.toggle("easy", easy);
  }

  _reflectPauseUI(on) {
    if (this.togglePauseBtn) {
      this.togglePauseBtn.textContent = on ? "▶ Resume [P]" : "Pause [P]";
      this.togglePauseBtn.classList.toggle("active", on);
    }
  }

  // ---------------- Telemetry toggles ----------------
  toggleAltTape() {
    this.altTapeVisible = !this.altTapeVisible;
    this.altTape?.classList.toggle("hidden", !this.altTapeVisible);
    this.toggleAltBtn?.classList.toggle("active", this.altTapeVisible);
  }

  toggleAttitude() {
    this.attitudeVisible = !this.attitudeVisible;
    this.attitudeCanvas?.classList.toggle("visible", this.attitudeVisible);
    this.toggleAttitudeBtn?.classList.toggle("active", this.attitudeVisible);
  }

  _togglePauseFromButton() {
    if (!this.drone) return;
    this.drone.paused = !this.drone.paused;
    this.drone.onPauseChange?.(this.drone.paused);
  }

  // Betterment-2 P1.T4: Strict-CAAT policy toggle. Flips enforcement on/off
  // (drone clamp + no-fly snapback). Warnings are unaffected — they always
  // show. State persists via simState → localStorage.
  _toggleStrictCaat() {
    simState.setStrictCaat(!simState.isStrictCaat());
    this._syncStrictCaatButton();
  }

  _syncStrictCaatButton() {
    const on = simState.isStrictCaat();
    if (!this.toggleStrictCaatBtn) return;
    this.toggleStrictCaatBtn.textContent = on ? "CAAT: ON" : "CAAT: OFF";
    this.toggleStrictCaatBtn.classList.toggle("on", on);
  }

  // Betterment-2 P2.T4: render the alert queue → one banner + chips.
  _renderAlerts({ active, chips }) {
    if (this.alertBanner) {
      if (active) {
        this.alertBanner.textContent = active.message;
        this.alertBanner.className = `tier-${active.tier.cls}`;
        this.alertBanner.hidden = false;
      } else {
        this.alertBanner.hidden = true;
      }
    }
    if (this.alertChips) {
      if (chips.length) {
        this.alertChips.innerHTML = chips
          .map((c) => `<span class="alert-chip tier-${c.tier.cls}">${c.message}</span>`)
          .join("");
        this.alertChips.hidden = false;
      } else {
        this.alertChips.hidden = true;
        this.alertChips.innerHTML = "";
      }
    }
    this._positionAlertStack();
  }

  // Keep the alert banner below the core telemetry rows (through LINK) so it
  // never covers LAT/LON/HDG/SPD on narrow viewports where the HUD spans full width.
  _positionAlertStack() {
    const banner = this.alertBanner;
    if (!banner || banner.hidden) return;
    const anchor = document.getElementById("signalRow")
      || document.getElementById("windRow")
      || document.getElementById("hud");
    if (!anchor) return;
    let top = Math.round(anchor.getBoundingClientRect().bottom + 6);
    // B11.T14 fix (bug d): both #alertBanner and the game-wave TARGET strip
    // (#gameObjective, built by game/scramble.js) are top-center, fixed
    // position — during a scramble wave they can stack/overlap. Neither
    // element knows about the other, so read the strip's actual rendered
    // box (not a hardcoded guess — its content/width vary) and push the
    // alert stack below it whenever it's visible.
    const strip = document.getElementById("gameObjective");
    if (strip && !strip.hidden) {
      const stripBottom = Math.round(strip.getBoundingClientRect().bottom + 6);
      if (stripBottom > top) top = stripBottom;
    }
    banner.style.top = `${top}px`;
    const chips = this.alertChips;
    if (chips && !chips.hidden) {
      const bannerH = banner.offsetHeight || 42;
      chips.style.top = `${top + bannerH + 4}px`;
    }
  }

  // ---------------- Unit system ----------------

  toggleUnits() {
    this.unitSystem = this.unitSystem === "metric" ? "aero" : "metric";
    this._hudCache = {};            // force HUD repaint
    this._identifyPanelKey = "";    // force identify-panel repaint
    this._updateRadarLabel();
  }

  /** Altitude string, single line, units depend on this.unitSystem. */
  fmtAlt(metres) {
    const ft = metres * M_TO_FT;
    if (this.unitSystem === "aero") return `${ft.toFixed(0)} ft AMSL`;
    return `${metres.toFixed(0)} m  /  ${ft.toFixed(0)} ft AMSL`;
  }

  /** Speed string for the HUD speed row. */
  fmtSpeed(mps, presetLabel, presetKmh) {
    const kmh = mps * 3.6;
    const kt = mps * 1.94384;
    if (this.unitSystem === "aero") {
      const presetKt = (presetKmh / 1.852).toFixed(0);
      return `${kt.toFixed(0)} kt · ${kmh.toFixed(0)} km/h · ${presetLabel} (${presetKt} kt)`;
    }
    return `${mps.toFixed(0)} m/s · ${kmh.toFixed(0)} km/h · ${presetLabel} (${presetKmh} km/h)`;
  }

  /**
   * P3.T9: wind chip string for the HUD. Direction is meteorological
   * (the direction the wind is FROM), printed as a zero-padded compass
   * bearing. Magnitude is knots in aero, m/s in metric. Below ~0.1 m/s
   * the chip reads "Calm" instead of a noisy direction.
   */
  fmtWind(dirDeg, speedMs) {
    if (!isFinite(speedMs) || speedMs < 0.1) return "Calm";
    const dir = String(Math.round(dirDeg) % 360).padStart(3, "0");
    if (this.unitSystem === "aero") {
      const kt = speedMs * 1.94384;
      return `${dir}° / ${kt.toFixed(0)} kt`;
    }
    return `${dir}° / ${speedMs.toFixed(1)} m/s`;
  }

  /**
   * B10.T7: full wind chip string including head/cross components.
   * Format (not Calm): "↗ 215° 12 kt · X 8L H 9"  (aero)
   *                 or "↗ 215° 6.2 m/s · X 4.1L H 4.6"  (metric)
   * Crosswind:  positive sin(θ) → wind comes from RIGHT → 'R'
   * Headwind:   positive cos(θ) → opposing motion → 'H'; negative → 'T'
   * At "Calm" (speed < 0.1) returns "Calm" unchanged.
   * @param {number} dirDeg  Meteorological FROM direction.
   * @param {number} speedMs Wind speed in m/s.
   * @param {number} hdgDeg  Drone compass heading (0–360).
   */
  fmtWindChip(dirDeg, speedMs, hdgDeg) {
    const base = this.fmtWind(dirDeg, speedMs);
    if (base === "Calm") return "Calm";

    // Relative angle: wind-from-direction vs drone heading (both compass).
    const thetaDeg = ((dirDeg - (hdgDeg ?? 0)) % 360 + 360) % 360;
    const thetaRad = (thetaDeg * Math.PI) / 180;
    const headMs = speedMs * Math.cos(thetaRad);   // + = headwind, - = tailwind
    const crossMs = speedMs * Math.sin(thetaRad);  // + = from right (R), - = from left (L)

    const hLabel = headMs >= 0 ? "H" : "T";
    const xLabel = crossMs >= 0 ? "R" : "L";

    if (this.unitSystem === "aero") {
      const xKt = Math.abs(crossMs * 1.94384);
      const hKt = Math.abs(headMs * 1.94384);
      return `${base} · X ${xKt.toFixed(0)}${xLabel} ${hLabel} ${hKt.toFixed(0)}`;
    }
    const xMs = Math.abs(crossMs);
    const hMs = Math.abs(headMs);
    return `${base} · X ${xMs.toFixed(1)}${xLabel} ${hLabel} ${hMs.toFixed(1)}`;
  }

  /**
   * P3.T7: vertical-speed string for the HUD VS row. Aero = ft/min with
   * a sign prefix (matches FAA VSI convention); metric = m/s. A dead
   * band of ±0.05 m/s reads as "level" so noise around hover doesn't
   * flip the sign every frame.
   */
  fmtVsi(mps) {
    if (!isFinite(mps)) return "—";
    if (Math.abs(mps) < 0.05) return this.unitSystem === "aero" ? "0 ft/min" : "0.0 m/s";
    const sign = mps > 0 ? "+" : "−";
    const a = Math.abs(mps);
    if (this.unitSystem === "aero") {
      const fpm = a * M_TO_FT * 60;
      return `${sign}${fpm.toFixed(0)} ft/min`;
    }
    return `${sign}${a.toFixed(1)} m/s`;
  }

  /** Lateral distance (e.g. nearest-point in identify panel). */
  fmtDist(metres) {
    if (metres == null) return "—";
    if (this.unitSystem === "aero") {
      const nm = metres / 1852;
      return nm < 1 ? `${(metres * 3.28084).toFixed(0)} ft` : `${nm.toFixed(1)} NM`;
    }
    return metres < 1000 ? `${metres.toFixed(0)} m` : `${(metres / 1000).toFixed(1)} km`;
  }

  /** Vertical extent in identify card. */
  fmtFloorCeiling(lowerFt, upperFt) {
    if (this.unitSystem === "metric") {
      const lo = (lowerFt * FT_TO_M).toFixed(0);
      const hi = (upperFt * FT_TO_M).toFixed(0);
      return `${lo}–${hi} m  (${lowerFt.toLocaleString()}–${upperFt.toLocaleString()} ft)`;
    }
    return `${lowerFt.toLocaleString()}–${upperFt.toLocaleString()} ft AMSL`;
  }

  // ---------------- Map-primary swap ----------------

  toggleMapPrimary() {
    this.mapPrimary = !this.mapPrimary;
    document.body.classList.toggle("map-primary", this.mapPrimary);
    if (this.mapPrimary) {
      this.minimap.width = window.innerWidth;
      this.minimap.height = window.innerHeight;
    } else {
      this.minimap.width = 260;
      this.minimap.height = 260;
    }
    this._updateRadarLabel();
    this.onMapPrimaryChange?.(this.mapPrimary);
  }

  // ---------------- Map zoom keys ----------------

  zoomRadar(factor) {
    this._radarScale = Math.min(8000, Math.max(400, this._radarScale * factor));
    this._updateRadarLabel();
  }

  _bindRadar() {
    const canvas = this.minimap;

    // B11.T2: ⚙ folds the four radar floater checkboxes into a popover —
    // same #radarOptions element + checkbox handlers, just gated behind the
    // 'radarOptions' registry id (default false) instead of always-on.
    document.getElementById("radarGearBtn")?.addEventListener("click", () => {
      uiPrefs.toggle("radarOptions");
    });

    const centerCb = document.getElementById("optRadarCenter");
    if (centerCb) {
      centerCb.checked = this.radarCenterAircraft;
      centerCb.addEventListener("change", () => {
        this.radarCenterAircraft = centerCb.checked;
        if (this.radarCenterAircraft) {
          this._radarCenter.x = this.drone.position.x;
          this._radarCenter.z = this.drone.position.z;
        }
      });
    }

    canvas.addEventListener("mousedown", (e) => {
      this._radarDownXY = { x: e.clientX, y: e.clientY };
      if (e.button !== 0 || this.radarCenterAircraft) return;
      this._radarActive = true;
      canvas.classList.add("active");
      this._radarDrag = { x: e.clientX, y: e.clientY, cx: this._radarCenter.x, cz: this._radarCenter.z };
      e.preventDefault();
    });
    window.addEventListener("mousemove", (e) => {
      if (!this._radarDrag) return;
      const dx = e.clientX - this._radarDrag.x;
      const dy = e.clientY - this._radarDrag.y;
      this._radarCenter.x = this._radarDrag.cx - dx * this._radarScale;
      this._radarCenter.z = this._radarDrag.cz - dy * this._radarScale;
    });
    window.addEventListener("mouseup", () => {
      this._radarDrag = null;
    });
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 1.12 : 1 / 1.12;
      this._radarScale = Math.min(8000, Math.max(400, this._radarScale * factor));
      this._updateRadarLabel();
    }, { passive: false });
    canvas.addEventListener("dblclick", () => {
      if (this.radarCenterAircraft) return;
      this._radarCenter.x = this.drone.position.x;
      this._radarCenter.z = this.drone.position.z;
    });
    // Betterment-4.1: click a live-flight blip → select + follow.
    canvas.addEventListener("click", (e) => {
      const lf = this.liveFlights;
      if (!lf || !this.showRadarFlights || !lf._enabled) return;
      if (this._radarDownXY && (Math.abs(e.clientX - this._radarDownXY.x) > 4 || Math.abs(e.clientY - this._radarDownXY.y) > 4)) return;
      const rect = canvas.getBoundingClientRect();
      const px = (e.clientX - rect.left) * (canvas.width / rect.width);
      const py = (e.clientY - rect.top) * (canvas.height / rect.height);
      const cx = canvas.width / 2, cy = canvas.height / 2;
      const wx = this._radarCenter.x, wz = this._radarCenter.z, S = this._radarScale;
      let best = null, bestD = 196;   // 14 px radius²
      for (const f of lf.flights.values()) {
        if (f.fade <= 0.05) continue;
        const bx = cx + (f.world.x - wx) / S, by = cy + (f.world.z - wz) / S;
        const d = (bx - px) ** 2 + (by - py) ** 2;
        if (d < bestD) { bestD = d; best = f; }
      }
      if (best) { this._selectFlight(best.id); this.onFollowFlight?.(best.id); }
    });
  }

  _updateRadarLabel() {
    if (!this.minimapLabel) return;
    const radiusM = (this.minimap.width / 2) * this._radarScale;
    const radiusLabel = this.unitSystem === "aero"
      ? `${(radiusM / 1852).toFixed(0)} NM radius`
      : `${(radiusM / 1000).toFixed(0)} km radius`;
    const follow = this.radarCenterAircraft ? " · centered on aircraft" : " · drag pan";
    const mode = this.mapPrimary ? "Map (primary) · " : "Radar · ";
    this.minimapLabel.textContent = `${mode}${radiusLabel} · scroll/+ - zoom${follow}`;
  }

  setIdentifyActive(on) {
    if (this.drone.cameraMode === "down") return;
    this.crosshairs?.classList.toggle("visible", on);
    if (!on) this.updateIdentifyPanel([]);
  }

  updateIdentifyPanel(entries) {
    const panel = this.identifyPanel;
    if (!panel) return;
    // P0-B7: the help card yields to identify cards (both sit bottom-center).
    this.controlsHint?.classList.toggle("identifyUp", !!entries?.length);
    if (!entries?.length) {
      panel.classList.remove("visible", "expanded");
      panel.innerHTML = "";
      this._identifyPanelKey = "";
      this._identifyExpanded = false;   // each identify session starts collapsed
      this._lastIdentifyEntries = [];
      return;
    }
    this._lastIdentifyEntries = entries;
    // Entries arrive pre-sorted by nearest first (see airspace.identifyInfoForIds).
    // Include unit-system, distance bucket, and expand state in the cache key so
    // a unit toggle / meaningful distance change / expand repaints, but per-frame
    // jitter doesn't.
    const key = entries
      .map((e) => `${e.id}:${Math.round((e.distanceM ?? -1) / 50)}`)
      .join("|") + `|${this.unitSystem}|${this._identifyExpanded ? 1 : 0}`;
    if (key === this._identifyPanelKey) return;
    this._identifyPanelKey = key;
    this._renderIdentifyCards(entries);
  }

  // P4.T3 (external P0 #4): cap the bottom identify stack at the 3 nearest
  // volumes with a "+N more — expand" row, so a country-scale view doesn't
  // bury the viewport under 10+ cards. Expanding reveals the rest in a
  // height-capped scroll region.
  _renderIdentifyCards(entries) {
    const panel = this.identifyPanel;
    if (!panel) return;
    const CAP = 3;
    const expanded = this._identifyExpanded;
    const shown = expanded ? entries : entries.slice(0, CAP);
    const BRANCH_VAR = { RTAF: "var(--branch-rtaf)", RTN: "var(--branch-rtn)", RTA: "var(--branch-rta)" };
    const cardHtml = (e) => {
      const cls = `cat-${e.categoryKey.replace(/\s/g, "")}`;
      const distLabel = e.distanceM == null ? ""
        : e.distanceM < 1 ? "INSIDE"
        : this.fmtDist(e.distanceM);
      const distRow = e.distanceM == null ? "" : `
          <div class="ic-row"><span class="ic-label">Nearest</span><span class="ic-dist">${distLabel}</span></div>`;
      const branchTag = e.branch
        ? `<span class="ic-branch" style="color:${BRANCH_VAR[e.branch] || "#fff"};font-size:10px;font-weight:700;margin-left:6px;letter-spacing:.06em">${e.branch}</span>`
        : "";
      return `
        <div class="identify-card ${cls}">
          <div class="ic-title">${e.name}<span class="ic-cat">${e.categoryKey}</span>${branchTag}</div>${distRow}
          <div class="ic-row"><span class="ic-label">Radius</span>${e.radiusLabel}</div>
          <div class="ic-row"><span class="ic-label">Base / Ceiling</span>${this.fmtFloorCeiling(e.lowerFt, e.upperFt)}</div>
        </div>`;
    };
    let extra = "";
    if (entries.length > CAP) {
      extra = expanded
        ? `<button type="button" class="ic-more" data-act="less">▴ show less</button>`
        : `<button type="button" class="ic-more" data-act="more">+${entries.length - CAP} more — expand</button>`;
    }
    panel.innerHTML = shown.map(cardHtml).join("") + extra;
    panel.classList.toggle("expanded", expanded && entries.length > CAP);
    panel.classList.add("visible");
    const moreBtn = panel.querySelector(".ic-more");
    if (moreBtn) {
      moreBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        this._identifyExpanded = moreBtn.dataset.act === "more";
        this._identifyPanelKey = "";   // force repaint next frame / now
        this._renderIdentifyCards(this._lastIdentifyEntries);
      });
    }
  }

  _smoothCompassHeading(targetDeg, dt) {
    if (!this._compassHeadingReady) {
      this._compassDisplayHeading = targetDeg;
      this._compassHeadingReady = true;
      return this._compassDisplayHeading;
    }
    let delta = targetDeg - this._compassDisplayHeading;
    while (delta > 180) delta -= 360;
    while (delta < -180) delta += 360;
    const alpha = 1 - Math.exp(-dt / COMPASS_TAU);
    this._compassDisplayHeading += delta * alpha;
    this._compassDisplayHeading = ((this._compassDisplayHeading % 360) + 360) % 360;
    return this._compassDisplayHeading;
  }

  setCameraMode(mode) {
    const showCross = mode === "down" || this.drone.identifyMode;
    this.crosshairs?.classList.toggle("visible", showCross);
    this.crosshairInfo?.classList.toggle("visible", mode === "down");
    if (this.viewModeBadge) {
      const hints = {
        down: "Down view · press ↓ again for front view",
        left: "Left view · press ← again for front view",
        right: "Right view · press → again for front view",
      };
      if (mode && hints[mode]) {
        this.viewModeBadge.textContent = hints[mode];
        this.viewModeBadge.classList.add("visible");
      } else {
        this.viewModeBadge.classList.remove("visible");
      }
    }
  }

  _drawHeadingCompass(headingDeg) {
    const canvas = this.hdgCompass;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const cx = w / 2;
    const lubberBase = h - 2;
    const lubberApex = h - 10;
    const baseline = h - 12;
    const tapeTop = 4;
    const ppd = 1.65;
    const halfSpan = 54;
    const hdg = ((headingDeg % 360) + 360) % 360;
    const cardinals = { 0: "N", 90: "E", 180: "S", 270: "W" };

    const headingKey = `${w}x${h}`;
    if (!this._gradHeadingHousing || this._gradHeadingKey !== headingKey) {
      this._gradHeadingHousing = ctx.createLinearGradient(0, 0, 0, h);
      this._gradHeadingHousing.addColorStop(0, "rgba(12, 18, 28, 0.95)");
      this._gradHeadingHousing.addColorStop(1, "rgba(6, 10, 18, 0.98)");

      this._gradHeadingTape = ctx.createLinearGradient(0, tapeTop, 0, baseline);
      this._gradHeadingTape.addColorStop(0, "rgba(20, 32, 48, 0.9)");
      this._gradHeadingTape.addColorStop(1, "rgba(8, 14, 24, 0.95)");

      this._gradHeadingVignette = ctx.createLinearGradient(0, 0, w, 0);
      this._gradHeadingVignette.addColorStop(0, "rgba(0,0,0,0.55)");
      this._gradHeadingVignette.addColorStop(0.12, "rgba(0,0,0,0)");
      this._gradHeadingVignette.addColorStop(0.88, "rgba(0,0,0,0)");
      this._gradHeadingVignette.addColorStop(1, "rgba(0,0,0,0.55)");

      this._gradHeadingKey = headingKey;
    }
    ctx.fillStyle = this._gradHeadingHousing;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = canvasAlpha(theme.current.canvas.accent, 0.22);
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, w - 1, h - 1);

    ctx.save();
    ctx.beginPath();
    ctx.rect(4, tapeTop, w - 8, baseline - tapeTop);
    ctx.clip();

    ctx.fillStyle = this._gradHeadingTape;
    ctx.fillRect(4, tapeTop, w - 8, baseline - tapeTop);

    ctx.fillStyle = this._gradHeadingVignette;
    ctx.fillRect(4, tapeTop, w - 8, baseline - tapeTop);

    ctx.strokeStyle = "rgba(255,255,255,0.18)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(4, baseline);
    ctx.lineTo(w - 4, baseline);
    ctx.stroke();

    for (let offset = -halfSpan; offset <= halfSpan; offset += 5) {
      const x = cx + offset * ppd;
      if (x < 2 || x > w - 2) continue;

      const bearing = ((hdg + offset) % 360 + 360) % 360;
      const bearingSnap = Math.round(bearing / 5) * 5 % 360;
      const isCardinal = bearingSnap % 90 === 0;
      const isMajor = bearingSnap % 30 === 0;
      const tickH = isCardinal ? 10 : isMajor ? 8 : 5;
      const edgeFade = 1 - Math.min(1, Math.abs(offset) / halfSpan);
      const alpha = (isCardinal ? 0.95 : isMajor ? 0.55 : 0.32) * (0.35 + 0.65 * edgeFade);

      ctx.strokeStyle = isCardinal
        ? canvasAlpha(theme.current.canvas.accent, alpha)
        : canvasAlpha(theme.current.canvas.marks, alpha);
      ctx.lineWidth = isCardinal ? 1.6 : isMajor ? 1 : 0.7;
      ctx.beginPath();
      ctx.moveTo(x + 0.5, baseline - tickH);
      ctx.lineTo(x + 0.5, baseline);
      ctx.stroke();

      if (isCardinal && cardinals[bearingSnap]) {
        ctx.fillStyle = canvasAlpha(theme.current.canvas.accent, 0.88 + 0.12 * edgeFade);
        ctx.font = "bold 15px ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(cardinals[bearingSnap], x, tapeTop + 10);
      } else if (isMajor && !isCardinal) {
        ctx.fillStyle = `rgba(138, 150, 167, ${0.45 + 0.45 * edgeFade})`;
        ctx.font = "8px ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        ctx.fillText(String(bearingSnap), x, baseline - tickH - 1);
      }
    }

    ctx.restore();

    ctx.shadowColor = canvasAlpha(theme.current.canvas.accent, 0.65);
    ctx.shadowBlur = 6;
    ctx.fillStyle = canvasAlpha(theme.current.canvas.accent, 1);
    ctx.beginPath();
    ctx.moveTo(cx, lubberApex);
    ctx.lineTo(cx - 5, lubberBase);
    ctx.lineTo(cx + 5, lubberBase);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  // ---------------- Altitude tape ----------------
  /**
   * Vertical altitude reference graph next to the telemetry HUD.
   * Auto-zooms around the current altitude (so a 50 m drone reads 0–200 m,
   * a 5 000 m airliner reads 0–20 000 m, etc.). Overlays:
   *   - Red line at 90 m AGL — Thailand drone limit (CAAT recreational).
   *   - Major ticks every 1 000 m (above 500 m) or 100 m (below 500 m).
   *   - Minor ticks every 100 m (above) or 20 m (below).
   *   - Translucent bands + icons for typical operating altitudes per Thai
   *     aviation: drones, helicopters, GA, jet cruise, airliner cruise.
   */
  _drawAltTape(altM, groundM = 0) {
    const ctx = this.altTapeCtx;
    if (!ctx) return;
    const canvas = this.altTape;
    if (!this.altTapeVisible) return;
    // Sync the canvas bitmap to its current CSS box height so it stretches
    // with the HUD. (Width is fixed in CSS to 88 px.)
    const cssW = canvas.clientWidth || 88;
    const cssH = canvas.clientHeight || 360;
    if (canvas.width !== cssW)  canvas.width  = cssW;
    if (canvas.height !== cssH) canvas.height = cssH;
    const W = canvas.width, H = canvas.height;

    // ---- Auto-zoom: pick a top-of-scale that nicely brackets `altM` ----
    // Always include the 90 m drone limit so the red line is visible even
    // when sitting on the deck. Step through human-friendly tops.
    const niceTops = [
      300, 600, 1000, 2000, 5000, 10_000, 20_000, 30_000, 45_000,
    ]; // metres
    const want = Math.max(150, altM * 1.6, 200);
    let topM = niceTops.find((t) => t >= want) ?? niceTops[niceTops.length - 1];
    const botM = 0;
    const range = topM - botM;
    const m2y = (m) => H - 14 - ((m - botM) / range) * (H - 34);
    // (14 px reserved top + bottom for header/footer)

    // ---- Background ----
    ctx.clearRect(0, 0, W, H);
    const altTapeKey = `${W}x${H}`;
    if (!this._gradAltTape || this._gradAltTapeKey !== altTapeKey) {
      this._gradAltTape = ctx.createLinearGradient(0, 0, 0, H);
      this._gradAltTape.addColorStop(0, "rgba(20, 40, 70, 0.55)");      // higher = darker blue
      this._gradAltTape.addColorStop(1, "rgba(34, 80, 50, 0.40)");      // ground = greenish
      this._gradAltTapeKey = altTapeKey;
    }
    ctx.fillStyle = this._gradAltTape;
    ctx.fillRect(0, 0, W, H);

    // ---- Reference bands (Thailand-aviation typical operating heights) ----
    const aero = this.unitSystem === "aero";
    const bands = [
      // {fromFt, toFt, color, label, icon}
      { fromFt: 0,      toFt: 295,    color: canvasAlpha(theme.current.canvas.accent, 0.16), label: "Drone",        icon: "🚁" },
      { fromFt: 500,    toFt: 2000,   color: "rgba(255,184,74,0.14)",  label: "Heli ops",     icon: "🚁" },
      { fromFt: 1000,   toFt: 10000,  color: "rgba(102,179,255,0.10)", label: "GA / VFR",     icon: "✈" },
      { fromFt: 18000,  toFt: 28000,  color: "rgba(160,80,255,0.10)",  label: "Jet climb",    icon: "✈" },
      { fromFt: 30000,  toFt: 42000,  color: "rgba(255,80,140,0.10)",  label: "Airline cr.",  icon: "🛩" },
    ];
    const FT_TO_M_ = 0.3048;
    for (const b of bands) {
      const lo = b.fromFt * FT_TO_M_;
      const hi = b.toFt * FT_TO_M_;
      if (hi < botM || lo > topM) continue;
      const y1 = m2y(Math.min(hi, topM));
      const y2 = m2y(Math.max(lo, botM));
      ctx.fillStyle = b.color;
      ctx.fillRect(0, y1, W, y2 - y1);
    }

    // ---- Ticks ----
    // Major step picked so we get ~5–8 majors visible.
    const targetMajor = range / 6;
    const majorChoices = [50, 100, 200, 500, 1000, 2000, 5000, 10_000];
    const majorStep = majorChoices.find((s) => s >= targetMajor) ?? majorChoices[majorChoices.length - 1];
    const minorStep = majorStep / 5;
    ctx.font = "9px ui-monospace, monospace";
    ctx.textBaseline = "middle";
    for (let m = 0; m <= topM + 0.5; m += minorStep) {
      const y = m2y(m);
      const isMajor = Math.abs(m % majorStep) < 1e-3;
      ctx.strokeStyle = isMajor ? "rgba(255,255,255,0.55)" : "rgba(255,255,255,0.18)";
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(isMajor ? 14 : 6, y);
      ctx.stroke();
      if (isMajor) {
        const label = aero
          ? `${Math.round((m / FT_TO_M_) / 100) * 100}ft`
          : (m >= 1000 ? `${(m / 1000).toFixed(m % 1000 === 0 ? 0 : 1)}km` : `${m.toFixed(0)}m`);
        ctx.fillStyle = "rgba(255,255,255,0.78)";
        ctx.fillText(label, 16, y);
      }
    }

    // ---- Reference band labels (only when the band actually has room) ----
    ctx.font = "8px ui-monospace, monospace";
    for (const b of bands) {
      const lo = b.fromFt * FT_TO_M_;
      const hi = b.toFt * FT_TO_M_;
      if (hi < botM || lo > topM) continue;
      const yMid = m2y((Math.min(hi, topM) + Math.max(lo, botM)) / 2);
      const y1 = m2y(Math.min(hi, topM));
      const y2 = m2y(Math.max(lo, botM));
      if (Math.abs(y2 - y1) < 16) continue;            // band too thin to label
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.textAlign = "right";
      ctx.fillText(`${b.icon} ${b.label}`, W - 4, yMid);
      ctx.textAlign = "start";
    }

    // ---- Red drone-limit line (90 m AGL = 295 ft) ----
    // P4.T4: the line is AGL — anchored to the SRTM-baked terrain under
    // the drone. Over flat ground (groundM ≈ 0, e.g. Bangkok delta) this
    // collapses to 90 m AMSL, matching the pre-T4 behaviour. Over Doi
    // Inthanon (groundM ≈ 2540 m) the line lifts to ~2630 m AMSL — the
    // pedagogically correct "stay within 90 m of the surface" cue.
    const yLimit = m2y(groundM + 90);
    if (yLimit > 16 && yLimit < H - 16) {
      ctx.strokeStyle = canvasAlpha(theme.current.canvas.danger, 0.95);
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, yLimit);
      ctx.lineTo(W, yLimit);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineWidth = 1;
      ctx.fillStyle = canvasAlpha(theme.current.canvas.danger, 0.95);
      ctx.font = "bold 9px ui-monospace, monospace";
      ctx.textAlign = "left";
      ctx.fillText("90 m AGL", 2, yLimit - 5);
    }

    // P4.T4: faint brown ground reference line, only when the terrain
    // grid puts ground above sea level. Anchors the AGL band visually so
    // users can read both the absolute altitude and the AGL margin.
    if (groundM > 5) {
      const yGround = m2y(groundM);
      if (yGround > 16 && yGround < H - 6) {
        ctx.strokeStyle = "rgba(160, 110, 60, 0.85)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, yGround);
        ctx.lineTo(W, yGround);
        ctx.stroke();
        ctx.fillStyle = "rgba(200, 150, 90, 0.95)";
        ctx.font = "8px ui-monospace, monospace";
        ctx.textAlign = "left";
        ctx.fillText(`GND ${groundM.toFixed(0)}m`, 2, yGround + 9);
      }
    }

    // ---- Aircraft marker (always clamped onto the visible scale) ----
    const yAc = Math.max(8, Math.min(H - 8, m2y(altM)));
    ctx.fillStyle = canvasAlpha(theme.current.canvas.accent, 0.95);
    ctx.beginPath();
    ctx.moveTo(W - 4, yAc);
    ctx.lineTo(W - 14, yAc - 6);
    ctx.lineTo(W - 14, yAc + 6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.5)";
    ctx.lineWidth = 1;
    ctx.stroke();

    // Current altitude readout, top-right corner
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.font = "bold 10px ui-monospace, monospace";
    ctx.textAlign = "right";
    const cur = aero
      ? `${(altM * 3.28084).toFixed(0)} ft`
      : (altM >= 1000 ? `${(altM / 1000).toFixed(1)} km` : `${altM.toFixed(0)} m`);
    ctx.fillText(cur, W - 4, 10);

    // Scale-top label, bottom-left
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.font = "8px ui-monospace, monospace";
    ctx.textAlign = "left";
    const topLabel = aero
      ? `Top ${(topM / FT_TO_M_ / 1000).toFixed(topM / FT_TO_M_ >= 10000 ? 0 : 1)}k ft`
      : (topM >= 1000 ? `Top ${(topM / 1000).toFixed(0)} km` : `Top ${topM.toFixed(0)} m`);
    ctx.fillText(topLabel, 4, H - 4);

    // P4.T4: altitude-warning chip at the top of the tape — amber when
    // approaching a ceiling (AT_*), red when over it (OVER_*). Keeps the
    // operator's eye in the cockpit; the alert queue still echoes it.
    const advState = this.altitudeAdvisor?.state;
    if (advState && advState !== "NORMAL") {
      const over = advState.startsWith("OVER");
      const txt = advState.replace("_", " ");
      ctx.font = "bold 8px ui-monospace, monospace";
      ctx.textAlign = "center";
      const cw = ctx.measureText(txt).width + 10;
      const cx = W / 2;
      ctx.fillStyle = over ? "rgba(220,40,40,0.95)" : "rgba(230,150,40,0.95)";
      ctx.fillRect(cx - cw / 2, 1, cw, 12);
      ctx.fillStyle = over ? "#ffffff" : "#1a1206";
      ctx.fillText(txt, cx, 10);
      ctx.textAlign = "left";
    }
  }

  // ---------------- Attitude indicator (artificial horizon) ----------------
  /**
   * Transparent artificial horizon: pitch ladder + bank scale + aircraft
   * symbol overlay, with **no sky / earth fills** so the 3D scene shows
   * through. The horizon line, ticks, and aircraft bars are drawn in white /
   * yellow with thin contrast strokes so they remain visible against any
   * background.
   */
  _drawAttitudeIndicator(pitchRad, rollRad) {
    if (!this.attitudeVisible) return;
    const ctx = this.attitudeCtx;
    if (!ctx) return;
    const canvas = this.attitudeCanvas;
    const W = canvas.width, H = canvas.height;
    const cx = W / 2, cy = H / 2;
    const r = Math.min(W, H) / 2 - 4;

    ctx.clearRect(0, 0, W, H);

    // Circular clip — instrument bezel (still used so the ladder doesn't
    // bleed past the bezel ring, but no opaque background is drawn).
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();

    // P6.T7: faint 10% black wash inside the bezel. The indicator is
    // otherwise transparent (sky/earth fills were removed) so the white
    // ladder + horizon can wash out against a bright daytime sky; this
    // gives just enough contrast without reintroducing an opaque face.
    ctx.fillStyle = "rgba(0, 0, 0, 0.10)";
    ctx.fillRect(0, 0, W, H);

    // Rotate by bank, slide by pitch (10° = `pxPerDeg` px).
    const pxPerDeg = r / 30;     // ±30° of pitch visible inside the bezel
    const pitchDeg = (pitchRad * 180) / Math.PI;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-rollRad);
    ctx.translate(0, pitchDeg * pxPerDeg);

    // Horizon line — bright cyan-white double stroke for contrast on any bg.
    ctx.strokeStyle = "rgba(0, 0, 0, 0.65)";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-r * 3, 0);
    ctx.lineTo(r * 3, 0);
    ctx.stroke();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-r * 3, 0);
    ctx.lineTo(r * 3, 0);
    ctx.stroke();

    // Pitch ladder (every 5° with 10° major). Each tick is drawn twice — once
    // in dark shadow, once in white — so it stays legible against the live
    // 3D scene underneath.
    ctx.font = "bold 10px ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let p = -90; p <= 90; p += 5) {
      if (p === 0) continue;
      const y = -p * pxPerDeg;
      if (Math.abs(y) > r * 1.4) continue;
      const major = (p % 10 === 0);
      const w = major ? 36 : 18;
      // shadow
      ctx.strokeStyle = "rgba(0,0,0,0.55)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-w, y);
      ctx.lineTo(w, y);
      ctx.stroke();
      // primary
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-w, y);
      ctx.lineTo(w, y);
      ctx.stroke();
      if (major) {
        ctx.fillStyle = "rgba(0,0,0,0.55)";
        ctx.fillText(`${Math.abs(p)}`, -w - 12 + 1, y + 1);
        ctx.fillText(`${Math.abs(p)}`,  w + 12 + 1, y + 1);
        ctx.fillStyle = "#ffffff";
        ctx.fillText(`${Math.abs(p)}`, -w - 12, y);
        ctx.fillText(`${Math.abs(p)}`,  w + 12, y);
      }
    }
    ctx.restore();

    // Bank-angle scale on the bezel (top arc, 0/±10/±20/±30/±45/±60)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.fillStyle = "#fff";
    ctx.lineWidth = 1.5;
    ctx.font = "9px ui-monospace, monospace";
    const banks = [
      [0, 6, true], [10, 4, false], [20, 4, false],
      [30, 7, true], [45, 5, false], [60, 7, true],
    ];
    for (const [deg, len, label] of banks) {
      for (const s of [-1, 1]) {
        const a = (s * deg * Math.PI) / 180 - Math.PI / 2;
        const x1 = Math.cos(a) * (r - 2);
        const y1 = Math.sin(a) * (r - 2);
        const x2 = Math.cos(a) * (r - 2 - len);
        const y2 = Math.sin(a) * (r - 2 - len);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        if (label && deg !== 0) {
          const xl = Math.cos(a) * (r - 16);
          const yl = Math.sin(a) * (r - 16);
          ctx.fillText(`${deg}`, xl, yl);
        }
        if (deg === 0) break;
      }
    }

    // Yellow bank triangle pointer (fixed to bezel — currently at 0 since we
    // already rotated the inside).
    ctx.fillStyle = "#ffd24a";
    ctx.beginPath();
    ctx.moveTo(0, -r + 2);
    ctx.lineTo(-6, -r + 12);
    ctx.lineTo(6, -r + 12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.restore();     // end circular clip

    // Aircraft symbol (fixed yellow bars + center dot)
    ctx.strokeStyle = "#ffd24a";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - 40, cy);
    ctx.lineTo(cx - 10, cy);
    ctx.moveTo(cx + 10, cy);
    ctx.lineTo(cx + 40, cy);
    ctx.stroke();
    // Wings tips drop
    ctx.beginPath();
    ctx.moveTo(cx - 40, cy);
    ctx.lineTo(cx - 40, cy + 4);
    ctx.moveTo(cx + 40, cy);
    ctx.lineTo(cx + 40, cy + 4);
    ctx.stroke();
    // Centre dot
    ctx.fillStyle = "#ffd24a";
    ctx.beginPath();
    ctx.arc(cx, cy, 3, 0, Math.PI * 2);
    ctx.fill();

    // Bezel ring
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  saveFlightBeforeFlyTo() { /* removed — flight history handles navigation */ }

  markFlyToTarget(id) {
    this._flyToTargetId = id;
    this._refreshAirspaceList();
  }

  clearFlyToTarget() {
    this._flyToTargetId = null;
    this._refreshAirspaceList();
  }

  // Betterment-5 §13: functional group chips in the Airspace Window. Restores
  // persisted state to the layer, then renders one chip per group (+ an All
  // toggle). Counts come from the loaded catalog. Called once UI is built
  // (after layer.load, so layer.airspaces is populated).
  _buildAirspaceGroups() {
    const el = document.getElementById("airspaceGroups");
    if (!el || !this.layer) return;
    const saved = getAirspaceGroupSettings();
    for (const g of AIRSPACE_GROUPS) this.layer.setGroupVisible(g.key, saved[g.key] !== false);

    const counts = {};
    for (const a of this.layer.airspaces) {
      const k = groupKeyFor(a);
      counts[k] = (counts[k] || 0) + 1;
    }
    const chip = (key, label, count, on) =>
      `<label class="asgroup-chip${on ? "" : " off"}" data-group="${key}" title="Toggle ${label}">`
      + `<input type="checkbox" data-group="${key}"${on ? " checked" : ""} />`
      + `${label} <span class="cnt">${count}</span></label>`;
    el.innerHTML =
      AIRSPACE_GROUPS.map((g) => chip(g.key, g.label, counts[g.key] || 0, saved[g.key] !== false)).join("")
      + `<button type="button" class="asgroup-chip asgroup-all" id="asgroupAll" title="Show or hide all groups">All</button>`;

    el.querySelectorAll("input[type=checkbox][data-group]").forEach((cb) => {
      cb.addEventListener("change", () => this._setAirspaceGroup(cb.dataset.group, cb.checked));
    });
    el.querySelector("#asgroupAll")?.addEventListener("click", () => {
      const boxes = [...el.querySelectorAll("input[type=checkbox][data-group]")];
      const turnOn = !boxes.every((b) => b.checked);   // all on → hide all; otherwise show all
      for (const b of boxes) {
        if (b.checked !== turnOn) { b.checked = turnOn; this._setAirspaceGroup(b.dataset.group, turnOn); }
      }
    });
  }

  _setAirspaceGroup(key, on) {
    this.layer.setGroupVisible(key, on);
    setAirspaceGroupSettings({ [key]: on });
    document
      .querySelector(`#airspaceGroups .asgroup-chip[data-group="${key}"]`)
      ?.classList.toggle("off", !on);
    this._bakeSig = null;            // force radar minimap re-bake (B5.T5)
    this._refreshAirspaceList();
  }

  _refreshAirspaceList() {
    const q = this._listFilter;
    const items = this.layer.airspaces.filter((a) => {
      if (isMilitaryAirspace(a) && !this.layer.showMilitary) return false;
      if (this.layer.groupVisible[groupKeyFor(a)] === false) return false;
      if (!q) return true;
      const hay = `${a.id} ${a.shortName} ${a.name} ${a.category} ${a.description}`.toLowerCase();
      return hay.includes(q);
    });

    if (items.length === 0) {
      this.airspaceList.innerHTML = `<li class="empty-list">No airspaces match filter.</li>`;
      return;
    }

    // 8-way compass-rose buttons per card: clicking N puts the aircraft north
    // of the airspace looking south, etc. Default (clicking the card body)
    // keeps the historical "from the south" view.
    //
    // 3×3 grid layout — the centre slot is intentionally empty so the
    // bearings sit at their geographic positions:
    //   NW | N  | NE
    //   W  | ·  | E
    //   SW | S  | SE
    const ROSE_CELLS = [
      { dir: "NW", glyph: "↖" }, { dir: "N",  glyph: "↑" }, { dir: "NE", glyph: "↗" },
      { dir: "W",  glyph: "←" }, { dir: null,             }, { dir: "E",  glyph: "→" },
      { dir: "SW", glyph: "↙" }, { dir: "S",  glyph: "↓" }, { dir: "SE", glyph: "↘" },
    ];
    const compassRose = (id) => `
      <div class="compass-rose" role="group" aria-label="View this airspace from a compass direction">
        ${ROSE_CELLS.map((c) =>
          c.dir
            ? `<button class="dir-btn" data-id="${id}" data-dir="${c.dir}" title="View from ${c.dir}">${c.glyph}</button>`
            : `<span class="dir-empty" aria-hidden="true"></span>`
        ).join("")}
      </div>`;

    this.airspaceList.innerHTML = items.map((a) => {
      const active = a.id === this._flyToTargetId;
      const tag = a.approximate
        ? '<span class="badge approx" title="Boundaries approximated">approx</span>'
        : '<span class="badge auth" title="Sourced from AIP Thailand">AIP</span>';
      const v = `${a.lowerFt.toLocaleString()}–${a.upperFt.toLocaleString()} ft`;
      const cls = `teleport${active ? " active-target" : ""}`;
      return `
        <li>
          <button data-id="${a.id}" class="${cls}">
            <div class="row1">${a.shortName} ${tag}</div>
            <div class="row2"><span class="cat cat-${a.category.replace(/\s/g, "")}">${a.category}</span> ${v}</div>
            <div class="row3">${a.description}</div>
          </button>
          ${compassRose(a.id)}
        </li>`;
    }).join("");

    this.airspaceList.querySelectorAll("button.teleport").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        this._requestFlyTo(btn.dataset.id);   // default direction = S (historic)
      });
    });
    this.airspaceList.querySelectorAll("button.dir-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        this._requestFlyTo(btn.dataset.id, { direction: btn.dataset.dir });
      });
    });
  }

  // Betterment-2 P1.T2: single user-click entry point for catalog fly-to.
  // Never silently no-ops — a refused click always surfaces a toast naming
  // the reason. See doc/flyto_state_machine.md §5 for the contract.
  _requestFlyTo(id, opts = {}) {
    if (!inputAllowed("warp")) {
      this._showFlyToToast("Not available right now.");
      return;
    }
    if (this._tourRunning) {
      this._showFlyToToast("Tour in progress — end the tour to fly to a volume.");
      return;
    }
    const result = this.onFlyTo?.(id, opts);
    if (result && result.ok === false) {
      this._showFlyToToast(result.reason ?? "Could not fly to that volume.");
    }
  }

  /** Public toast; A4 gates use it ("Realistic mode is in Full"). */
  showToast(message) { this._showFlyToToast(message); }

  // ── Tier (ADR-0002, A4/A5) ──────────────────────────────────────────────
  /** Footer chip, gate badges and locked controls; re-applied on every tier change. */
  _initTierUi() {
    this._tierChip = document.getElementById("tierChip");
    this._tierChip?.addEventListener("click", () => { if (!tier.isFull()) openUnlockCard(); });
    document.getElementById("trafficHeatUnlock")?.addEventListener("click", (e) => { e.preventDefault(); openUnlockCard(GATED.trafficHeat); });
    this._applyTierState();
    tier.on(() => this._applyTierState());
  }

  _applyTierState() {
    refreshGateBadges();
    if (this._themeSel) {
      const locked = tier.gated(GATED.themes);
      for (const opt of this._themeSel.options) {
        opt.textContent = (THEMES[opt.value]?.label ?? opt.value) + (locked && opt.value !== "classic" ? " · Full" : "");
      }
    }
    if (this._liveSrcSel) {
      const opt = this._liveSrcSel.querySelector('option[value="custom"]');
      if (opt) opt.textContent = "My receiver (aircraft.json)" + (tier.gated(GATED.liveCustom) ? " · Full" : "");
    }
    const heatBlock = document.getElementById("trafficHeatBlock");
    if (heatBlock) {
      const locked = tier.gated(GATED.trafficHeat);
      heatBlock.querySelectorAll("input, select, button").forEach((c) => { c.disabled = locked; });
    }
    this._refreshTierChip();
  }

  _refreshTierChip() {
    const chip = this._tierChip;
    if (!chip) return;
    if (!tier.isFull()) {
      chip.textContent = "Free · Unlock Full";
      chip.classList.add("is-free");
      chip.disabled = false;
    } else {
      chip.textContent = tier.refreshUntil ? `Full · refresh until ${tier.refreshUntil}` : "Full · refresh ended";
      chip.classList.remove("is-free");
      chip.disabled = true;
    }
  }

  _showFlyToToast(message) {
    const el = this._flyToToast;
    if (!el) return;
    el.textContent = message;
    el.hidden = false;
    el.classList.remove("fade");
    clearTimeout(this._flyToToastT);
    this._flyToToastT = setTimeout(() => {
      el.classList.add("fade");
      setTimeout(() => { el.hidden = true; }, 400);
    }, 2600);
  }

  /** The Reset button's handler (also the tour-ended card's "Return to Bangkok"). */
  _doReset() {
    if (this._tourRunning) this.tourGuide?.stop({ silent: true });
    this._flyToTargetId = null;
    this.onReset();
    this._refreshAirspaceList();
  }

  /**
   * P0-B7: called by main.js once the start screen hands off (Explore /
   * Tour / Play). Starts the 5 s help-card collapse; idempotent.
   */
  startScreenDismissed() {
    if (this._hintCollapseScheduled) return;
    this._hintCollapseScheduled = true;
    setTimeout(() => this.controlsHint?.classList.add("collapsed"), 5000);
  }

  toggleHelpCard() { this.controlsHint?.classList.toggle("collapsed"); }
  closeHelpCard()  { this.controlsHint?.classList.add("collapsed"); }

  // ── P0-B7: first-run coach ───────────────────────────────────────────
  // Three cards, once per browser (kuson.coach.v1 = "1", written when the
  // first card shows so a second load never sees it). Shown on the first
  // entry to Explore (start-screen Explore, or the first return to
  // freestyle after a tour/game); hidden when a tour or game starts.
  static COACH_KEY = "kuson.coach.v1";
  static COACH_STEPS = [
    { title: "Fly",      html: "<strong>Fly:</strong> <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> move · <kbd>Q</kbd> / <kbd>E</kbd> down and up" },
    { title: "Look",     html: "<strong>Look:</strong> click the scene to capture the mouse · <kbd>Esc</kbd> releases it" },
    { title: "Identify", html: "<strong>Identify:</strong> press <kbd>I</kbd> inside a volume to read its card" },
  ];

  /** True while a modal card (tour-ended, briefing, debrief, confirm) is up. */
  _modalCardOpen() {
    return ["tourEndedCard", "gameBriefing", "gameDebrief", "inputGuardConfirm", "unlockCard"].some((id) => {
      const el = document.getElementById(id);
      return !!el && !el.hasAttribute("hidden");
    });
  }

  /** Show the coach if this browser has not seen it; returns true when shown. */
  maybeShowCoach() {
    let seen = true;
    try { seen = localStorage.getItem(UI.COACH_KEY) === "1"; } catch { /* private mode: show once per session */ seen = this._coachShownThisSession; }
    if (seen) return false;
    // Review fix: a modal card (the tour-ended card after a Tour-first
    // pick) would sit on top and share every key press — wait for it.
    if (this._modalCardOpen()) { this._coachPending = true; return false; }
    this._coachPending = false;
    try { localStorage.setItem(UI.COACH_KEY, "1"); } catch { /* private mode */ }
    this._coachShownThisSession = true;
    if (!this._coachEl) this._buildCoach();
    this._coachStep = 0;
    this._renderCoachStep();
    this._coachEl.hidden = false;
    this.closeHelpCard();   // the coach replaces the 5 s help-card flash on a first run
    return true;
  }

  hideCoach() {
    this._coachPending = false;
    if (this._coachEl) this._coachEl.hidden = true;
  }

  _buildCoach() {
    const el = document.createElement("div");
    el.id = "coachCard";
    el.hidden = true;
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", "First-run coach");
    el.innerHTML = `
      <div class="coach-step" id="coachStep"></div>
      <div class="coach-body" id="coachBody"></div>
      <div class="gc-btns">
        <button type="button" class="gc-btn-secondary" id="coachSkipBtn">Skip (Esc)</button>
        <button type="button" class="gc-btn-primary" id="coachNextBtn">Next (Enter)</button>
      </div>`;
    document.body.appendChild(el);
    el.querySelector("#coachNextBtn").addEventListener("click", () => this._coachNext());
    el.querySelector("#coachSkipBtn").addEventListener("click", () => this.hideCoach());
    window.addEventListener("keydown", (e) => {
      if (!this._coachEl || this._coachEl.hidden || e.repeat) return;
      if (this._modalCardOpen()) return;   // a card on top owns the keys
      const tag = (e.target?.tagName || "").toUpperCase();
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        this._coachNext();
      } else if (e.key === "Escape") {
        this.hideCoach();   // falls through: pointer-lock release etc. still happen
      }
    });
    this._coachEl = el;
  }

  _renderCoachStep() {
    const steps = UI.COACH_STEPS;
    const i = this._coachStep;
    const el = this._coachEl;
    el.querySelector("#coachStep").textContent = `${steps[i].title} · ${i + 1} / ${steps.length}`;
    el.querySelector("#coachBody").innerHTML = steps[i].html;
    const last = i === steps.length - 1;
    el.querySelector("#coachNextBtn").textContent = last ? "Done (Enter)" : "Next (Enter)";
    el.querySelector("#coachSkipBtn").hidden = last;
  }

  _coachNext() {
    if (this._coachStep >= UI.COACH_STEPS.length - 1) { this.hideCoach(); return; }
    this._coachStep += 1;
    this._renderCoachStep();
  }

  _initEasyModeIntro() {
    if (!this.easyModeIntro) return;
    const key = "kuson_easy_mode_intro_v1";
    let dismissed = false;
    try { dismissed = localStorage.getItem(key) === "1"; } catch { /* private mode */ }
    if (dismissed) return;
    const dismiss = () => {
      this.easyModeIntro.classList.remove("visible");
      try { localStorage.setItem(key, "1"); } catch { /* private mode */ }
    };
    this.easyModeIntroClose?.addEventListener("click", dismiss);
    this.easyModeIntro.classList.add("visible");
    setTimeout(dismiss, 15000);  // auto-dismiss after 15s if user ignores
  }

  // B8.T8 — minimal/pro HUD toggle.
  // Wires the #hudProChip button and applies the persisted setting on load.
  // B11.T1: setHudPro() is also the uiPrefs 'hudExtras' apply target, so the
  // registry and the chip stay on the same kuson.hud.v1-backed state — it
  // remains the sole persistence path (uiPrefs never writes kuson.hud.v1).
  _initHudMode() {
    const btn = document.getElementById("hudProChip");
    if (!btn) return;
    this._applyHudMode(getHudSettings().pro);
    // Routed through uiPrefs so the View-panel 'hudExtras' checkbox hears
    // the change via onChange (externalStore: true — kuson.hud.v1 stays the
    // sole persistence path; see uiPrefs.js set()).
    btn.addEventListener("click", () => uiPrefs.set("hudExtras", !getHudSettings().pro));
  }

  setHudPro(pro) {
    const next = setHudSettings({ pro });
    this._applyHudMode(next.pro);
  }

  // B11.T6 — layersApi.setLabels target (see main.js/uiProfiles.js): applies
  // the 3D airspace-labels layer AND syncs the #optLabels checkbox UI state,
  // same shape as setHudPro()/#hudProChip above. Reused by the checkbox's
  // own change handler too, so both call sites (user click, profile
  // enter/exit) stay in sync through one place.
  setLabelsVisible(visible) {
    this.layer.setLabelsVisible(visible);
    if (this._labelsChk) this._labelsChk.checked = !!visible;
  }

  // B11.T10 — main.js → ui.js push for focus-mode state (F key, auto-exit on
  // appMode change, or the checkbox's own click all funnel back through
  // here so the checkbox never drifts from the real toggle owned by
  // main.js's closure). Same shape as setLabelsVisible above: apply +
  // sync the checkbox in one place.
  setFocusState(on) {
    if (this._focusModeChk) this._focusModeChk.checked = !!on;
  }

  _applyHudMode(pro) {
    const btn = document.getElementById("hudProChip");
    if (btn) {
      btn.textContent = pro ? "⚙ PRO" : "⚙ MIN";
      btn.classList.toggle("pro", pro);
    }
    this.hud?.classList.toggle("minimal", !pro);
    document.getElementById("telemetryStack")?.classList.toggle("hud-minimal", !pro);
    document.body.classList.toggle("hud-minimal", !pro);
  }

  // B8.T8 — quick warp chips: Bangkok / Chiang Mai / Phuket / U-Tapao.
  // Reuses _requestFlyTo() — the same path as clicking a teleport row.
  _buildQuickWarpChips() {
    const el = document.getElementById("quickWarpChips");
    if (!el) return;
    const WARPS = [
      { label: "Bangkok",     id: "VTBD-CTR" },
      { label: "Chiang Mai",  id: "VTCC-CTR" },
      { label: "Phuket",      id: "VTSP-CTR" },
      { label: "U-Tapao",     id: "VTBU-CTR" },
    ];
    el.innerHTML = WARPS.map((w) =>
      `<button type="button" class="qwarp-chip" data-id="${w.id}" title="Warp to ${w.label} airspace">${w.label}</button>`
    ).join("");
    el.querySelectorAll(".qwarp-chip").forEach((btn) => {
      btn.addEventListener("click", () => this._requestFlyTo(btn.dataset.id));
    });
  }

  _buildPanel() {
    const legend = document.getElementById("legend");
    const categories = ["CTR", "TMA", "Class D", "Prohibited", "Restricted", "Danger"];
    const colorFor = {
      CTR: "#ff3344", TMA: "#ff9933", "Class D": "#ffe14a",
      Prohibited: "#ff0000", Restricted: "#a050ff", Danger: "#ff6a1f",
    };
    // Betterment-3 colour doctrine: warm = civil category (above); cool =
    // military operator, which overrides the category fill. Branch hexes MUST
    // match BRANCH_COLOR in airspace.js.
    const branches = [
      ["RTAF", "#19c9c1", "Royal Thai Air Force — turquoise"],
      ["RTN",  "#2b4cd8", "Royal Thai Navy — navy blue"],
      ["RTA",  "#33a83a", "Royal Thai Army — green"],
    ];
    const rowHtml = (col, label, desc) => `
      <div class="legend-row">
        <span class="swatch" style="background:${col}"></span>
        <div>
          <div class="legend-label">${label}</div>
          <div class="legend-desc">${desc}</div>
        </div>
      </div>
    `;
    legend.innerHTML =
      categories.map(cat => rowHtml(colorFor[cat], cat, CAT_DESCR[cat])).join("")
      + `<div class="legend-desc" style="margin:4px 0 2px;opacity:.85">Military operator (overrides category colour):</div>`
      + branches.map(([name, col, desc]) => rowHtml(col, name, desc)).join("");

    document.getElementById("droneRules").innerHTML = DRONE_RULES_HTML;
    // Footer: name the AIP issue the loaded catalog was built from.
    const aip = document.getElementById("aipSource");
    if (aip && this.layer?.meta?.sourceAIRAC) aip.textContent = `AIP data: ${this.layer.meta.sourceAIRAC}.`;
    const rulesToggle = document.getElementById("droneRulesToggle");
    const rulesBody = document.getElementById("droneRules");
    if (rulesToggle && rulesBody) {
      rulesToggle.addEventListener("click", () => {
        const collapsed = rulesBody.classList.toggle("collapsed");
        rulesToggle.classList.toggle("expanded", !collapsed);
      });
    }
    // Live flights collapsible (Betterment-4.1)
    const lfToggle = document.getElementById("liveFlightsToggle");
    const lfBody = document.getElementById("liveFlightsSection");
    if (lfToggle && lfBody) {
      lfToggle.addEventListener("click", () => {
        const collapsed = lfBody.classList.toggle("collapsed");
        lfToggle.classList.toggle("expanded", !collapsed);
        if (!collapsed) this._refreshLiveFlightsList();
      });
    }
    this._refreshAirspaceList();
    this._updateRadarLabel();
  }

  _updateAdmin(geo, worldX, worldZ) {
    // B11.T14 fix (bug a): a teleport/fly-to/tour/warp lands far outside the
    // ~100 m grid the geo key is quantised to, but ALSO the label must not
    // keep showing the departure point's stale text while the async geocode
    // for the new key is in flight (lookupAdmin() is throttled ~1 req/s —
    // see geocode.js MIN_INTERVAL_MS). Frame-to-frame world-position delta
    // is the common choke point for every jump source (flyTo completion,
    // quick-warp chip, tour stop jump, game warp, direct position set) since
    // they all just move this.drone.position — no need to hook each call site.
    if (this._lastAdminPos) {
      const dx = worldX - this._lastAdminPos.x;
      const dz = worldZ - this._lastAdminPos.z;
      if (Math.hypot(dx, dz) > 5000) {
        this._lastGeoKey = ""; // force re-resolve below even if new key round-trips to same 3-decimal bucket
        this._adminCache = null;
        this._hudCache.admin = null; // drop stale text now — don't wait for the async callback
      }
    }
    this._lastAdminPos = { x: worldX, z: worldZ };

    const key = `${geo.lat.toFixed(3)},${geo.lon.toFixed(3)}`;
    if (key === this._lastGeoKey) return;
    this._lastGeoKey = key;

    const cached = lookupAdmin(geo.lat, geo.lon, (result) => {
      this._adminCache = result;
      this._hudCache.admin = null;
    });
    if (cached) this._adminCache = cached;
  }

  updateHUD(dt = 0.016) {
    // Betterment-4.1: throttled live-flights list refresh (~1 Hz).
    if (this.liveFlights) {
      const _now = performance.now();
      if (_now - (this._lfListT || 0) > 1000) { this._lfListT = _now; this._refreshLiveFlightsList(); }
    }
    const p = this.drone.position;
    const geo = worldToGeo(p.x, p.z);
    const altM = p.y;
    const altFt = altM * M_TO_FT;
    const headingDeg = this.drone.headingDeg();
    const compass = bearingToCompass(headingDeg);
    const hov = this.drone.hover ? " · HOVER" : "";

    this._updateAdmin(geo, p.x, p.z);

    const latlonText = formatLatLon(geo.lat, geo.lon);
    if (this._hudCache.latlon !== latlonText) {
      this._hudCache.latlon = latlonText;
      if (this._el.latlon) this._el.latlon.textContent = latlonText;
    }

    const adminText = this._adminCache?.label ?? "…";
    if (this._hudCache.admin !== adminText) {
      this._hudCache.admin = adminText;
      if (this.placeLabel) this.placeLabel.textContent = adminText === "—" ? "" : adminText;
    }

    // P4.T4: ground elevation from the SRTM-baked grid. Returns 0 until
    // loadTerrain resolves at startup, so the alt chip just shows AMSL
    // for the first few frames — graceful, no flicker.
    const groundM = terrainLoaded() ? elevationAt(geo.lat, geo.lon) : 0;
    const aglM = Math.max(0, altM - groundM);
    const altText = this.fmtAlt(altM);
    // Append AGL only when we have real ground above MSL — over the gulf
    // / Bangkok delta (groundM ≈ 0) AMSL and AGL coincide and the extra
    // chip would just be noise.
    const aglChip = groundM > 5
      ? ` · AGL ${this.unitSystem === "aero"
          ? `${(aglM * 3.28084).toFixed(0)} ft`
          : `${aglM.toFixed(0)} m`}`
      : "";
    const altLine = altText + aglChip;
    if (this._hudCache.alt !== altLine) {
      this._hudCache.alt = altLine;
      if (this._el.alt) this._el.alt.textContent = altLine;
    }

    // P3.T7: vertical speed indicator. dy/dt smoothed with EMA alpha=0.2.
    // First frame primes _lastAltM and reports 0 — avoids a spurious huge
    // VS spike from a position-uninitialised previous frame.
    if (dt > 1e-4) {
      if (this._lastAltM == null) {
        this._lastAltM = altM;
      } else {
        const inst = (altM - this._lastAltM) / dt;
        this._lastAltM = altM;
        const ALPHA = 0.2;
        this._vsiSmoothMs = ALPHA * inst + (1 - ALPHA) * this._vsiSmoothMs;
      }
    }
    const vsiText = this.fmtVsi(this._vsiSmoothMs);
    if (this._hudCache.vsi !== vsiText) {
      this._hudCache.vsi = vsiText;
      if (this._el.vsi) this._el.vsi.textContent = vsiText;
    }

    // P3.T9: wind chip. Drone.physicsStep publishes the latest sample on
    // _lastWind; in Easy Mode / UFO the sample is zeros and we print "Calm".
    // B10.T7: extend chip with head/cross components vs current drone heading.
    const w = this.drone._lastWind ?? { dirDeg: 0, speedMs: 0 };
    const windText = this.fmtWindChip(w.dirDeg, w.speedMs, this.drone.headingDeg());
    if (this._hudCache.wind !== windText) {
      this._hudCache.wind = windText;
      if (this._el.wind) this._el.wind.textContent = windText;
    }

    // B10.T8: load-factor readout. 1.0 inert outside realistic airplane
    // modes (drone._loadFactor defaults to 1.0 there).
    const gText = `G ${(this.drone._loadFactor ?? 1).toFixed(1)}`;
    if (this._hudCache.gval !== gText) {
      this._hudCache.gval = gText;
      if (this._el.gval) this._el.gval.textContent = gText;
    }

    // P4.T1: battery chip. Color band follows BatterySystem.state, dimmed
    // when not in DRONE mode (other modes leave the cell idle at 100%).
    const bat = this.drone.battery;
    if (bat && this._el.battery) {
      const text = `${Math.round(bat.pct)}%`;
      const cls = bat.active ? `bat-${bat.state}` : "bat-idle";
      const key = `${text}|${cls}`;
      if (this._hudCache.battery !== key) {
        this._hudCache.battery = key;
        this._el.battery.textContent = text;
        this._el.battery.className = cls;
      }
    }

    // P4.T3: radio link signal chip. Five bars, color by quality:
    //   green q ≥ 0.66, yellow 0.33–0.66, red < 0.33. A dropout adds a
    //   blink animation via the .dropout class so the user sees the freeze.
    const radio = this.drone.radio;
    if (radio && this._el.signal && this._signalBars.length === 5) {
      const cls = radio.quality >= 0.66 ? "q-high"
                : radio.quality >= 0.33 ? "q-mid" : "q-low";
      const key = `${radio.bars}|${cls}|${radio.inDropout ? 1 : 0}`;
      if (this._hudCache.signal !== key) {
        this._hudCache.signal = key;
        for (let i = 0; i < 5; i++) {
          this._signalBars[i].classList.toggle("on", i < radio.bars);
        }
        const chip = this._el.signal;
        chip.classList.remove("q-high", "q-mid", "q-low");
        chip.classList.add(cls);
        chip.classList.toggle("dropout", radio.inDropout);
        if (this._el.signalText) {
          this._el.signalText.textContent = radio.inDropout
            ? "LOST"
            : `${radio.bars}/5`;
        }
      }
    }

    // P4.T6: predictive next-airspace chip. EMA the velocity so the
    // projection stays stable when sticks are wiggling, then ask the
    // layer to project forward 30 s and surface the first volume the
    // drone will enter (excluding ones it's already inside).
    if (this._predPrevPos && dt > 1e-3) {
      const ax = (p.x - this._predPrevPos.x) / dt;
      const ay = (p.y - this._predPrevPos.y) / dt;
      const az = (p.z - this._predPrevPos.z) / dt;
      const a = 0.2;            // EMA gain; ~5-frame settle
      this._predVel.x = this._predVel.x * (1 - a) + ax * a;
      this._predVel.y = this._predVel.y * (1 - a) + ay * a;
      this._predVel.z = this._predVel.z * (1 - a) + az * a;
    }
    this._predPrevPos = { x: p.x, y: p.y, z: p.z };

    const nextHit = this.layer.predictNextEntry
      ? this.layer.predictNextEntry(p, this._predVel, 30, 0.5)
      : null;
    if (this._el.nextAirspaceRow && this._el.nextAirspace) {
      if (nextHit) {
        const a = nextHit.airspace;
        const eta = Math.max(1, Math.round(nextHit.etaS));
        const text =
          `→ ${a.shortName} in ${eta}s · floor ${a.lowerFt.toLocaleString()} ` +
          `ceil ${a.upperFt.toLocaleString()}ft`;
        const key = `${a.id}|${eta}|${a.lowerFt}|${a.upperFt}`;
        if (this._predNextKey !== key) {
          this._predNextKey = key;
          this._el.nextAirspace.textContent = text;
          this._el.nextAirspace.className = `val cat-${a.category.replace(/\s/g, "")}`;
          this._el.nextAirspaceRow.hidden = false;
        }
      } else if (this._predNextKey !== null) {
        this._predNextKey = null;
        this._el.nextAirspaceRow.hidden = true;
      }
    }

    // Betterment-2 P2.T3/T4: all warnings funnel through the alert queue so
    // exactly one banner shows (highest priority), the rest become chips.
    // Replaces the betterment-1 stacked #geofenceRibbon + #rthRibbon +
    // one-shot no-fly toast (external audit P0 #1: three banners at once).

    // (1) Altitude advisor — publishes ALT_* by comparing altitude to the
    // active preset's ceilings.
    const presetId = this.drone.activePreset?.()?.id ?? null;
    if (presetId) {
      this.altitudeAdvisor.tick(presetId, altM, Math.max(0, altM - groundM), this.unitSystem, this.drone.heldAglM);
    }

    // (2) Geofence — its own tier (advisory/authorisation/noFly) is already
    // resolved in gf.ribbon. Map to a queue tier.
    const gf = this.drone.geofence;
    if (gf) {
      const r = gf.ribbon;
      if (r) {
        const tier = r.kind === "noFly" ? AlertTier.NO_FLY
          : r.kind === "authorisation" ? AlertTier.AUTH_CLAMP
          : AlertTier.ADVISORY;
        alerts.publish({ key: "geofence", tier, message: r.text });
      } else {
        alerts.retract("geofence");
      }
    }

    // (3) RTH — active state. Reason is read live each frame (P2.T5).
    const rth = this.drone.rth;
    if (rth && rth.active) {
      const reasonText = rth.reason === "battery" ? "low battery"
        : rth.reason === "signal" ? "signal lost"
        : rth.reason === "returning" ? "auto-return"
        : "manual";
      alerts.publish({
        key: "rth",
        tier: AlertTier.RTH_ACTIVE,
        message: `RTH ENGAGED (${reasonText}) — ${rth.state}`,
      });
    } else {
      alerts.retract("rth");
    }

    // (4) Emit to the banner/chips only if the active set changed.
    alerts.flush();
    this._positionAlertStack();

    this._drawAltTape(altM, groundM);
    this._drawAttitudeIndicator(this.drone.bodyPitch ?? 0, this.drone.bodyRoll ?? 0);

    const displayHdg = this._smoothCompassHeading(headingDeg, dt);
    const hdgMoving = Math.abs(((headingDeg - displayHdg + 540) % 360) - 180) > 0.05;
    const hdgKey = `${headingDeg.toFixed(1)}${hov}`;
    if (this._hudCache.hdgKey !== hdgKey) {
      this._hudCache.hdgKey = hdgKey;
      if (this.headingDigital) {
        this.headingDigital.textContent = `${headingDeg.toFixed(0)}° ${compass}${hov}`;
      }
    }
    // P6.T6: decide redraw with a wrap-safe numeric delta, not a
    // toFixed(2) string compare. The string form makes 359.99° and 0.01°
    // look maximally different (a 359.98 "change") so the compass needle
    // stutters every frame across the 360°→0° seam; the shortest-angle
    // diff treats them as 0.02° apart.
    const lastDrawn = this._hudCache.lastCompassDrawNum;
    const drawDelta = lastDrawn == null
      ? Infinity
      : Math.abs(((displayHdg - lastDrawn + 540) % 360) - 180);
    if (hdgMoving || drawDelta > 0.01) {
      this._hudCache.lastCompassDrawNum = displayHdg;
      this._drawHeadingCompass(displayHdg);
    }

    const spdEl = this._el.speed;
    if (spdEl) {
      const spd = this.drone.currentSpeed || 0;
      const preset = this.drone.activePreset();
      const speedLine = this.fmtSpeed(spd, preset.label, preset.kmh);
      if (this._hudCache.speedLine !== speedLine) {
        this._hudCache.speedLine = speedLine;
        spdEl.textContent = speedLine;
      }
    }

    if (this.drone.cameraMode === "down" && this.crosshairInfo) {
      const nadir = worldToGeo(p.x, p.z);
      const nadirText = `Nadir · ${formatLatLon(nadir.lat, nadir.lon)}`;
      if (this._hudCache.nadir !== nadirText) {
        this._hudCache.nadir = nadirText;
        this.crosshairInfo.textContent = nadirText;
      }
    }

    const inside = this.layer.airspacesAt(p.x, p.y, p.z);
    const insideKey = inside.map((a) => a.id).sort().join("|");
    if (this._hudCache.insideKey !== insideKey) {
      this._hudCache.insideKey = insideKey;
      // B11.T10: innerHTML is about to be replaced — invalidate the pulse
      // dedup sentinel below so a same-target-id pulse still gets
      // re-applied to the freshly-rebuilt chip nodes (the old nodes it was
      // applied to are about to be discarded).
      this._hudCache.pulseTargetId = undefined;
      if (inside.length === 0) {
        this.currentInside.innerHTML = `<span class="ok">Clear — not inside any cataloged airspace.</span>`;
      } else {
        this.currentInside.innerHTML = inside.map(a => {
          const cls = `cat-${a.category.replace(/\s/g,'')}`;
          // B11.T10: data-id lets the focus-pulse pass below (which must run
          // every frame, independent of this cache-gated rebuild — see its
          // comment) find the chip for a given airspace id without a second
          // string-parse of the label text.
          return `<span class="chip ${cls}" data-id="${a.id}" title="${a.description}">⚠ ${a.shortName}</span>`;
        }).join(" ");
      }
      if (this.panelTitle && !this._tourRunning) {
        if (inside.length === 0) {
          this.panelTitle.textContent = "Thai Airspace · Clear";
        } else if (inside.length === 1) {
          const a = inside[0];
          this.panelTitle.textContent = `${a.shortName} · ${a.lowerFt.toLocaleString()}–${a.upperFt.toLocaleString()} ft`;
        } else {
          this.panelTitle.textContent = inside.map((a) => a.shortName).join(" · ");
        }
      }
    }

    // B11.T10 — HUD chip pulse (design §0.5.6): while focus is ON and a
    // game/tour/fly-to TARGET id is among the containing chips just
    // rendered, pulse that one chip. Runs every frame (not gated behind the
    // insideKey cache above) because focus can toggle on/off or the target
    // can change wave-to-wave while `inside` itself stays the same — a
    // cache-gated write would miss those transitions. Cheap: at most a
    // handful of chip nodes, and the common case (target unchanged from
    // last frame) still walks the small DOM list but touches nothing.
    if (this.currentInside) {
      const focusOn = this.getFocusOn?.() ?? false;
      const targetId = focusOn ? (this.getFocusTargetId?.() ?? null) : null;
      if (this._hudCache.pulseTargetId !== targetId) {
        this._hudCache.pulseTargetId = targetId;
        this.currentInside.querySelectorAll(".chip[data-id]").forEach((chip) => {
          chip.classList.toggle("focus-pulse", !!targetId && chip.dataset.id === targetId);
        });
      }
    }
  }

  _drawMapUnderlay(ctx, w, h, SCALE, cx, cy, wx, wz) {
    const z = 8;
    this._minimapTiles.zoom = z;
    const centerGeo = worldToGeo(wx, wz);
    const centerTx = lonToTileX(centerGeo.lon, z);
    const centerTy = latToTileY(centerGeo.lat, z);
    const tileRadius = 5;

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, w / 2 - 1, 0, Math.PI * 2);
    ctx.clip();

    for (let ty = centerTy - tileRadius; ty <= centerTy + tileRadius; ty++) {
      for (let tx = centerTx - tileRadius; tx <= centerTx + tileRadius; tx++) {
        const img = this._minimapTiles.getTile(tx, ty);
        if (!img) continue;   // the cache holds only drawable tiles
        const lonW = tileXToLon(tx, z);
        const lonE = tileXToLon(tx + 1, z);
        const latN = tileYToLat(ty, z);
        const latS = tileYToLat(ty + 1, z);
        const nw = geoToWorld(latN, lonW);
        const se = geoToWorld(latS, lonE);
        const px = cx + (nw.x - wx) / SCALE;
        const py = cy + (nw.z - wz) / SCALE;
        const pw = (se.x - nw.x) / SCALE;
        const ph = (se.z - nw.z) / SCALE;
        ctx.drawImage(img, px, py, pw, ph);
      }
    }
    ctx.restore();
  }

  _drawFov(ctx, cx, cy, dx, dy, SCALE, wx, wz) {
    const halfFov = ((this.camera.fov * Math.PI) / 180) / 2;
    const heading = this.drone.bodyYaw;
    const reachM = 80_000;
    const len = reachM / SCALE;

    const leftA = -heading + halfFov;
    const rightA = -heading - halfFov;

    const lx = dx + len * Math.sin(leftA);
    const ly = dy - len * Math.cos(leftA);
    const rx = dx + len * Math.sin(rightA);
    const ry = dy - len * Math.cos(rightA);

    ctx.beginPath();
    ctx.moveTo(dx, dy);
    ctx.lineTo(lx, ly);
    ctx.lineTo(rx, ry);
    ctx.closePath();
    ctx.fillStyle = canvasAlpha(theme.current.canvas.accent, 0.12);
    ctx.fill();
    ctx.strokeStyle = canvasAlpha(theme.current.canvas.accent, 0.55);
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(dx, dy);
    ctx.lineTo(lx, ly);
    ctx.moveTo(dx, dy);
    ctx.lineTo(rx, ry);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // P5.T4: re-bake only when the polygons' appearance, position, or zoom
  // drifts — military filter flip, highlight-set change, pan > 50 km from
  // the bake center, or radar-scale change. Including scale keeps stroke
  // widths pixel-exact (they're pre-divided by the bake-time blit scale).
  _ensureMinimapBake(wx, wz) {
    const compiled = this.layer.compiled;
    if (!compiled || compiled.length === 0) return;
    const ids = [...this.layer.highlightedIds].sort();
    const groupSig = AIRSPACE_GROUPS.map((g) => (this.layer.groupVisible[g.key] === false ? "0" : "1")).join("");
    const sig = (this.layer.showMilitary ? "1" : "0") + "|" + groupSig + "|" +
      this._radarScale.toFixed(2) + "|" + ids.join(",");
    const drifted = !this._minimapBake ||
      Math.hypot(wx - this._bakeCenter.x, wz - this._bakeCenter.z) > 50_000;
    if (this._minimapBake && sig === this._bakeSig && !drifted) return;
    this._bakeSig = sig;
    this._bakeCenter.x = wx;
    this._bakeCenter.z = wz;
    this._bakeMinimapPolygons(wx, wz);
  }

  // P6.T2: colorblind-safe category texture for the radar fills. Red and
  // purple/orange airspaces are hard to tell apart by hue alone, so the
  // two "you-may-not-just-fly-here" categories get a non-colour cue:
  // diagonal hatch on Prohibited, a dot grid on Restricted. (The 3-D walls
  // were left untextured — ExtrudeGeometry's world-scale UVs make a tiled
  // diffuse map render as fine noise; the top-down radar is where pattern
  // distinction is legible.) Patterns are cached by kind+colour+tile.
  _categoryMinimapPattern(ctx, category, cssColor, tilePx) {
    const kind = category === "Prohibited" ? "hatch"
               : category === "Restricted" ? "dots" : null;
    if (!kind) return null;
    this._patternCache ??= new Map();
    const key = `${kind}|${cssColor}|${tilePx}`;
    const cached = this._patternCache.get(key);
    if (cached) return cached;
    const t = tilePx;
    const pc = document.createElement("canvas");
    pc.width = t; pc.height = t;
    const p = pc.getContext("2d");
    p.strokeStyle = cssColor;
    p.fillStyle = cssColor;
    if (kind === "hatch") {
      p.lineWidth = Math.max(1, t / 6);
      p.beginPath();
      p.moveTo(0, t); p.lineTo(t, 0);
      p.moveTo(-t, t); p.lineTo(t, -t);
      p.moveTo(0, 2 * t); p.lineTo(2 * t, 0);
      p.stroke();
    } else {
      p.beginPath();
      p.arc(t / 2, t / 2, Math.max(1, t / 5), 0, Math.PI * 2);
      p.fill();
    }
    const pat = ctx.createPattern(pc, "repeat");
    this._patternCache.set(key, pat);
    return pat;
  }

  _bakeMinimapPolygons(bx, bz) {
    const SIZE = 2048;
    const BAKE_WORLD_M = 700_000;       // 700 km span → ~342 m/px
    const mPerPx = BAKE_WORLD_M / SIZE;
    let b = this._minimapBake;
    if (!b) {
      const canvas = document.createElement("canvas");
      canvas.width = SIZE;
      canvas.height = SIZE;
      b = this._minimapBake = { canvas, ctx: canvas.getContext("2d"), size: SIZE, mPerPx };
    }
    b.bx = bx;
    b.bz = bz;
    // Strokes are authored in minimap px but the blit scales the offscreen by
    // a = mPerPx/SCALE, so pre-divide widths by a to land at the intended
    // on-screen width. Since _ensureMinimapBake re-bakes on scale change, a
    // here always matches the blit-time a → stroke widths are pixel-exact.
    const a = mPerPx / this._radarScale;
    const sw = (px) => px / a;
    const ctx = b.ctx;
    ctx.clearRect(0, 0, SIZE, SIZE);
    const half = SIZE / 2;
    const highlighted = this.layer.highlightedIds;
    for (const c of this.layer.compiled) {
      if (!this.layer.showMilitary && c.military) continue;
      if (this.layer.groupVisible[groupKeyFor(c.airspace)] === false) continue;
      const cssColor = c.cssColor;
      const on = highlighted.has(c.airspace.id);
      ctx.strokeStyle = on ? cssColor : cssColor + "cc";
      ctx.fillStyle = on ? cssColor + "77" : cssColor + "33";
      ctx.lineWidth = sw(on ? 2.5 : 1);
      ctx.beginPath();
      for (let i = 0; i < c.ring.length; i++) {
        const p = c.ring[i];
        const px = half + (p.x - bx) / mPerPx;
        const py = half + (p.z - bz) / mPerPx;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      // P6.T2: overlay the colorblind pattern on Prohibited / Restricted.
      const pat = this._categoryMinimapPattern(
        ctx, c.airspace.category, cssColor, Math.max(6, Math.round(sw(7))));
      if (pat) { ctx.fillStyle = pat; ctx.fill(); }
      ctx.stroke();
      if (on) {
        ctx.strokeStyle = canvasAlpha(theme.current.canvas.accent, 0.85);
        ctx.lineWidth = sw(1.5);
        ctx.setLineDash([sw(4), sw(3)]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }

  _altColor(altM) { return altColor(altM); }   // shared ramp (flightEnrich.js)

  /**
   * B9.T5: register a game blip provider.
   * @param {(()=>{ x:number, z:number }[])|null} fn  Called each radar draw; returns array of world positions, or null/empty.
   */
  setGameBlipProvider(fn) { this._gameBlipProvider = fn ?? null; }
  setHeatLayer2d(layer) { this._heatLayer2d = layer; }

  /** B9.T5: draw game-entity blips (red triangles) from the registered provider. */
  _drawGameBlips(ctx, cx, cy, wx, wz, SCALE) {
    if (!this._gameBlipProvider) return;
    const blips = this._gameBlipProvider();
    if (!blips || blips.length === 0) return;
    const W = this.minimap.width, H = this.minimap.height;
    ctx.fillStyle = "#ff3333";
    for (const b of blips) {
      const bx = cx + (b.x - wx) / SCALE;
      const by = cy + (b.z - wz) / SCALE;
      if (bx < -8 || bx > W + 8 || by < -8 || by > H + 8) continue;
      ctx.save();
      ctx.translate(bx, by);
      ctx.beginPath();
      ctx.moveTo(0, -4);
      ctx.lineTo(3.5, 3.5);
      ctx.lineTo(-3.5, 3.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // Live-flight radar blips: alt-coloured heading arrow + V/S caret + flight no.
  // Emergency squawks (7500/7600/7700) flash red. Toggle = #optRadarLiveFlights.
  _drawLiveFlightBlips(ctx, cx, cy, wx, wz, SCALE) {
    const lf = this.liveFlights;
    if (!this.showRadarFlights || !lf || !lf._enabled || lf.flights.size === 0) return;
    const W = this.minimap.width, H = this.minimap.height;
    const flash = (performance.now() % 800) < 400;
    ctx.font = "8px ui-monospace, monospace";
    for (const f of lf.flights.values()) {
      if (f.fade <= 0.05) continue;
      const bx = cx + (f.world.x - wx) / SCALE;
      const by = cy + (f.world.z - wz) / SCALE;
      if (bx < -16 || bx > W + 16 || by < -16 || by > H + 16) continue;
      const sq = f.fix.squawk;
      const emerg = sq === "7500" || sq === "7600" || sq === "7700";
      const sel = lf.selectedId === f.id;
      const col = emerg ? (flash ? "#ff3b3b" : "#ffd0d0") : this._altColor(f.fix.altM);
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate((f.fix.headingDeg || 0) * Math.PI / 180);   // 0=N up, 90=E right
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(3.4, 4); ctx.lineTo(0, 2); ctx.lineTo(-3.4, 4); ctx.closePath(); ctx.fill();
      ctx.restore();
      if (sel) { ctx.strokeStyle = canvasAlpha(theme.current.canvas.accent, 0.95); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(bx, by, 8, 0, Math.PI * 2); ctx.stroke(); }
      if (emerg && flash) { ctx.strokeStyle = "#ff3b3b"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(bx, by, 9, 0, Math.PI * 2); ctx.stroke(); }
      const vs = f.fix.vertRateMs || 0;
      if (Math.abs(vs) > 2) { ctx.fillStyle = vs > 0 ? "#9effa0" : "#ff9e9e"; ctx.fillText(vs > 0 ? "▲" : "▼", bx + 5, by - 3); }
      if (sel || (f.dist ?? 1e12) < 120000) { ctx.fillStyle = "rgba(255,255,255,0.85)"; ctx.fillText(f.callsign || f.id, bx + 6, by + 4); }
    }
  }

  drawMinimap() {
    if (this.radarCenterAircraft) {
      this._radarCenter.x = this.drone.position.x;
      this._radarCenter.z = this.drone.position.z;
    }

    const ctx = this.minimapCtx;
    const w = this.minimap.width, h = this.minimap.height;
    ctx.clearRect(0, 0, w, h);

    const SCALE = this._radarScale;
    const cx = w / 2, cy = h / 2;
    const wx = this._radarCenter.x;
    const wz = this._radarCenter.z;

    if (this.showMapUnderlay) {
      this._drawMapUnderlay(ctx, w, h, SCALE, cx, cy, wx, wz);
    } else {
      ctx.fillStyle = "rgba(20, 26, 36, 0.85)";
      ctx.fillRect(0, 0, w, h);
    }

    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 1;
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.font = "9px ui-monospace, monospace";
    // Range rings: metric uses 50/100/200/300 km; aero uses 25/50/100/200 NM.
    const rings = this.unitSystem === "aero"
      ? [{ m: 25 * 1852, lbl: "25NM" }, { m: 50 * 1852, lbl: "50NM" },
         { m: 100 * 1852, lbl: "100NM" }, { m: 200 * 1852, lbl: "200NM" }]
      : [{ m: 50_000, lbl: "50km" }, { m: 100_000, lbl: "100km" },
         { m: 200_000, lbl: "200km" }, { m: 300_000, lbl: "300km" }];
    for (const ring of rings) {
      const rp = ring.m / SCALE;
      ctx.beginPath();
      ctx.arc(cx, cy, rp, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillText(ring.lbl, cx + rp - 30, cy - 2);
    }

    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.font = "10px ui-monospace, monospace";
    ctx.fillText("N", cx - 4, 10);
    ctx.fillText("S", cx - 4, h - 2);
    ctx.fillText("E", w - 10, cy + 4);
    ctx.fillText("W", 2, cy + 4);

    // P5.T4: blit the pre-baked polygon layer instead of re-stroking ~144
    // rings each frame. The transform maps a world point to the same pixel
    // the old loop produced: screen = a·offscreenPx + e, a = mPerPx/SCALE.
    this._ensureMinimapBake(wx, wz);
    if (this._minimapBake) {
      const b = this._minimapBake;
      const a = b.mPerPx / SCALE;
      const ex = cx + (b.bx - wx) / SCALE - (b.size / 2) * a;
      const ey = cy + (b.bz - wz) / SCALE - (b.size / 2) * a;
      ctx.save();
      ctx.translate(ex, ey);
      ctx.scale(a, a);
      ctx.drawImage(b.canvas, 0, 0);
      ctx.restore();
    }

    this._heatLayer2d?.draw(ctx, { cx, cy, wx, wz, scale: SCALE });

    // Betterment-4.1: live-flight blips (toggle in radar options).
    this._drawLiveFlightBlips(ctx, cx, cy, wx, wz, SCALE);
    // B9.T5: game entity blips (ground crawlers, etc.) via registered provider.
    this._drawGameBlips(ctx, cx, cy, wx, wz, SCALE);

    const p = this.drone.position;
    const dx = cx + (p.x - wx) / SCALE;
    const dy = cy + (p.z - wz) / SCALE;
    const heading = this.drone.bodyYaw;

    if (this.showFov) {
      this._drawFov(ctx, cx, cy, dx, dy, SCALE, wx, wz);
    }

    ctx.save();
    ctx.translate(dx, dy);
    ctx.rotate(-heading);
    ctx.fillStyle = canvasAlpha(theme.current.canvas.accent, 1);
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 5);
    ctx.lineTo(0, 2);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // P3.T9: ground-track vector. In a crosswind the aircraft crabs — its
    // ground velocity (nose direction × airspeed + wind) points a few
    // degrees off the nose. Drawing both vectors here is the "aha" moment
    // the playbook spec asks for. Amber to contrast with the cyan nose.
    const lw = this.drone._lastWind;
    if (lw && lw.speedMs > 0.1) {
      let avx = 0, avz = 0;
      if (this.drone.flightMode === FlightMode.AIRPLANE) {
        const fwd = this.drone.forward();
        const v = this.drone.airspeedMs ?? 0;
        avx = fwd.x * v;
        avz = fwd.z * v;
      } else if (this.drone.flightMode === FlightMode.DRONE) {
        const vh = this.drone._quadrotor?.velocityHoriz;
        if (vh) { avx = vh.x; avz = vh.z; }
      }
      const gx = avx + lw.vec3.x;
      const gz = avz + lw.vec3.z;
      const gMag = Math.hypot(gx, gz);
      if (gMag > 0.5) {
        const ux = gx / gMag, uz = gz / gMag;
        const LEN = 22;
        const tipX = dx + ux * LEN, tipY = dy + uz * LEN;
        ctx.strokeStyle = "rgba(255, 196, 92, 0.9)";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(dx, dy);
        ctx.lineTo(tipX, tipY);
        ctx.stroke();
        // Arrow head — small filled triangle aligned with track.
        const px = -uz, pz = ux;            // perpendicular unit (rotate 90°)
        const HW = 3.5, HB = 5;
        ctx.fillStyle = "rgba(255, 196, 92, 0.95)";
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(tipX - ux * HB + px * HW, tipY - uz * HB + pz * HW);
        ctx.lineTo(tipX - ux * HB - px * HW, tipY - uz * HB - pz * HW);
        ctx.closePath();
        ctx.fill();
      }
    }

    if (this.drone.cameraMode === "down") {
      ctx.strokeStyle = canvasAlpha(theme.current.canvas.accent, 0.9);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(dx - 12, dy);
      ctx.lineTo(dx + 12, dy);
      ctx.moveTo(dx, dy - 12);
      ctx.lineTo(dx, dy + 12);
      ctx.stroke();
    }
  }

  // ── B7.T5: radio log ────────────────────────────────────────────────────────

  _initRadioLogCollapse() {
    const toggle  = document.getElementById("radioLogToggle");
    const section = document.getElementById("radioLogSection");
    if (!toggle || !section) return;
    let collapsed = true;
    try {
      collapsed = localStorage.getItem("kuson.radioLog.collapsed") !== "0";
    } catch { /* default collapsed */ }
    const apply = () => {
      section.classList.toggle("collapsed", collapsed);
      toggle.classList.toggle("expanded", !collapsed);
    };
    apply();
    toggle.addEventListener("click", () => {
      collapsed = !collapsed;
      try { localStorage.setItem("kuson.radioLog.collapsed", collapsed ? "1" : "0"); } catch { /* ignore */ }
      apply();
    });
  }

  // ── B11.T4: panel information architecture — group collapse ───────────────

  /**
   * Wire the #panel group headers (INFO/TOUR/VIEW/ADVANCED and the nested
   * WORLD/TRAFFIC/FLIGHT — static markup in index.html) to collapse/expand their bodies, restoring
   * persisted state from kuson.panel.v1 (getPanelGroupSettings, module-level
   * above) and writing back through setPanelGroupSettings on every click.
   * Same apply()/addEventListener idiom as _initHistoryCollapse /
   * _initRadioLogCollapse — one group per toggle instead of a single pair.
   */
  _initPanelGroups() {
    const settings = getPanelGroupSettings();
    document.querySelectorAll("[data-panel-group-toggle]").forEach((toggle) => {
      const groupId = toggle.dataset.panelGroupToggle;
      const body = document.querySelector(`[data-panel-group-body="${groupId}"]`);
      if (!body) return;
      let collapsed = !!settings[groupId];
      const apply = () => {
        body.classList.toggle("collapsed", collapsed);
        toggle.classList.toggle("expanded", !collapsed);
      };
      apply();
      toggle.addEventListener("click", () => {
        collapsed = !collapsed;
        setPanelGroupSettings({ [groupId]: collapsed });
        apply();
      });
    });
  }

  /**
   * Prepend a new entry to the radio log panel.
   * @param {{ ts: number, message: string, airspaceId: string }} entry
   */
  appendRadioLog(entry) {
    const log      = document.getElementById("radioLog");
    const countEl  = document.getElementById("radioLogCount");
    if (!log) return;

    const ts  = new Date(entry.ts).toLocaleTimeString("en-GB", { hour12: false });
    const div = document.createElement("div");
    div.className   = "radio-entry";
    div.textContent = `[${ts}] ${entry.message}`;
    log.prepend(div);

    // Cap children at 20 — remove the last (oldest) child.
    while (log.children.length > 20) log.removeChild(log.lastChild);

    if (countEl) countEl.textContent = String(log.children.length);
  }
}
