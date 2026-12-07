// Stream A, Task A5 — unlock card status-line logic (no DOM).
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { statusFor, activate, UNLOCK_COPY } from "../../src/unlockCard.js";

const NOW = Date.parse("2026-12-08T12:00:00+07:00");

describe("unlock card", () => {
  it("ships the ADR-0002 copy verbatim", () => {
    assert.equal(UNLOCK_COPY.title, "Unlock Full");
    assert.equal(UNLOCK_COPY.price, "฿349 one-time in Thailand · US$9.99 elsewhere");
    assert.deepEqual(UNLOCK_COPY.bullets, [
      "Full country tour (28 stops)",
      "Sky Guardian PILOT and ACE tiers",
      "Realistic flight model and gamepad",
      "Daylight, NVG and Amber themes",
      "Traffic-heat recorder and your own live-traffic feed",
      "Airspace data refreshes for 12 months",
    ]);
    assert.equal(UNLOCK_COPY.buyTh, "Buy in Thailand (PromptPay)");
    assert.equal(UNLOCK_COPY.buyIntl, "Buy internationally (card)");
    assert.equal(UNLOCK_COPY.placeholder, "Paste your licence key (TAS1.…)");
    assert.equal(UNLOCK_COPY.activate, "Activate");
  });
  it("reports a live key as Full unlocked", () => {
    assert.equal(statusFor({ ok: true, payload: { exp: "2027-12-07" } }, NOW), "Key accepted — Full unlocked");
  });
  it("reports an expired key as accepted with the refresh end date", () => {
    assert.equal(statusFor({ ok: true, payload: { exp: "2025-01-01" } }, NOW), "Key accepted — data refresh ended 2025-01-01");
  });
  it("reports any failure as not valid, whatever the reason", () => {
    assert.equal(statusFor({ ok: false, reason: "signature" }, NOW), "That key is not valid");
    assert.equal(statusFor({ ok: false }, NOW), "That key is not valid");
    assert.equal(statusFor(null, NOW), "That key is not valid");
  });
  it("passes the pasted text to unlock unchanged (normalisation is licence.js's job)", async () => {
    const seen = [];
    const unlock = async (s) => { seen.push(s); return { ok: true, tier: "full", payload: { exp: "2027-12-07" } }; };
    const { result, status } = await activate("  TAS1.\n  abc.def  ", { unlock, now: NOW });
    assert.deepEqual(seen, ["  TAS1.\n  abc.def  "]);
    assert.equal(result.ok, true);
    assert.equal(status, "Key accepted — Full unlocked");
  });
  it("turns a rejected paste into the invalid status without throwing", async () => {
    const { status } = await activate("hello", { unlock: async () => { throw new Error("boom"); }, now: NOW });
    assert.equal(status, "That key is not valid");
  });
});
