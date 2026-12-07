// Licence key issuer (ADR-0002, plan task A2). Node-only: signs with the
// owner's Ed25519 private key, which arrives as a PEM string and is never
// written anywhere by this module. The verifier is src/licence.js.
import { createPrivateKey, createPublicKey, randomBytes, sign } from "node:crypto";
import { KEY_PREFIX } from "../../src/licence.js";

const TIERS = new Set(["full", "edu"]);
const BKK_OFFSET_MS = 7 * 3600 * 1000; // Asia/Bangkok has no DST: a fixed shift is exact.

export function randomHex8() {
  return randomBytes(4).toString("hex");
}

const b64u = (buf) => Buffer.from(buf).toString("base64url");
const pad2 = (n) => String(n).padStart(2, "0");

/** Bangkok calendar date of an epoch-ms instant as [y, m(1-12), d]. */
function bkkYMD(ms) {
  const d = new Date(ms + BKK_OFFSET_MS);
  return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()];
}

const fmt = ([y, m, d]) => `${y}-${pad2(m)}-${pad2(d)}`;
const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Same day-of-month `months` later, clamped to that month's last day. */
function addMonths([y, m, d], months) {
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return [ny, nm, Math.min(d, daysInMonth(ny, nm))];
}

/** Hex of the raw 32-byte public key, for LICENCE_PUBKEY_HEX in src/licence.js. */
export function pubkeyHexFromPrivatePem(privateKeyPem) {
  if (!privateKeyPem) throw new Error("LICENCE_PRIVKEY_PEM missing");
  const pub = createPublicKey(createPrivateKey(privateKeyPem));
  return Buffer.from(pub.export({ format: "jwk" }).x, "base64url").toString("hex");
}

/**
 * Build and sign a key. Returns the `TAS1.<payload>.<sig>` string.
 * `months` counts on the Bangkok calendar from `now`; `seats: 0` means
 * unlimited (edu only).
 */
export function issue({ privateKeyPem, tier, months = 12, site, seats = 0, now = Date.now(), id = randomHex8() } = {}) {
  if (!privateKeyPem) throw new Error("LICENCE_PRIVKEY_PEM missing");
  if (!TIERS.has(tier)) throw new Error(`tier must be one of ${[...TIERS].join("|")}, got ${JSON.stringify(tier)}`);
  if (!(Number.isInteger(months) && months > 0)) throw new Error(`months must be a positive integer, got ${JSON.stringify(months)}`);
  if (!/^[0-9a-f]{8}$/.test(id)) throw new Error(`id must be 8 lowercase hex chars, got ${JSON.stringify(id)}`);
  const issued = bkkYMD(now);
  const payload = { v: 1, t: tier, id, iss: fmt(issued), exp: fmt(addMonths(issued, months)) };
  if (tier === "edu") {
    if (typeof site !== "string" || !site.trim()) throw new Error("edu keys need a site name (--site)");
    if (!(Number.isInteger(seats) && seats >= 0)) throw new Error(`seats must be a non-negative integer, got ${JSON.stringify(seats)}`);
    payload.site = site.trim();
    payload.seats = seats;
  }
  const bytes = Buffer.from(JSON.stringify(payload));
  const key = createPrivateKey(privateKeyPem);
  if (key.asymmetricKeyType !== "ed25519") throw new Error(`LICENCE_PRIVKEY_PEM is ${key.asymmetricKeyType}, need ed25519`);
  const sig = sign(null, bytes, key);
  return `${KEY_PREFIX}.${b64u(bytes)}.${b64u(sig)}`;
}
