// test/liveFlights/sources.test.js — bring-your-own traffic feed (P0 task C2).
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  makeSource, customFeedUrl, isCommunitySource, enrichmentAllowed,
  getLiveFlightsSettings, setLiveFlightsSettings,
} from "../../src/flightSources.js";
import {
  enrichRoute, aircraftPhoto, airlineLogo, setEnrichmentEnabled,
} from "../../src/flightEnrich.js";

let requested;
const respondWith = (body) => {
  requested = [];
  globalThis.fetch = async (url) => {
    requested.push(String(url));
    return { ok: true, json: async () => body };
  };
};

const AIRCRAFT = {
  now: 1, aircraft: [
    { hex: "885123", flight: "THA102  ", lat: 13.7, lon: 100.5, alt_baro: 3000, gs: 200, track: 90 },
    { hex: "885124", flight: "NOFIX" },
  ],
};

describe("custom source", () => {
  beforeEach(() => respondWith(AIRCRAFT));

  it("requests the URL from the field", async () => {
    const src = makeSource("custom", { customUrl: "  http://receiver.local/tar1090/data/aircraft.json " });
    const flights = await src.fetchStates();
    assert.deepEqual(requested, ["http://receiver.local/tar1090/data/aircraft.json"]);
    assert.equal(flights.length, 1);
    assert.equal(flights[0].callsign, "THA102");
    assert.equal(Math.round(flights[0].altM), 914);
  });

  it("rejects a value that is not http(s) without making a request", async () => {
    for (const bad of ["", "aircraft.json", "ftp://h/aircraft.json", "file:///a.json", "javascript:alert(1)", "data:application/json,{}"]) {
      assert.equal(customFeedUrl(bad), null, bad);
      await assert.rejects(makeSource("custom", { customUrl: bad }).fetchStates(), /http\(s\)/);
    }
    assert.deepEqual(requested, []);
  });

  it("rejects a response that is not an aircraft.json", async () => {
    respondWith({ ac: [] });
    await assert.rejects(makeSource("custom", { customUrl: "https://h/x.json" }).fetchStates(), /aircraft\.json/);
  });

  it("strips markup from feed text before it can reach the page", async () => {
    respondWith({ aircraft: [{
      hex: '"><b>', flight: "<img x>", r: "a'b", desc: "<script>", t: "A<3", squawk: "<7>",
      lat: 13, lon: 100, gs: "<i>", true_heading: "<i>",
    }] });
    const [f] = await makeSource("custom", { customUrl: "https://h/aircraft.json" }).fetchStates();
    const text = [f.id, f.callsign, f.reg, f.desc, f.icaoType, f.squawk].join("");
    assert.doesNotMatch(text, /[<>"'&]/);
    assert.equal(f.velMs, 0);
    assert.equal(f.headingDeg, 0);
  });
});

describe("source choice", () => {
  let store;
  beforeEach(() => {
    store = new Map();
    globalThis.localStorage = {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, v),
    };
  });

  it("defaults to the simulated feed with enrichment off", () => {
    const s = getLiveFlightsSettings();
    assert.equal(s.source, "mock");
    assert.equal(s.enrich, false);
  });

  it("falls back to simulated for an unknown id", () => {
    assert.equal(makeSource("bogus").id, "mock");
    assert.equal(makeSource().id, "mock");
  });

  it("does not treat the old community default as a choice", () => {
    store.set("kuson.liveflights.settings.v1", JSON.stringify({ enabled: true, source: "airplaneslive" }));
    assert.equal(getLiveFlightsSettings().source, "mock");
  });

  it("keeps a community feed the user picked, across other changes", () => {
    setLiveFlightsSettings({ source: "airplaneslive" });
    setLiveFlightsSettings({ enabled: true });
    assert.equal(getLiveFlightsSettings().source, "airplaneslive");
  });

  it("marks which sources carry non-commercial terms", () => {
    for (const id of ["airplaneslive", "adsbfi", "adsblol", "opensky-proxy"]) assert.ok(isCommunitySource(id), id);
    for (const id of ["mock", "custom"]) assert.ok(!isCommunitySource(id), id);
  });

  it("allows enrichment only when opted in and the traffic is real", () => {
    assert.equal(enrichmentAllowed({ enrich: false, source: "custom" }), false);
    assert.equal(enrichmentAllowed({ enrich: true, source: "mock" }), false);
    assert.equal(enrichmentAllowed({ enrich: true, source: "custom" }), true);
  });
});

describe("third-party enrichment", () => {
  beforeEach(() => respondWith({}));

  it("makes no request until it is switched on", async () => {
    const images = [];
    globalThis.Image = class { constructor() { images.push(this); } };
    assert.equal(await enrichRoute("THA102"), null);
    assert.equal(await aircraftPhoto("885123"), null);
    assert.equal(airlineLogo("TG"), null);
    assert.deepEqual(requested, []);
    assert.equal(images.length, 0);

    setEnrichmentEnabled(true);
    await enrichRoute("THA102");
    assert.equal(requested.length, 1);
    setEnrichmentEnabled(false);
  });
});

describe("third-party answers are untrusted too", () => {
  beforeEach(() => setEnrichmentEnabled(true));
  afterEach(() => setEnrichmentEnabled(false));

  it("strips markup from route and airline text, keeping ordinary punctuation", async () => {
    respondWith({ response: { flightroute: {
      airline: { name: "<img x>Air", iata: "T<G", icao: "THA" },
      origin: { name: '<script>"x', iata_code: "BKK" },
      destination: { name: "Xi'an", iata_code: "XIY" },
    } } });
    const route = await enrichRoute("XSS1");
    assert.doesNotMatch([route.airline.name, route.airline.iata, route.origin.name].join(""), /[<>"]/);
    assert.equal(route.dest.name, "Xi'an");
  });

  it("keeps a callsign inside its own path segment", async () => {
    respondWith({});
    await enrichRoute("A/B?C");
    assert.deepEqual(requested, ["https://api.adsbdb.com/v0/callsign/A%2FB%3FC"]);
  });

  it("accepts only https photo addresses that cannot leave an attribute", async () => {
    respondWith({ photos: [{
      thumbnail_large: { src: 'https://t.example/a"onerror=x.jpg' },
      link: "javascript:alert(1)", photographer: "<b>Ann</b>",
    }] });
    const photo = await aircraftPhoto("885999");
    assert.doesNotMatch(photo.thumb, /"/);
    assert.equal(photo.link, null);
    assert.doesNotMatch(photo.by, /[<>"]/);
  });
});
