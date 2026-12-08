// Stream A, Task A1 — licence key format and offline verifier.
// The keypair is generated per run; nothing here is a real key.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { parseKey, verifyKey, refreshEntitled, KEY_PREFIX } from "../../src/licence.js";

const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const pubHex = Buffer.from(publicKey.export({ format: "jwk" }).x, "base64url").toString("hex");
const b64u = (buf) => Buffer.from(buf).toString("base64url");
function makeKey(payload) {
  const bytes = Buffer.from(JSON.stringify(payload));
  return `${KEY_PREFIX}.${b64u(bytes)}.${b64u(sign(null, bytes, privateKey))}`;
}
const full = { v: 1, t: "full", id: "a1b2c3d4", iss: "2026-12-07", exp: "2027-12-07" };

describe("licence keys", () => {
  it("parses a well-formed key", () => assert.equal(parseKey(makeKey(full)).payload.t, "full"));
  it("tolerates whitespace and line breaks inside the key", async () => {
    const k = makeKey(full).replace(".", ".\n  ");
    assert.equal((await verifyKey(k, { pubkeyHex: pubHex })).ok, true);
  });
  it("rejects a tampered payload", async () => {
    const [p, body, sig] = makeKey(full).split(".");
    const forged = b64u(Buffer.from(JSON.stringify({ ...full, t: "edu" })));
    assert.deepEqual(await verifyKey(`${p}.${forged}.${sig}`, { pubkeyHex: pubHex }), { ok: false, tier: "free", payload: null, reason: "signature" });
  });
  it("rejects garbage and a missing prefix", async () => {
    assert.equal((await verifyKey("hello", { pubkeyHex: pubHex })).reason, "format");
    assert.equal(parseKey(makeKey(full).slice(5)), null);
  });
  it("an expired key still verifies as full but is not refresh-entitled", async () => {
    const r = await verifyKey(makeKey({ ...full, exp: "2025-01-01" }), { pubkeyHex: pubHex });
    assert.equal(r.ok, true); assert.equal(r.tier, "full");
    assert.equal(refreshEntitled(r.payload, Date.parse("2026-12-07")), false);
    assert.equal(refreshEntitled(full, Date.parse("2026-12-07")), true);
  });
  it("edu keys carry site and seats", async () => {
    const r = await verifyKey(makeKey({ ...full, t: "edu", site: "Hua Hin FTC", seats: 0 }), { pubkeyHex: pubHex });
    assert.equal(r.tier, "edu"); assert.equal(r.payload.site, "Hua Hin FTC");
  });
});
