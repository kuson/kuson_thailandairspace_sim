// flightSources.js — pluggable live ADS-B data sources (Betterment-4 §12.2).
//
// One interface, several adapters, one normaliser. Every adapter resolves to a
// common `NormalizedFlight` shape so the renderer (liveFlights.js) never sees
// provider-specific schemas.
//
//   NormalizedFlight = {
//     id,            // ICAO24 hex — stable key
//     callsign,      // trimmed flight id, or null
//     icaoType,      // ICAO type code (e.g. "A320"), or null
//     category,      // ADS-B emitter category ("A1".."A7"), or null
//     lat, lon,      // degrees
//     altM,          // metres AMSL (0 when on ground)
//     headingDeg,    // true track, degrees clockwise from north
//     velMs,         // ground speed, m/s
//     vertRateMs,    // vertical rate, m/s (+up)
//     onGround,      // boolean
//     tEpoch,        // ms epoch of the fix
//   }
//
// Sources (user-selectable):
//   mock        — DEFAULT. Synthetic fleet, no network, deterministic.
//   custom      — the user's own tar1090/readsb `aircraft.json` URL.
//   airplaneslive / adsbfi / adsblol — community APIs in ADSBexchange format.
//     Their terms are non-commercial, so they are used only when the user picks
//     one. adsb.lol sends no CORS headers, so it needs a proxy.
//   opensky-proxy — OpenSky /states/all via a user-supplied proxy base (OAuth2,
//     no browser CORS), inert until `proxyBase` is set.
import { FT_TO_M } from "./coords.js";

const KT_TO_MS = 0.514444;
const FPM_TO_MS = 0.00508;

// Two 250 NM query circles (the ADSBexchange point endpoint caps at 250 NM); a
// single circle clips the Chiang Rai↔Hat Yai extent. North + south centres,
// merged and de-duped by hex, cover ~4.8–20.2 N.
const QUERY_CENTERS = [
  { lat: 16.0, lon: 100.5 },   // north
  { lat: 9.0, lon: 100.0 },    // south
];
const QUERY_RADIUS_NM = 250;

const ADSBX_BASE = {
  adsblol: "https://api.adsb.lol",
  airplaneslive: "https://api.airplanes.live",
  adsbfi: "https://api.adsb.fi",
};

// Thailand bbox for the OpenSky source.
export const THAILAND_BBOX = { lamin: 5.5, lomin: 97, lamax: 20.5, lomax: 106 };

const COMMUNITY_SOURCES = new Set(["airplaneslive", "adsbfi", "adsblol", "opensky-proxy"]);
const KNOWN_SOURCES = new Set(["mock", "custom", ...COMMUNITY_SOURCES]);

/** True for feeds whose terms forbid commercial use. */
export function isCommunitySource(id) { return COMMUNITY_SOURCES.has(id); }

/** The URL to request for a custom feed, or null unless it is http(s). */
export function customFeedUrl(value) {
  try {
    const url = new URL(String(value ?? "").trim());
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

// ---------------- normalisation ----------------
// Feed rows are untrusted (any URL can be the source) and their text ends up in
// the panel's HTML, so strings lose markup characters here and numbers must be
// numbers.

function cleanText(value, max = 40) {
  if (value == null) return null;
  return String(value).replace(/[<>"'&`\u0000-\u001f]/g, "").trim().slice(0, max) || null;
}
const cleanId = (value) => String(value ?? "").replace(/[^A-Za-z0-9~]/g, "").slice(0, 12);
const num = (value) => (Number.isFinite(value) ? value : null);

/** Map one ADSBexchange `ac[]` row → NormalizedFlight (or null to drop). */
function normalizeAdsbx(a) {
  if (a == null || num(a.lat) == null || num(a.lon) == null) return null;
  const onGround = a.alt_baro === "ground";
  const altFt = onGround ? 0 : (num(a.alt_baro) ?? num(a.alt_geom) ?? 0);
  // true_heading has the best coverage (~91%) and is the airframe nose direction.
  const heading = num(a.true_heading) ?? num(a.track) ?? num(a.mag_heading) ?? 0;
  const seen = num(a.seen_pos) ?? num(a.seen) ?? 0;
  return {
    id: cleanId(a.hex),
    callsign: cleanText(a.flight, 12),
    icaoType: cleanText(a.t, 8),
    category: cleanText(a.category, 4),
    lat: a.lat,
    lon: a.lon,
    altM: altFt * FT_TO_M,
    headingDeg: heading,
    rollDeg: num(a.roll),   // bank, when broadcast
    velMs: (num(a.gs) ?? 0) * KT_TO_MS,
    vertRateMs: (num(a.baro_rate) ?? num(a.geom_rate) ?? 0) * FPM_TO_MS,
    onGround,
    reg: cleanText(a.r, 12),
    desc: cleanText(a.desc),
    squawk: cleanText(a.squawk, 4),
    tEpoch: Date.now() - seen * 1000,
  };
}

/** Map one OpenSky positional `states[]` row → NormalizedFlight (already SI). */
function normalizeOpenSky(s) {
  if (!s || s[5] == null || s[6] == null) return null;
  const onGround = !!s[8];
  return {
    id: cleanId(s[0]),
    callsign: cleanText(s[1], 12),
    icaoType: null,
    category: s[17] != null ? "A" + s[17] : null,   // extended=1 emitter category
    lat: s[6],
    lon: s[5],
    altM: onGround ? 0 : (s[13] ?? s[7] ?? 0),
    headingDeg: s[10] ?? 0,
    velMs: s[9] ?? 0,
    vertRateMs: s[11] ?? 0,
    onGround,
    tEpoch: (s[3] ?? s[4] ?? Math.floor(Date.now() / 1000)) * 1000,
  };
}

// ---------------- source adapters ----------------

/** Shared fetch+normalise for the ADSBexchange-format community APIs. */
function makeAdsbxSource(id, base, proxyBase) {
  return {
    id,
    async fetchStates() {
      const byHex = new Map();
      for (const c of QUERY_CENTERS) {
        const url = `${proxyBase}${base}/v2/point/${c.lat}/${c.lon}/${QUERY_RADIUS_NM}`;
        try {
          const r = await fetch(url);
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          const data = await r.json();
          for (const row of data.ac ?? []) {
            const nf = normalizeAdsbx(row);
            if (nf && nf.id && !byHex.has(nf.id)) byHex.set(nf.id, nf);
          }
        } catch (err) {
          console.warn("[liveflights]", url, err);
          // Partial failure: keep whatever the other circle returned. If both
          // circles fail the map is empty and the layer reports "error".
          throw err;
        }
      }
      return [...byHex.values()];
    },
  };
}

function makeOpenSkySource(proxyBase) {
  return {
    id: "opensky-proxy",
    async fetchStates() {
      if (!proxyBase) {
        // Inert until the operator points proxyBase at an OpenSky proxy.
        throw new Error("OpenSky source needs a proxyBase (OAuth2 + no browser CORS)");
      }
      const b = THAILAND_BBOX;
      const url = `${proxyBase}/states/all?lamin=${b.lamin}&lomin=${b.lomin}&lamax=${b.lamax}&lomax=${b.lomax}&extended=1`;
      const r = await fetch(url);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = await r.json();
      return (data.states ?? []).map(normalizeOpenSky).filter(Boolean);
    },
  };
}

/** The user's own receiver: tar1090 / readsb `aircraft.json`. */
function makeCustomSource(customUrl) {
  return {
    id: "custom",
    async fetchStates() {
      const url = customFeedUrl(customUrl);
      if (!url) throw new Error("Custom feed needs an http(s) URL to an aircraft.json");
      const r = await fetch(url, { cache: "no-store" });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = await r.json();
      if (!Array.isArray(data?.aircraft)) throw new Error('Not an aircraft.json (no "aircraft" list)');
      return data.aircraft.map(normalizeAdsbx).filter((f) => f && f.id);
    },
  };
}

// Synthetic fleet — deterministic, no network. Flights cruise on straight great-
// circle-ish tracks across the bbox and wrap when they exit, so trails grow and
// motion looks real. Count is read from globalThis.__mockFlightCount (default
// 40) so the perf test can bump it to 150 without touching settings.
function makeMockSource() {
  const fleet = [];
  let lastT = Date.now();
  const TYPES = [
    { t: "A320", category: "A3", v: 230 }, { t: "B738", category: "A3", v: 235 },
    { t: "A359", category: "A5", v: 250 }, { t: "B772", category: "A5", v: 248 },
    { t: "C172", category: "A1", v: 60 }, { t: "E190", category: "A3", v: 210 },
    { t: "LJ45", category: "A2", v: 200 },
  ];
  const AIRLINES = ["THA", "AIQ", "TVJ", "BAW", "SIA", "UAE", "QTR", "CPA"];
  function seed(n) {
    fleet.length = 0;
    for (let i = 0; i < n; i++) {
      const ty = TYPES[i % TYPES.length];
      fleet.push({
        id: "MOCK" + i.toString(16).padStart(4, "0"),
        callsign: AIRLINES[i % AIRLINES.length] + (100 + i),
        icaoType: ty.t, category: ty.category,
        lat: 6 + (i * 0.37) % 14,            // spread across 6–20 N
        lon: 97.5 + (i * 0.53) % 8,          // 97.5–105.5 E
        altM: 3000 + ((i * 700) % 9000),
        headingDeg: (i * 47) % 360,
        velMs: ty.v + (i % 5) * 4,
        vertRateMs: (i % 3 === 0 ? 8 : i % 3 === 1 ? -8 : 0),   // climb/descend/level
        rollDeg: (i % 4 === 0 ? 18 : i % 4 === 2 ? -18 : null), // some banked turns
        reg: "HS-MK" + i.toString(36).toUpperCase(),
        desc: ty.t,
        onGround: false,
      });
    }
  }
  return {
    id: "mock",
    async fetchStates() {
      const want = Math.max(1, Math.min(400, globalThis.__mockFlightCount ?? 40));
      if (fleet.length !== want) seed(want);
      const now = Date.now();
      const dt = Math.min((now - lastT) / 1000, 120);
      lastT = now;
      for (const f of fleet) {
        // advance along heading (deg CW from north): dLat north, dLon east
        const dN = f.velMs * Math.cos((f.headingDeg * Math.PI) / 180) * dt;
        const dE = f.velMs * Math.sin((f.headingDeg * Math.PI) / 180) * dt;
        f.lat += dN / 111_320;
        f.lon += dE / (111_320 * Math.cos((f.lat * Math.PI) / 180));
        // wrap back into the bbox so the fleet never empties
        if (f.lat > 20.5) f.lat = 6; if (f.lat < 5.5) f.lat = 20;
        if (f.lon > 106) f.lon = 97.5; if (f.lon < 97) f.lon = 105.5;
      }
      return fleet.map((f) => ({ ...f, tEpoch: now }));
    },
  };
}

/** Build a FlightDataSource by id. Anything unknown is the simulated fleet. */
export function makeSource(id, { proxyBase = "", customUrl = "" } = {}) {
  if (id === "opensky-proxy") return makeOpenSkySource(proxyBase);
  if (id === "custom") return makeCustomSource(customUrl);
  if (Object.hasOwn(ADSBX_BASE, id)) return makeAdsbxSource(id, ADSBX_BASE[id], proxyBase);
  return makeMockSource();
}

// ---------------- model bucket mapping ----------------

/**
 * Map a normalised flight → aircraft-model bucket for buildLiveAircraftModel().
 * ADS-B emitter category is primary; ICAO type prefix overrides A3 mislabels.
 */
export function bucketForFlight(nf) {
  const t = (nf.icaoType || "").toUpperCase();
  // ICAO type prefix is the most reliable signal; check before category.
  if (/^(AT4|AT5|AT7|DH8|DHC|SF3|SB2|C20|C21|C72|PC12|BE|J32|E12)/.test(t)) return "light";   // turboprop/light → Cessna
  if (/^(B74|B77|B78|A33|A34|A35|A38|MD11|B76|IL96|A30)/.test(t)) return "heavy";
  if (/^(A31|A32|A21|A22|A19|A20|B73|B38|B71|E17|E19|E29|E2|CRJ|CR[789]|MD8|MD9)/.test(t)) return "narrowbody";
  if (/^(C25|C56|GLF|G[45]|LJ|CL[36]|E55|FA|H25|BE40)/.test(t)) return "bizjet";
  switch (nf.category) {
    case "A1": return "light";
    case "A2": return "bizjet";
    case "A3": return "narrowbody";
    case "A5": return "heavy";
    default: return "unknown";
  }
}

// ---------------- settings persistence ----------------
// Mirrors src/input.js: merge-over-frozen-defaults, try/catch for private mode.

const LS_KEY = "kuson.liveflights.settings.v1";

export const DEFAULT_LIVEFLIGHTS_SETTINGS = Object.freeze({
  enabled: false,
  source: "mock",
  intervalMs: 60000,   // operator's "every minute"; interpolation keeps it smooth
  proxyBase: "",
  customUrl: "",
  enrich: false,          // third-party photos, logos and routes
  communityAck: false,    // set when the user picks a community feed
});

/** Third-party lookups need the user's opt-in and real traffic to look up. */
export function enrichmentAllowed({ enrich, source }) {
  return !!enrich && source !== "mock";
}

export function getLiveFlightsSettings() {
  let stored = null;
  try {
    stored = JSON.parse(globalThis.localStorage?.getItem(LS_KEY) || "null");
  } catch {
    /* unreadable settings → defaults */
  }
  const next = { ...DEFAULT_LIVEFLIGHTS_SETTINGS, ...stored };
  // Earlier builds saved a community feed as the default: that was never a choice.
  if (!KNOWN_SOURCES.has(next.source) || (isCommunitySource(next.source) && !next.communityAck)) {
    next.source = "mock";
  }
  return next;
}

export function setLiveFlightsSettings(patch) {
  const next = { ...getLiveFlightsSettings(), ...patch };
  if (isCommunitySource(patch.source)) next.communityAck = true;
  try {
    globalThis.localStorage?.setItem(LS_KEY, JSON.stringify(next));
  } catch {
    /* localStorage missing / quota / private mode — in-memory only */
  }
  return next;
}
