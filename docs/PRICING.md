---
id: pricing
title: Thai Airspace Sim — Pricing and tiers
class: spec
version: 1.0.0
status: active
updated: 2026-12-08
owner: kuson
applies_to: [src/tier.js, src/licence.js, src/unlockCard.js]
supersedes: []
superseded_by: []
---

# Thai Airspace Sim — Pricing and tiers

Prices and tiers are fixed by [ADR-0002](40-decisions/ADR-0002-launch-pricing.md)
(accepted 2026-12-07). The app runs free in the browser; one key unlocks Full.

## Tiers

| Tier | Who | Price | Includes |
|---|---|---|---|
| **Free (web)** | everyone | ฿0 | Explore (whole catalog, Easy mode), Express tour, Legend, Rules card, Identify, MIN/PRO HUD, Sky Guardian **CADET wave 1** as a playable demo |
| **Full (one-time unlock)** | consumers | **฿349 one-time in Thailand · US$9.99 elsewhere** | Full country tour (28 stops); Sky Guardian PILOT and ACE tiers and next-wave escalation; Realistic flight model and gamepad; Daylight, NVG and Amber themes; traffic-heat recorder; your own live-traffic feed; airspace data refreshes for 12 months from purchase |
| **Education site licence** | flight schools, CAAT ATOs, universities, drone clubs, CATC-scale institutes | **฿6 000–15 000 per site per year**, ฿30 000+ at CATC scale | Full for every seat at the site, instructor pack (projector theme, lesson scripts mapped to the CAAT test topics, classroom reset), offline tiles, priority data refresh, invoice in THB |

Full is a launch price. It moves to US$14.99–19.99 only after the audit's P1
list, a Thai UI and a visible data-refresh cadence have shipped (ADR-0002).

## How the unlock works

- After checkout you receive a licence key, one line starting with `TAS1.`.
- Activate it either way: open the app, click **Free · Unlock Full** in the
  footer (or any control marked **Full**), paste the key into **Unlock Full**
  and press **Activate**; or open `https://<host>/?licence=<key>`.
- The key is verified offline, in your browser, and stored only in this
  browser's local storage (`kuson.licence.v1`). It is never sent to a server
  for checking. An activation link does carry the key in the page URL, which
  the host's access log records; paste the key instead if that matters. To
  use Full in another browser, paste the same key there.
- Keys are not tied to an account and cannot be revoked. Keep yours like a
  receipt.

## Data refresh (12 months)

A Full key carries an expiry date that governs **only** the airspace
data-refresh entitlement: for 12 months from purchase you receive catalog
updates as CAAT and AIP Thailand change. After that date the app keeps
working with the catalog it has, every Full feature stays unlocked, and the
footer reads "Full · refresh ended". Buy a new key to resume refreshes.

## Refunds

14 days, no questions asked: reply to the purchase email within 14 days of
checkout and the payment is refunded in full. (Owner to confirm this wording
before the price is announced — ADR-0002 Consequences.)

## Education enquiries

Site licences are invoiced in THB per site per year. Write to the owner at
`<owner contact — fill before announcing>` with the institution, the number
of seats and the CAAT training context; a quote follows within a week.

## Open source and self-hosting

The repository stays public under the MIT licence. You may self-host the
open-source build; the licence buys the hosted build, the Full content, the
data-refresh service and support. The Full gate is an honour-system gate for
anyone who self-hosts, and that is accepted (ADR-0002).

## Checkout

- Thailand: PromptPay (THB). International: card via Lemon Squeezy or an
  equivalent that handles VAT. The two buttons on the Unlock Full card point
  at these checkouts (`CHECKOUT` in `src/tier.js`; placeholders link here
  until the products exist).
- Keys are issued after checkout with `scripts/issue_licence.mjs`
  (procedure: `docs/70-ops/RUNBOOK-licence.md`).
