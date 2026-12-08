// Tier state (ADR-0002, plan task A3): free until a licence key verifies.
// No DOM here; storage, location and history are injected so the module is
// unit-tested in Node. A stored tier is never trusted: the key is re-verified
// on every boot, so the only thing persisted is the key text itself.
import { verifyKey, refreshEntitled } from "./licence.js";

/** Feature ids a Free session is locked out of. Everything else is free. */
export const GATED = Object.freeze({
  fullTour: "fullTour",
  gamePilotAce: "gamePilotAce",
  realistic: "realistic",
  themes: "themes",
  trafficHeat: "trafficHeat",
  liveCustom: "liveCustom",
});

/** Feature names the unlock card shows for each gate ("<label> is part of Full."). */
export const GATE_LABELS = Object.freeze({
  [GATED.fullTour]: "Full country tour",
  [GATED.gamePilotAce]: "Sky Guardian PILOT, ACE and the next wave",
  [GATED.realistic]: "Realistic flight model and gamepad",
  [GATED.themes]: "Daylight, NVG and Amber themes",
  [GATED.trafficHeat]: "Traffic-heat recorder",
  [GATED.liveCustom]: "Your own live-traffic feed",
});

// PLACEHOLDERS until the owner creates the checkout products (ADR-0002
// Consequences). Both point at the pricing page so the buttons never 404.
export const CHECKOUT = Object.freeze({
  th: "docs/PRICING.md",   // PromptPay (THB) checkout URL
  intl: "docs/PRICING.md", // card (USD) checkout URL, Lemon Squeezy or equivalent
});

export const LICENCE_LS_KEY = "kuson.licence.v1";
const URL_PARAM = "licence";
const GATED_IDS = new Set(Object.values(GATED));
const listeners = new Set();

function readStored(storage) {
  try {
    const raw = storage?.getItem(LICENCE_LS_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    return typeof obj?.key === "string" ? obj.key : null;
  } catch {
    return null;
  }
}

function persist(storage, key) {
  try { storage?.setItem(LICENCE_LS_KEY, JSON.stringify({ key })); } catch { /* private mode, quota: session-only unlock */ }
}

/** Pull ?licence= out of the URL; returns the key (or null) and rewrites the address bar. */
function takeUrlKey(location, history) {
  let key = null;
  try {
    const params = new URLSearchParams(location?.search ?? "");
    if (!params.has(URL_PARAM)) return null;
    key = params.get(URL_PARAM);
    params.delete(URL_PARAM);
    const qs = params.toString();
    const url = `${location.pathname ?? "/"}${qs ? "?" + qs : ""}${location.hash ?? ""}`;
    history?.replaceState?.(null, "", url);
  } catch { /* no URL API (tests, odd embeds): fall through with what we have */ }
  return key;
}

function emit() {
  for (const cb of [...listeners]) {
    try { cb(tier.current); } catch (e) { console.warn("[tier] listener failed", e); }
  }
}

function apply(result) {
  const prev = tier.current;
  tier.current = result.tier;
  tier.payload = result.payload;
  tier.refreshUntil = refreshEntitled(result.payload, tier._now()) ? result.payload.exp : null;
  if (prev !== tier.current) emit();
}

/** localStorage, or null where the property itself throws (a sandboxed iframe) or is absent (Node). */
function defaultStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

export const tier = {
  /** "free" | "full" | "edu" */
  current: "free",
  payload: null,
  /** "YYYY-MM-DD" while the data-refresh entitlement is open, else null. */
  refreshUntil: null,
  /** Outcome of a ?licence= param seen at load, for the unlock card to report. */
  lastUrlResult: null,

  // Injection points for tests.
  _verify: (str) => verifyKey(str),
  _now: () => Date.now(),
  _storage: null,

  isFull() { return tier.current !== "free"; },

  /** True only while free, and only for ids in GATED. edu behaves as full. */
  gated(featureId) { return tier.current === "free" && GATED_IDS.has(featureId); },

  /**
   * Boot: a ?licence= key wins (and is persisted), else the stored key; both
   * are verified afresh. Never throws, even with no storage or location.
   */
  async load({ storage, location = globalThis.location, history = globalThis.history } = {}) {
    tier._storage = storage === undefined ? defaultStorage() : storage;
    const urlKey = takeUrlKey(location, history);
    if (urlKey !== null) {
      const r = await tier.unlock(urlKey);
      tier.lastUrlResult = r.ok ? { ok: true, tier: r.tier } : { ok: false, reason: r.reason };
      if (r.ok) return tier.current;
    }
    const stored = readStored(tier._storage);
    if (stored) {
      const r = await tier._verify(stored);
      if (r.ok) apply(r);
    }
    return tier.current;
  },

  /** Verify a pasted key; on success persist { key } and switch tier. */
  async unlock(keyStr) {
    if (typeof keyStr !== "string" || !keyStr.trim()) return { ok: false, reason: "format" };
    let r;
    try { r = await tier._verify(keyStr); } catch { r = { ok: false, reason: "signature" }; }
    if (!r?.ok) return { ok: false, reason: r?.reason ?? "signature" };
    apply(r);
    persist(tier._storage, keyStr);
    return { ok: true, tier: r.tier, payload: r.payload };
  },

  /** Called with the new tier name on every change; returns unsubscribe. */
  on(cb) {
    listeners.add(cb);
    return () => listeners.delete(cb);
  },

  _reset() {
    tier.current = "free";
    tier.payload = null;
    tier.refreshUntil = null;
    tier.lastUrlResult = null;
    tier._storage = null;
    tier._verify = (str) => verifyKey(str);
    tier._now = () => Date.now();
    listeners.clear();
  },
};
