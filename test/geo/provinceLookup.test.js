// test/geo/provinceLookup.test.js — offline Province lookup (P0 task C3).
import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { provinceAt, loadProvinceData, setProvinceData } from "../../src/provinceLookup.js";
import { lookupAdmin } from "../../src/geocode.js";

const GEOJSON = JSON.parse(
  fs.readFileSync(new URL("../../data/provinces.geojson", import.meta.url), "utf8"),
);

// A real vertex of a province's outline: sits exactly on a ring edge.
function ringVertex(name) {
  const g = GEOJSON.features.find((f) => f.properties.name === name).geometry;
  const ring = g.type === "Polygon" ? g.coordinates[0] : g.coordinates[0][0];
  const [lon, lat] = ring[Math.floor(ring.length / 2)];
  return { lat, lon };
}

describe("lookupAdmin before the data has loaded", () => {
  const urls = [];
  before(() => {
    globalThis.fetch = async (url) => {
      urls.push(String(url));
      return { ok: true, json: async () => GEOJSON };
    };
  });

  it("answers from the bundled file and calls no geocoding service", async () => {
    assert.equal(provinceAt(13.7563, 100.5018), null);
    const result = await new Promise((resolve) => {
      assert.equal(lookupAdmin(13.7563, 100.5018, resolve), null);
    });
    assert.equal(result.label, "Bangkok");
    assert.deepEqual(urls, ["data/provinces.geojson"]);
  });

  it("answers synchronously once loaded", async () => {
    await loadProvinceData();
    assert.equal(lookupAdmin(18.7883, 98.9853).label, "Chiang Mai");
    assert.equal(lookupAdmin(12.0, 101.0).label, "—");
    assert.deepEqual(urls, ["data/provinces.geojson"]);
  });
});

describe("provinceAt", () => {
  before(() => setProvinceData(GEOJSON));

  it("names the province of three cities", () => {
    assert.equal(provinceAt(13.7563, 100.5018), "Bangkok");
    assert.equal(provinceAt(18.7883, 98.9853), "Chiang Mai");
    assert.equal(provinceAt(7.8804, 98.3923), "Phuket");
  });

  it("returns null in the Gulf of Thailand", () => {
    assert.equal(provinceAt(12.0, 101.0), null);
  });

  it("returns a province for a point on a ring edge", () => {
    for (const name of ["Phuket", "Bangkok Metropolis", "Chiang Mai"]) {
      const p = ringVertex(name);
      assert.equal(typeof provinceAt(p.lat, p.lon), "string", name);
    }
  });

  it("returns null for non-finite input", () => {
    assert.equal(provinceAt(NaN, 100), null);
    assert.equal(provinceAt(13, Infinity), null);
  });
});
