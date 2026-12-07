// Final review (Opus) Important #2: a browser that cannot verify Ed25519
// (no crypto.subtle on plain http off localhost, or a frozen Chromium/Firefox
// whose importKey throws NotSupportedError) must not call a genuine key
// invalid. verifyKey reports "unsupported" and the card shows its own line.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { verifyKey, KEY_PREFIX } from "../../src/licence.js";
import { statusFor, UNLOCK_COPY } from "../../src/unlockCard.js";

const b64u = (s) => Buffer.from(s).toString("base64url");
const WELL_FORMED = `${KEY_PREFIX}.${b64u(JSON.stringify({ v: 1, t: "full", id: "a1b2c3d4", iss: "2026-12-07", exp: "2027-12-07" }))}.${b64u(Buffer.alloc(64))}`;
const PUB = "11".repeat(32);
const err = (name) => Object.assign(new Error(name), { name });

describe("verifyKey where Ed25519 is unavailable", () => {
  it("no crypto.subtle at all (plain http off localhost; null stands in because undefined would take the default) → reason unsupported", async () => {
    const r = await verifyKey(WELL_FORMED, { pubkeyHex: PUB, subtle: null });
    assert.deepEqual(r, { ok: false, tier: "free", payload: null, reason: "unsupported" });
  });
  it("importKey rejects with NotSupportedError (old Chromium/Firefox) → reason unsupported", async () => {
    const subtle = { importKey: async () => { throw err("NotSupportedError"); }, verify: async () => true };
    const r = await verifyKey(WELL_FORMED, { pubkeyHex: PUB, subtle });
    assert.equal(r.reason, "unsupported");
  });
  it("importKey rejects for another reason (bad key data) → reason signature", async () => {
    const subtle = { importKey: async () => { throw err("DataError"); }, verify: async () => true };
    const r = await verifyKey(WELL_FORMED, { pubkeyHex: PUB, subtle });
    assert.equal(r.reason, "signature");
  });
  it("a malformed key is still 'format' before any crypto is consulted", async () => {
    const r = await verifyKey("TAS1.nope", { pubkeyHex: PUB, subtle: null });
    assert.equal(r.reason, "format");
  });
});

describe("statusFor on an unsupported browser", () => {
  it("shows the browser line, not 'That key is not valid'", () => {
    assert.equal(typeof UNLOCK_COPY.unsupported, "string");
    assert.equal(statusFor({ ok: false, reason: "unsupported" }), UNLOCK_COPY.unsupported);
    assert.notEqual(UNLOCK_COPY.unsupported, UNLOCK_COPY.invalid);
    assert.equal(statusFor({ ok: false, reason: "signature" }), UNLOCK_COPY.invalid);
  });
});
