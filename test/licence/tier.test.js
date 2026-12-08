// Stream A, Task A3 — tier state: load from storage / URL, unlock, gates,
// listeners. verifyKey is injected via tier._verify so no keypair is needed.
import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { tier, GATED, CHECKOUT, LICENCE_LS_KEY } from "../../src/tier.js";

const FULL = { v: 1, t: "full", id: "a1b2c3d4", iss: "2026-12-07", exp: "2027-12-07" };
const EXPIRED = { ...FULL, exp: "2025-01-01" };
const NOW = Date.parse("2026-12-08T12:00:00+07:00");

function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m };
}
function fakeLocation(search = "") {
  return { href: `http://localhost:8089/index.html${search}`, search, pathname: "/index.html", hash: "" };
}
function fakeHistory() {
  const calls = [];
  return { calls, replaceState: (_s, _t, url) => calls.push(String(url)) };
}
/** verify stub: "good" keys carry the payload; anything else fails. */
function verifyStub(map) {
  return async (str) => {
    const p = map[str.replace(/\s+/g, "")];
    return p ? { ok: true, tier: p.t, payload: p } : { ok: false, tier: "free", payload: null, reason: "signature" };
  };
}

describe("tier", () => {
  beforeEach(() => { tier._reset(); tier._verify = verifyStub({ GOODFULL: FULL, GOODEXP: EXPIRED, GOODEDU: { ...FULL, t: "edu", site: "Hua Hin FTC", seats: 0 } }); tier._now = () => NOW; });

  it("exposes the gate table and checkout constants", () => {
    assert.deepEqual(Object.keys(GATED).sort(), ["fullTour", "gamePilotAce", "liveCustom", "realistic", "themes", "trafficHeat"]);
    assert.ok(Object.isFrozen(GATED));
    assert.equal(typeof CHECKOUT.th, "string"); assert.equal(typeof CHECKOUT.intl, "string");
    assert.equal(LICENCE_LS_KEY, "kuson.licence.v1");
  });

  it("loads as free with nothing stored and no URL param", async () => {
    await tier.load({ storage: memStorage(), location: fakeLocation(), history: fakeHistory() });
    assert.equal(tier.current, "free"); assert.equal(tier.isFull(), false); assert.equal(tier.payload, null);
    assert.equal(tier.gated(GATED.themes), true);
  });

  it("re-verifies a stored key and never trusts a stored tier", async () => {
    const good = memStorage({ [LICENCE_LS_KEY]: JSON.stringify({ key: "GOODFULL", tier: "edu" }) });
    await tier.load({ storage: good, location: fakeLocation(), history: fakeHistory() });
    assert.equal(tier.current, "full");
    tier._reset();
    const bad = memStorage({ [LICENCE_LS_KEY]: JSON.stringify({ key: "FORGED", tier: "full" }) });
    await tier.load({ storage: bad, location: fakeLocation(), history: fakeHistory() });
    assert.equal(tier.current, "free");
    const junk = memStorage({ [LICENCE_LS_KEY]: "not json" });
    await tier.load({ storage: junk, location: fakeLocation(), history: fakeHistory() });
    assert.equal(tier.current, "free");
  });

  it("unlocks from ?licence=, persists it and strips the param from the URL", async () => {
    const storage = memStorage(); const history = fakeHistory();
    await tier.load({ storage, location: fakeLocation("?licence=GOODFULL&debug=1"), history });
    assert.equal(tier.current, "full");
    assert.deepEqual(JSON.parse(storage.getItem(LICENCE_LS_KEY)), { key: "GOODFULL" });
    assert.deepEqual(history.calls, ["/index.html?debug=1"]);
  });

  it("a bad ?licence= leaves the tier free, strips the param and reports the error", async () => {
    const history = fakeHistory();
    await tier.load({ storage: memStorage(), location: fakeLocation("?licence=FORGED"), history });
    assert.equal(tier.current, "free");
    assert.deepEqual(tier.lastUrlResult, { ok: false, reason: "signature" });
    assert.deepEqual(history.calls, ["/index.html"]);
  });

  it("unlock() verifies, persists { key } and reports ok", async () => {
    const storage = memStorage();
    await tier.load({ storage, location: fakeLocation(), history: fakeHistory() });
    assert.deepEqual(await tier.unlock(" GOOD\nFULL "), { ok: true, tier: "full", payload: FULL });
    assert.equal(tier.current, "full"); assert.equal(tier.isFull(), true);
    assert.deepEqual(JSON.parse(storage.getItem(LICENCE_LS_KEY)), { key: " GOOD\nFULL " });
    assert.deepEqual(await tier.unlock("FORGED"), { ok: false, reason: "signature" });
    assert.equal(tier.current, "full", "a failed paste does not downgrade an unlocked session");
  });

  it("unlocks for the session even when storage throws", async () => {
    const throwing = { getItem: () => { throw new Error("quota"); }, setItem: () => { throw new Error("quota"); } };
    await tier.load({ storage: throwing, location: fakeLocation(), history: fakeHistory() });
    assert.equal(tier.current, "free");
    assert.equal((await tier.unlock("GOODFULL")).ok, true);
    assert.equal(tier.current, "full");
  });

  it("survives a missing storage / location / history (boot never crashes)", async () => {
    await tier.load({ storage: undefined, location: undefined, history: undefined });
    assert.equal(tier.current, "free");
  });

  it("an expired key is full with refreshUntil null; a live one carries the date", async () => {
    await tier.load({ storage: memStorage(), location: fakeLocation(), history: fakeHistory() });
    await tier.unlock("GOODEXP");
    assert.equal(tier.current, "full"); assert.equal(tier.refreshUntil, null);
    await tier.unlock("GOODFULL");
    assert.equal(tier.refreshUntil, "2027-12-07");
  });

  it("gated() is true only while free; edu behaves as full", async () => {
    await tier.load({ storage: memStorage(), location: fakeLocation(), history: fakeHistory() });
    for (const id of Object.values(GATED)) assert.equal(tier.gated(id), true, id);
    await tier.unlock("GOODEDU");
    assert.equal(tier.current, "edu"); assert.equal(tier.isFull(), true);
    for (const id of Object.values(GATED)) assert.equal(tier.gated(id), false, id);
    assert.equal(tier.gated("notAFeature"), false, "unknown ids are never gated");
  });

  it("listeners fire once per change with the new tier, and unsubscribe works", async () => {
    await tier.load({ storage: memStorage(), location: fakeLocation(), history: fakeHistory() });
    const seen = []; const off = tier.on((t) => seen.push(t));
    await tier.unlock("GOODFULL");
    await tier.unlock("GOODFULL");      // same tier again: no event
    await tier.unlock("FORGED");        // failure: no event
    assert.deepEqual(seen, ["full"]);
    off();
    await tier.unlock("GOODEDU");
    assert.deepEqual(seen, ["full"]);
    assert.equal(tier.current, "edu");
  });
});

// Final review fix: a sandboxed iframe (third-party storage blocked) throws
// on the localStorage property itself. Every other module guards that read;
// tier.load() must too, or boot stops at "Checking licence…".
describe("tier.load() without reachable storage", () => {
  it("survives a localStorage getter that throws and still unlocks for the session", async () => {
    tier._reset();
    tier._verify = verifyStub({ GOOD: FULL });
    const desc = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", { configurable: true, get() { throw new Error("SecurityError: access denied"); } });
    try {
      const t = await tier.load({ location: fakeLocation("?licence=GOOD"), history: fakeHistory() });
      assert.equal(t, "full");
      assert.equal(tier.current, "full");
    } finally {
      if (desc) Object.defineProperty(globalThis, "localStorage", desc); else delete globalThis.localStorage;
      tier._reset();
    }
  });
});

// Final review fix, second half: with no `storage` argument (the browser
// call in main.js), load() must read the stored key from globalThis.localStorage.
describe("tier.load() with default storage", () => {
  it("reads a stored key from globalThis.localStorage when no storage is passed", async () => {
    tier._reset();
    tier._verify = verifyStub({ GOOD: FULL });
    const desc = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    const mem = memStorage({ [LICENCE_LS_KEY]: JSON.stringify({ key: "GOOD" }) });
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: mem });
    try {
      const t = await tier.load({ location: fakeLocation(""), history: fakeHistory() });
      assert.equal(t, "full", "the stored key unlocks on a plain reload");
      await tier.unlock("GOOD");
      assert.equal(mem._m.has(LICENCE_LS_KEY), true, "unlock persists to the same storage");
    } finally {
      if (desc) Object.defineProperty(globalThis, "localStorage", desc); else delete globalThis.localStorage;
      tier._reset();
    }
  });
});
