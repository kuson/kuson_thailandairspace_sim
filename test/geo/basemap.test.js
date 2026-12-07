// test/geo/basemap.test.js — tile-source settings and the local basemap (P0 task C1).
import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  parseTileTemplate, tileUrl, attributionText,
  getBasemapSettings, setBasemapSettings, onBasemapChange,
} from "../../src/basemap.js";
import { elevationTint, tileProjector } from "../../src/proceduralTile.js";
import { tileXToLon, tileYToLat } from "../../src/coords.js";

describe("parseTileTemplate", () => {
  it("accepts an http(s) XYZ template", () => {
    const t = "https://tiles.example.org/{z}/{x}/{y}.png?key=abc";
    assert.equal(parseTileTemplate(`  ${t} `), t);
    assert.equal(parseTileTemplate("http://10.0.0.2/{z}/{x}/{y}.png"), "http://10.0.0.2/{z}/{x}/{y}.png");
  });

  it("rejects other schemes, missing placeholders and junk", () => {
    for (const bad of [
      "", "   ", null, undefined, "not a url",
      "ftp://h/{z}/{x}/{y}.png", "javascript:alert('{z}{x}{y}')", "file:///{z}/{x}/{y}",
      "https://h/{z}/{x}.png", "/tiles/{z}/{x}/{y}.png",
    ]) {
      assert.equal(parseTileTemplate(bad), null, String(bad));
    }
  });
});

describe("tileUrl", () => {
  it("fills every placeholder", () => {
    assert.equal(
      tileUrl("https://{s}.h/{z}/{x}/{y}{r}.png", 3, 2, 7),
      "https://b.h/7/3/2.png",
    );
  });
});

describe("attributionText", () => {
  it("credits the terrain and outline sources for the local basemap", () => {
    const text = attributionText({ tileUrl: "", attribution: "" });
    assert.match(text, /USGS/);
    assert.match(text, /apisit\/thailand\.json/);
    assert.doesNotMatch(text, /CARTO/);
  });

  it("shows the user's attribution for a custom source, and still credits the bundled data", () => {
    // Terrain and outlines are drawn over any tiles, and a failed tile is drawn locally.
    const text = attributionText({ tileUrl: "https://h.example/{z}/{x}/{y}.png", attribution: "© Acme Maps" });
    assert.ok(text.startsWith("Map tiles: © Acme Maps"), text);
    assert.match(text, /USGS.*NOAA.*apisit\/thailand\.json/);
  });

  it("names the host when a custom source has no attribution", () => {
    assert.match(
      attributionText({ tileUrl: "https://h.example/{z}/{x}/{y}.png", attribution: "" }),
      /h\.example.*your provider's terms/,
    );
  });
});

describe("basemap settings", () => {
  let store;
  beforeEach(() => {
    store = new Map();
    globalThis.localStorage = {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, v),
    };
  });

  it("defaults to the local basemap", () => {
    assert.deepEqual(getBasemapSettings(), { tileUrl: "", attribution: "" });
  });

  it("persists under kuson.basemap.v1 and notifies listeners", () => {
    const seen = [];
    const off = onBasemapChange((s) => seen.push(s.tileUrl));
    setBasemapSettings({ tileUrl: "https://h/{z}/{x}/{y}.png" });
    off();
    setBasemapSettings({ tileUrl: "" });
    assert.deepEqual(seen, ["https://h/{z}/{x}/{y}.png"]);
    assert.ok(store.has("kuson.basemap.v1"));
  });

  it("drops a stored template that is not usable", () => {
    store.set("kuson.basemap.v1", JSON.stringify({ tileUrl: "javascript:1" }));
    assert.equal(getBasemapSettings().tileUrl, "");
  });

  it("survives a storage that throws", () => {
    globalThis.localStorage = {
      getItem() { throw new Error("private mode"); },
      setItem() { throw new Error("quota"); },
    };
    assert.equal(getBasemapSettings().tileUrl, "");
    assert.equal(
      setBasemapSettings({ tileUrl: "https://h/{z}/{x}/{y}.png" }).tileUrl,
      "https://h/{z}/{x}/{y}.png",
    );
  });
});

describe("local basemap geometry and colour", () => {
  it("projects a tile's corners onto the canvas corners", () => {
    const { x, y, z, size } = { x: 3190, y: 1888, z: 12, size: 256 };
    const p = tileProjector(x, y, z, size);
    const nw = p.toPixel(tileXToLon(x, z), tileYToLat(y, z));
    const se = p.toPixel(tileXToLon(x + 1, z), tileYToLat(y + 1, z));
    assert.ok(Math.abs(nw[0]) < 1e-6 && Math.abs(nw[1]) < 1e-6, String(nw));
    assert.ok(Math.abs(se[0] - size) < 1e-6 && Math.abs(se[1] - size) < 1e-6, String(se));
  });

  it("leaves lowland untinted and tints higher ground more strongly", () => {
    assert.equal(elevationTint(0)[3], 0);
    assert.equal(elevationTint(10)[3], 0);
    assert.ok(elevationTint(300)[3] > 0);
    assert.ok(elevationTint(1500)[3] > elevationTint(300)[3]);
    assert.ok(elevationTint(9000)[3] <= 255);
  });
});
