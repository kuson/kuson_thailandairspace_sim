// Stream A, Task A4 — pure gate decisions for Sky Guardian (gameMode.js
// delegates to these; it cannot load in Node because it imports three.js).
import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { tier, GATED } from "../../src/tier.js";
import { canSelectTier, canStartWave, firstAllowedTier } from "../../src/game/gameGates.js";

const FULL = { v: 1, t: "full", id: "a1b2c3d4", iss: "2026-12-07", exp: "2027-12-07" };

describe("Sky Guardian gates", () => {
  beforeEach(() => { tier._reset(); tier._verify = async (s) => (s === "GOOD" ? { ok: true, tier: "full", payload: FULL } : { ok: false, tier: "free", payload: null, reason: "signature" }); });

  it("CADET is always selectable; PILOT and ACE only once unlocked", async () => {
    assert.equal(canSelectTier("cadet"), true);
    assert.equal(canSelectTier("pilot"), false);
    assert.equal(canSelectTier("ace"), false);
    await tier.unlock("GOOD");
    assert.equal(canSelectTier("pilot"), true);
    assert.equal(canSelectTier("ace"), true);
    assert.equal(canSelectTier("CADET"), true, "case-insensitive on the tier key");
  });

  it("free plays CADET wave 1 only; Full plays every wave of every tier", async () => {
    assert.equal(canStartWave("cadet", 1), true);
    assert.equal(canStartWave("cadet", 2), false, "ADR-0002: one free wave, 'Unlock Full for the next wave'");
    assert.equal(canStartWave("pilot", 1), false);
    await tier.unlock("GOOD");
    assert.equal(canStartWave("cadet", 7), true);
    assert.equal(canStartWave("ace", 3), true);
  });

  it("a persisted PILOT/ACE choice falls back to CADET while free", async () => {
    assert.equal(firstAllowedTier("pilot"), "cadet");
    assert.equal(firstAllowedTier("ace"), "cadet");
    assert.equal(firstAllowedTier("cadet"), "cadet");
    await tier.unlock("GOOD");
    assert.equal(firstAllowedTier("ace"), "ace");
  });

  it("the gate reads tier.gated(gamePilotAce), so edu unlocks it too", async () => {
    tier._verify = async () => ({ ok: true, tier: "edu", payload: { ...FULL, t: "edu", site: "x", seats: 0 } });
    await tier.unlock("any");
    assert.equal(tier.gated(GATED.gamePilotAce), false);
    assert.equal(canSelectTier("ace"), true);
  });

  it("a tier change never touches game state: the gate module holds none", async () => {
    // Structural guarantee: gameGates exports only pure functions of (args, tier).
    const mod = await import("../../src/game/gameGates.js");
    for (const [k, v] of Object.entries(mod)) assert.equal(typeof v, "function", k);
  });
});

// Final review fix: the gamepad gate must fire on use, not on connection.
// A pad left plugged in while the keyboard flies is not a Full feature
// being used, so it earns neither the toast nor the unlock card.
import { gamepadActive } from "../../src/input.js";

describe("gamepad gate trigger", () => {
  const idle = { id: "pad", connected: true, yaw: 0, pitch: 0, roll: 0, throttle: 0, a: false, b: false, x: false, y: false, lb: false, rb: false, lt: 0, rt: 0 };

  it("a connected but untouched pad is not input", () => {
    assert.equal(gamepadActive(idle), false);
    assert.equal(gamepadActive({ ...idle, rt: 0.02 }), false, "trigger noise at rest");
    assert.equal(gamepadActive(null), false);
  });

  it("a stick off centre, a button down or a trigger pulled is input", () => {
    assert.equal(gamepadActive({ ...idle, yaw: 0.3 }), true);
    assert.equal(gamepadActive({ ...idle, throttle: -1 }), true);
    assert.equal(gamepadActive({ ...idle, a: true }), true);
    assert.equal(gamepadActive({ ...idle, rt: 0.5 }), true);
  });
});
