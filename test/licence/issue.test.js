// Stream A, Task A2 — issuer round trip against the A1 verifier.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { issue, pubkeyHexFromPrivatePem } from "../../scripts/lib/issue.mjs";
import { verifyKey, parseKey } from "../../src/licence.js";

const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const pem = privateKey.export({ type: "pkcs8", format: "pem" });
const pubHex = Buffer.from(publicKey.export({ format: "jwk" }).x, "base64url").toString("hex");
const BKK_NOON = Date.parse("2026-12-07T12:00:00+07:00");

describe("issue()", () => {
  it("derives the public key hex that the verifier needs", () => {
    assert.equal(pubkeyHexFromPrivatePem(pem), pubHex);
  });
  it("issues a full key that verifies and expires exactly `months` later", async () => {
    const key = issue({ privateKeyPem: pem, tier: "full", months: 12, now: BKK_NOON });
    const r = await verifyKey(key, { pubkeyHex: pubHex });
    assert.equal(r.ok, true);
    assert.equal(r.tier, "full");
    assert.equal(r.payload.iss, "2026-12-07");
    assert.equal(r.payload.exp, "2027-12-07");
    assert.match(r.payload.id, /^[0-9a-f]{8}$/);
    assert.equal(r.payload.v, 1);
  });
  it("issues an edu key carrying site and seats", async () => {
    const key = issue({ privateKeyPem: pem, tier: "edu", site: "Hua Hin FTC", seats: 0, now: BKK_NOON, id: "0badf00d" });
    const r = await verifyKey(key, { pubkeyHex: pubHex });
    assert.equal(r.tier, "edu");
    assert.deepEqual(r.payload, { v: 1, t: "edu", id: "0badf00d", iss: "2026-12-07", exp: "2027-12-07", site: "Hua Hin FTC", seats: 0 });
  });
  it("counts months on the Bangkok calendar and clamps to month end", () => {
    // 2026-12-07T20:00Z is already 2026-12-08 in Bangkok.
    const late = parseKey(issue({ privateKeyPem: pem, tier: "full", months: 1, now: Date.parse("2026-12-07T20:00:00Z") })).payload;
    assert.equal(late.iss, "2026-12-08");
    assert.equal(late.exp, "2027-01-08");
    const jan31 = parseKey(issue({ privateKeyPem: pem, tier: "full", months: 1, now: Date.parse("2027-01-31T12:00:00+07:00") })).payload;
    assert.equal(jan31.exp, "2027-02-28");
  });
  it("refuses to issue without a private key, a known tier, or a site for edu", () => {
    assert.throws(() => issue({ tier: "full" }), /LICENCE_PRIVKEY_PEM missing/);
    assert.throws(() => issue({ privateKeyPem: pem, tier: "gold" }), /tier/);
    assert.throws(() => issue({ privateKeyPem: pem, tier: "edu" }), /site/);
  });
  it("does not verify against a different public key", async () => {
    const other = generateKeyPairSync("ed25519").publicKey;
    const otherHex = Buffer.from(other.export({ format: "jwk" }).x, "base64url").toString("hex");
    const key = issue({ privateKeyPem: pem, tier: "full", now: BKK_NOON });
    assert.equal((await verifyKey(key, { pubkeyHex: otherHex })).reason, "signature");
  });
});
