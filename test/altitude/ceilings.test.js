// test/altitude/ceilings.test.js — the CAAT recreational ceiling is 90 m AGL
// everywhere the sim warns about or enforces it, and the rules card agrees.
// Owner ruling 2026-12-08 (journal (s)): the Strict-CAAT clamp follows the
// rules card (90 m / 300 ft AGL), not the 120 m the geofence shipped with.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DEFAULT_CEILINGS, getCeilings } from "../../src/ceilings.js";
import { Geofence, ReturnToHome } from "../../src/failures.js";
import { EXPLORE_SPAWN } from "../../src/geolocation.js";
import { AltitudeAdvisor } from "../../src/altitudeAdvisor.js";

const CAAT_CEILING_AGL_M = 90;
const TMA = [{ id: "VTBD-TMA", shortName: "Bangkok TMA" }];
const inTma = (y, agl) => ({
  y, agl, advisoryDistanceM: 0, advisoryInsideIds: [], authHits: TMA, noFlyHits: [],
});

describe("CAAT recreational ceiling (90 m AGL)", () => {
  it("is the Mavic 3's default regulated ceiling for the altitude advisor", () => {
    assert.deepEqual(DEFAULT_CEILINGS["1x"].regulated, { m: CAAT_CEILING_AGL_M, ref: "AGL" });
    assert.deepEqual(getCeilings("1x").regulated, { m: CAAT_CEILING_AGL_M, ref: "AGL" });
  });

  it("is what the geofence authorisation tier clamps to (ground + 90 m)", () => {
    const gf = new Geofence();
    assert.equal(gf.authCeilingAGLM, CAAT_CEILING_AGL_M);

    // Ground at 10 m AMSL, aircraft at 150 m AMSL (140 m AGL) → clamp to 100 m AMSL.
    const over = gf.evaluate(inTma(150, 140));
    assert.equal(over.clampY, 100);
    assert.equal(over.freeze, false);
    assert.equal(gf.tier, "authorisation");
    assert.match(gf.ribbon.text, /ceiling 90 m AGL/);

    // 95 m AMSL / 85 m AGL is under the ceiling → no clamp.
    assert.equal(gf.evaluate(inTma(95, 85)).clampY, null);
    // Exactly at the ceiling is legal.
    assert.equal(gf.evaluate(inTma(100, 90)).clampY, null);
  });

  it("matches the rules card shown to players (src/ui.js)", () => {
    const ui = fs.readFileSync(new URL("../../src/ui.js", import.meta.url), "utf8");
    assert.ok(
      ui.includes(`No higher than <strong>${CAAT_CEILING_AGL_M} m (300 ft) above ground</strong>`),
      "rules card ceiling text must state the same 90 m (300 ft) limit",
    );
  });

  it("leaves the Explore spawn below the height where the warning begins", () => {
    // The advisor says "approaching" from 90 % of a ceiling.
    assert.ok(EXPLORE_SPAWN.altM < 0.9 * CAAT_CEILING_AGL_M, `spawns at ${EXPLORE_SPAWN.altM} m`);
  });

  it("says held, not out of range, while Strict CAAT holds the drone on the limit", () => {
    let message = null;
    const advisor = new AltitudeAdvisor({ publish: (a) => { message = a.message; }, retract: () => { message = null; } });
    advisor.tick("1x", 300, 300);
    assert.match(message, /OUT OF REGULATED RANGE/);
    // Strict CAAT pulls it down: float noise can leave it a hair over 90.
    advisor.tick("1x", 90.0000001, 90.0000001, "metric", 90);
    assert.equal(message, "Held at 90 m AGL — Strict CAAT");
    // Not held (flag stale, aircraft moved elsewhere): the normal rules apply.
    advisor.tick("1x", 300, 300, "metric", 90);
    assert.match(message, /OUT OF REGULATED RANGE/);
  });

  it("does not leave Return-to-Home climbing for a height the cap forbids", () => {
    const rth = new ReturnToHome();
    rth.setHome({ x: 0, y: 60, z: 0 });   // wants to climb to 120 before heading back
    rth.engage("manual");
    const position = { x: 500, y: 94, z: 0 };   // held: ground 4 + 90
    rth.step(0.01, { position, yaw: 0, batteryPct: 80, signalLostS: 0, maxY: 94 });
    assert.equal(rth.state, "FLY_HOME");
  });
});
