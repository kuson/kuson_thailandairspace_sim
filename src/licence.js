// Offline-verifiable licence keys (ADR-0002, plan task A1).
//
// Key format:  TAS1.<base64url(payload JSON)>.<base64url(Ed25519 signature)>
// The signature covers the decoded payload bytes exactly as they appear in
// the key, never a re-serialisation, so field order and whitespace inside the
// JSON do not matter to the verifier.
//
// Payload: { v: 1, t: "full"|"edu", id: <8 lowercase hex>, iss: "YYYY-MM-DD",
//            exp: "YYYY-MM-DD", site?: string, seats?: number }   (site/seats: edu)
//
// `exp` governs only the data-refresh entitlement (refreshEntitled). A key
// whose exp has passed still verifies and still unlocks Full: keys are never
// revoked offline.
//
// Runs unchanged in the browser and in Node >= 22 (both expose
// globalThis.crypto.subtle with Ed25519). No dependencies.

export const KEY_PREFIX = "TAS1";

// ─── PLACEHOLDER — REPLACE BEFORE SELLING ────────────────────────────────────
// 64 hex chars = the raw 32-byte Ed25519 public key. "00" × 32 is a deliberate
// dummy: no key issued with any private key verifies against it, so every
// paste fails with "That key is not valid" until the owner generates the real
// keypair and pastes the output of `node scripts/issue_licence.mjs --pubkey`
// here. Procedure: docs/70-ops/RUNBOOK-licence.md. The private key never
// enters this repository.
export const LICENCE_PUBKEY_HEX = "00".repeat(32);
// ─────────────────────────────────────────────────────────────────────────────

const TIERS = new Set(["full", "edu"]);
const B64URL_RE = /^[A-Za-z0-9_-]+$/;
const ID_RE = /^[0-9a-f]{8}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function b64urlDecode(s) {
  if (!s || !B64URL_RE.test(s)) return null;
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4);
  let bin;
  try { bin = atob(b64); } catch { return null; }
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function hexToBytes(hex) {
  if (typeof hex !== "string" || hex.length !== 64 || /[^0-9a-fA-F]/.test(hex)) return null;
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/**
 * Split and decode a key. Whitespace anywhere (line breaks from a pasted
 * email, a Thai IME's spaces) is stripped first. Anything that is not
 * `TAS1.<b64url>.<b64url>` with a JSON-object payload returns null; it never
 * throws.
 */
export function parseKey(str) {
  if (typeof str !== "string") return null;
  const parts = str.replace(/\s+/g, "").split(".");
  if (parts.length !== 3 || parts[0] !== KEY_PREFIX) return null;
  const payloadBytes = b64urlDecode(parts[1]);
  const sigBytes = b64urlDecode(parts[2]);
  if (!payloadBytes || !sigBytes) return null;
  let payload;
  try { payload = JSON.parse(new TextDecoder().decode(payloadBytes)); } catch { return null; }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  return { payloadBytes, sigBytes, payload };
}

function payloadValid(p) {
  if (p.v !== 1 || !TIERS.has(p.t)) return false;
  if (typeof p.id !== "string" || !ID_RE.test(p.id)) return false;
  for (const f of ["iss", "exp"]) {
    if (typeof p[f] !== "string" || !DATE_RE.test(p[f]) || Number.isNaN(Date.parse(p[f]))) return false;
  }
  if (p.t === "edu") {
    if (typeof p.site !== "string" || !p.site) return false;
    if (p.seats !== undefined && !(Number.isInteger(p.seats) && p.seats >= 0)) return false;
  }
  return true;
}

const FREE = (reason) => ({ ok: false, tier: "free", payload: null, reason });

/**
 * Verify a key against the embedded (or an injected) public key.
 * Resolves to { ok, tier: "free"|"full"|"edu", payload, reason? } and never
 * rejects. `reason` is "format" (unparseable), "unsupported" (this browser
 * cannot verify Ed25519: no crypto.subtle on plain http off localhost, or a
 * frozen build whose importKey throws NotSupportedError), "signature" (does
 * not verify against pubkeyHex) or "payload" (signed, but the fields are not
 * a licence we understand). `now` is accepted for symmetry with
 * refreshEntitled; expiry never affects `ok`.
 */
export async function verifyKey(str, { pubkeyHex = LICENCE_PUBKEY_HEX, now = Date.now(), subtle = globalThis.crypto?.subtle } = {}) {
  void now;
  const parsed = parseKey(str);
  if (!parsed) return FREE("format");
  const pub = hexToBytes(pubkeyHex);
  if (!pub) return FREE("signature");
  if (!subtle) return FREE("unsupported");
  let key;
  try {
    key = await subtle.importKey("raw", pub, { name: "Ed25519" }, false, ["verify"]);
  } catch (e) {
    return FREE(e?.name === "NotSupportedError" ? "unsupported" : "signature");
  }
  let ok = false;
  try {
    ok = await subtle.verify("Ed25519", key, parsed.sigBytes, parsed.payloadBytes);
  } catch {
    ok = false;
  }
  if (!ok) return FREE("signature");
  if (!payloadValid(parsed.payload)) return FREE("payload");
  return { ok: true, tier: parsed.payload.t, payload: parsed.payload };
}

/**
 * True while the key's data-refresh window is open: up to the end of `exp`
 * in Bangkok time. False for a missing or unparseable payload.
 */
export function refreshEntitled(payload, now = Date.now()) {
  if (!payload || typeof payload.exp !== "string" || !DATE_RE.test(payload.exp)) return false;
  const end = Date.parse(payload.exp + "T23:59:59+07:00");
  return !Number.isNaN(end) && end >= now;
}
