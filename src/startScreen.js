// startScreen.js — B7.T9: full-viewport start overlay with real load progress
// and three launch modes: Explore / Tour / Play.
//
// DESIGN NOTES:
//   • Built immediately in installStartScreen(); never blocks the sim if
//     construction throws (failure-safe stub returned instead).
//   • Progress bar advances with tick(label) — N_EXPECTED=6 steps, clamped
//     at 95% until ready() is called.
//   • ready({ onExplore, onTour, onPlay }) fills bar to 100% and shows three
//     launch buttons.  Last choice persisted in localStorage kuson.start.v1.
//   • fail(message) shows the error in red and keeps the overlay up.
//   • Behind it the sim is already drawing: src/hangar.js turns the camera around
//     the chosen aircraft. Left/right arrows or the cards choose it.
//   • Keyboard: 1/2/3 select; Enter activates highlighted button.
//     Both capture-phase, gated on overlay visibility (same pattern as typing.js).
//     stopImmediatePropagation prevents any sim key reaching flight handlers.
//   • `dismissed` property becomes true when the user picks a mode OR when
//     the stub is returned after a construction error.

import { aircraftCards, CARDS } from "./hangar.js";

const LS_KEY  = "kuson.start.v1";
const N_EXPECTED = 6;   // expected tick() calls; progress clamped at 95% until ready()

// Lucide icon outlines (ISC licence): map, graduation-cap, shield.
const ICONS = [
  "M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0zM15 5.764v15M9 3.236v15",
  "M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0zM22 10v6M6 12.5V16a6 3 0 0 0 12 0v-3.5",
  "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z",
];

function loadChoice() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return 0;
    const v = JSON.parse(raw);
    if (typeof v === "number" && v >= 0 && v <= 2) return v;
    return 0;
  } catch {
    return 0;
  }
}

function saveChoice(idx) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(idx));
  } catch {
    /* private mode — ignore */
  }
}

/** Build the start-screen and return its controller API. */
export function installStartScreen() {
  try {
    return _build();
  } catch (e) {
    console.warn("[startScreen] construction failed:", e);
    return { tick() {}, ready() {}, fail() {}, dismissed: true };
  }
}

function _build() {
  let _dismissed = false;
  let _tickCount  = 0;
  let _handlers   = null;   // set by ready()
  let _highlighted = loadChoice();  // 0=Explore 1=Tour 2=Play

  // ── Overlay root ──────────────────────────────────────────────────────────
  const overlay = document.createElement("div");
  overlay.id = "startScreen";

  // ── Inner column ──────────────────────────────────────────────────────────
  const col = document.createElement("div");
  col.className = "ss-col";

  const svgNS = "http://www.w3.org/2000/svg";
  const head = document.createElement("div");
  head.className = "ss-head";
  const title = document.createElement("h1");
  title.className = "ss-title";
  title.textContent = "Thai Airspace Sim";
  const thai = document.createElement("p");
  thai.className = "ss-th"; thai.lang = "th";
  thai.textContent = "บินดูน่านฟ้าไทย";
  const say = document.createElement("p");
  say.className = "ss-say";
  say.textContent = "See where you may fly, and where you may not. Every control zone, danger area and no-fly area in Thailand stands in the sky around you.";
  head.append(title, thai, say);

  // Progress bar wrapper
  const barOuter = document.createElement("div");
  barOuter.className = "ss-bar-outer";
  const barInner = document.createElement("div");
  barInner.className = "ss-bar-inner";
  barInner.style.width = "0%";
  barOuter.appendChild(barInner);

  // Status label
  const status = document.createElement("div");
  status.className = "ss-status";
  status.textContent = "Initialising…";

  // Buttons row (hidden until ready)
  const btnsRow = document.createElement("div");
  btnsRow.className = "ss-buttons";
  btnsRow.style.display = "none";

  const LABELS = [
    { text: "Explore", sub: "Fly anywhere, at your own pace" },
    { text: "Tour", sub: "The airspace explained in 5 minutes" },
    { text: "Play Sky Guardian", sub: "Keep visitors out of the no-fly areas" },
  ];
  const btns = LABELS.map((def, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "ss-btn";
    b.dataset.idx = String(i);
    const icon = document.createElementNS(svgNS, "svg"), d = document.createElementNS(svgNS, "path");
    icon.setAttribute("viewBox", "0 0 24 24"); icon.setAttribute("class", "ss-icon"); icon.setAttribute("aria-hidden", "true");
    d.setAttribute("d", ICONS[i]); icon.append(d);
    const label = document.createElement("span"), sub = document.createElement("small"), key = document.createElement("span");
    label.className = "ss-btn-label"; label.textContent = def.text; sub.textContent = def.sub; label.append(sub);
    key.className = "ss-btn-key"; key.textContent = String(i + 1);
    b.append(icon, label, key);
    b.addEventListener("click", () => _activate(i));
    b.addEventListener("pointerenter", () => _setHighlight(i));
    btnsRow.appendChild(b);
    return b;
  });

  // The hangar: which aircraft to fly. main.js shows the chosen one in the scene.
  const hangar = document.createElement("div"), pick = document.createElement("p");
  hangar.className = "ss-hangar"; pick.className = "ss-pick";
  const cards = aircraftCards((id) => { _mark(id); _onAircraft?.(id); });
  hangar.append(pick, cards.el); hangar.style.visibility = "hidden";
  let _onAircraft = null, _aircraft = CARDS[0].preset;
  function _mark(id) {
    _aircraft = id; cards.mark(id);
    const c = CARDS.find((q) => q.preset === id), b = document.createElement("b");
    b.textContent = c.name; pick.replaceChildren(b, c.say);
  }

  // Assemble column
  const mid = document.createElement("div");
  mid.style.width = "100%";
  mid.append(barOuter, status, btnsRow);
  col.append(head, mid, hangar);
  overlay.appendChild(col);
  document.body.appendChild(overlay);

  // ── Keyboard listeners (capture-phase, gated on visibility) ──────────────
  // Registered once, never removed (same pattern as typing.js).
  window.addEventListener("keydown", _onKeyDown, true);

  function _isVisible() {
    return !_dismissed && overlay.style.display !== "none";
  }

  function _onKeyDown(e) {
    if (!_isVisible()) return;
    e.stopImmediatePropagation();
    // Only process key actions when buttons are shown
    if (btnsRow.style.display === "none") { e.preventDefault(); return; }
    if (e.key === "1") { e.preventDefault(); _setHighlight(0); }
    else if (e.key === "2") { e.preventDefault(); _setHighlight(1); }
    else if (e.key === "3") { e.preventDefault(); _setHighlight(2); }
    else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const i = CARDS.findIndex((c) => c.preset === _aircraft), n = CARDS.length;
      const id = CARDS[(i + (e.key === "ArrowRight" ? 1 : n - 1)) % n].preset;
      _mark(id); _onAircraft?.(id);
    }
    else if (e.key === "Enter") { e.preventDefault(); _activate(_highlighted); }
  }

  function _setHighlight(idx) {
    _highlighted = idx;
    btns.forEach((b, i) => {
      b.classList.toggle("ss-btn--active", i === idx);
    });
  }

  function _setBarWidth(pct) {
    try { barInner.style.width = pct + "%"; } catch {}
  }

  // ── Public API ─────────────────────────────────────────────────────────────

  function tick(label) {
    try {
      _tickCount = Math.min(_tickCount + 1, N_EXPECTED - 1);
      const pct = Math.round((_tickCount / N_EXPECTED) * 95);
      _setBarWidth(pct);
      status.textContent = label ?? "Loading…";
      status.style.color = "";
    } catch {}
  }

  function ready(handlers) {
    try {
      _handlers = handlers;
      _setBarWidth(100);
      status.style.display = "none";
      barOuter.style.display = "none";
      _onAircraft = handlers.onAircraft ?? null;
      _mark(handlers.aircraft ?? _aircraft);
      hangar.style.visibility = "";
      btnsRow.style.display = "flex";
      _setHighlight(_highlighted);
      // Focus the highlighted button so keyboard-Enter works immediately.
      btns[_highlighted]?.focus();
    } catch {}
  }

  function fail(message) {
    try {
      status.textContent = message ?? "Load failed.";
      status.style.color = "#ff5050";
    } catch {}
  }

  function _activate(idx) {
    try {
      if (!_handlers) return;
      saveChoice(idx);
      _dismissed = true;
      overlay.style.display = "none";
      const cbs = [_handlers.onExplore, _handlers.onTour, _handlers.onPlay];
      const cb  = cbs[idx];
      if (typeof cb === "function") cb();
    } catch {}
  }

  return {
    tick,
    ready,
    fail,
    get dismissed() { return _dismissed; },
  };
}
