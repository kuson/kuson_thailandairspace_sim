---
id: RUNBOOK-licence
title: Licence keys — keypair, issuing, rotation
class: runbook
version: 1.0.0
status: active
updated: 2026-12-08
owner: kuson
applies_to: [src/licence.js, scripts/issue_licence.mjs, scripts/lib/issue.mjs]
supersedes: []
superseded_by: null
---

# Licence keys — keypair, issuing, rotation

The Full and Education tiers (ADR-0002) are unlocked by an offline-verifiable
licence key. There is no server: the app holds the Ed25519 **public** key in
`src/licence.js` (`LICENCE_PUBKEY_HEX`), the owner holds the **private** key,
and `scripts/issue_licence.mjs` signs keys with it. Nothing in this runbook is
automated; every step is run by the owner on their own machine.

Key format: `TAS1.<base64url payload>.<base64url signature>`. The payload is
`{ v, t, id, iss, exp, site?, seats? }`; `exp` only ends the data-refresh
entitlement, it never locks the app again.

## 1. Generate the keypair (once)

```bash
openssl genpkey -algorithm ed25519 -out licence_private.pem
```

- Run it outside the repository. Put `licence_private.pem` in the password
  manager (secure note, attach the file) and delete the file from disk.
- Never commit it, never paste it into a chat, never pass it as a flag.
  `scripts/issue_licence.mjs` reads it only from the `LICENCE_PRIVKEY_PEM`
  environment variable.
- Losing it means no new keys can be issued; see §4.

## 2. Embed the public key

```bash
LICENCE_PRIVKEY_PEM="$(cat licence_private.pem)" node scripts/issue_licence.mjs --pubkey
```

Prints 64 hex characters. Paste them into `src/licence.js`:

```js
export const LICENCE_PUBKEY_HEX = "<the 64 hex characters>";
```

and remove the PLACEHOLDER banner above the constant. Until this is done the
shipped constant is `"00" × 32`, a dummy that verifies nothing, so every key
pasted into the app reads "That key is not valid". Commit the change as
`chore(licence): embed production public key`; the unit tests do not depend
on the constant (they generate their own keypair).

## 3. Issue a key after a checkout

```bash
export LICENCE_PRIVKEY_PEM="$(cat licence_private.pem)"   # or from the password manager
node scripts/issue_licence.mjs --tier full                   # 12 months of data refresh
node scripts/issue_licence.mjs --tier full --months 24
node scripts/issue_licence.mjs --tier edu --site "Hua Hin FTC" --seats 0   # 0 = unlimited seats
unset LICENCE_PRIVKEY_PEM
```

- One line of output is the key. Send it to the buyer with the activation
  sentence from `docs/PRICING.md` ("paste it into Unlock Full, or open
  `https://<host>/?licence=<key>`").
- `--months` counts on the Bangkok calendar from today (same day of month,
  clamped to the month's last day). The buyer's data-refresh entitlement runs
  to the end of `exp` in Bangkok time.
- `id` is 8 random hex characters; keep the issued key (or its `id`) with the
  order in the checkout provider, which is the only record there is.
- The private key never leaves the owner's machine, so an agent cannot issue
  keys; a session that needs a key for testing generates a throwaway keypair
  (`test/licence/*.test.js` do exactly that).

## 4. Rotate the public key

A key is **not revocable**: once issued it verifies forever against the public
key it was signed for, offline. The only lever is replacing the constant.

1. Generate a new keypair (§1) and embed its public key (§2). Ship.
2. Every previously issued key now fails to verify. Re-issue a key to every
   buyer on record (§3) — this is why the order record must hold the key id.
3. Keep the old private key in the password manager, marked retired, in case
   a buyer needs their old key confirmed.

Rotate when the private key may have leaked or when a batch of keys has been
shared publicly and the honour-system gate (ADR-0002) is no longer honoured
enough to matter.

## 5. Test a key locally without touching the real keypair

```bash
openssl genpkey -algorithm ed25519 -out /tmp/dev_licence.pem
export LICENCE_PRIVKEY_PEM="$(cat /tmp/dev_licence.pem)"
node scripts/issue_licence.mjs --pubkey        # paste into LICENCE_PUBKEY_HEX, do NOT commit
node scripts/issue_licence.mjs --tier full
python3 scripts/devserver.py 8089              # open http://localhost:8089/?licence=<key>
git checkout src/licence.js                    # revert the constant afterwards
```

The browser e2e suite does this on its own: `test/e2e/licence.test.mjs`
generates a keypair per run and serves a patched `src/licence.js` to the
headless browser, so the committed constant stays the placeholder (or, later,
the production key).

## 6. Things that look like bugs and are not

- **Key verifies in Node but not in the browser.** `crypto.subtle` exists only
  in a secure context: `https://` or `http://localhost`. Serve the app over
  TLS; a plain `http://<LAN IP>` origin can never unlock. The card then reads
  "This browser can't check licence keys — update it, or open the app over
  https" (not "That key is not valid"); the same line appears in a frozen
  browser without Ed25519 WebCrypto (Chromium before 2025 on Windows 7/8.1).
- **"That key is not valid" for every key.** The constant is still the
  placeholder (§2), or the key was issued with a different private key (§4).
- **Expired key still unlocks Full.** By design (ADR-0002): `exp` only
  governs data refresh. The footer reads "Full · refresh ended".
