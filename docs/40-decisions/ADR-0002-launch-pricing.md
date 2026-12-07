---
id: adr-0002-launch-pricing
title: ADR-0002 — Launch pricing and tiers
class: adr
version: 1.0.0
status: accepted
updated: 2026-12-07
owner: kuson
applies_to: [src/, docs/PRICING.md, docs/30-spec/SPEC.md]
supersedes: []
superseded_by: []
---

# ADR-0002 — Launch pricing and tiers

**Status:** accepted by the owner on 2026-12-07 ("Adopt it"), on the recommendation in `docs/LaunchAuditReport-2026-10-20.md` §9.
**Replaces:** the one-time US$20 price that the audit was asked to evaluate.

## Context

The 2026-10-20 audit found the product fills a real gap (a learner-grade, 3D, flyable model of Thailand's real airspace) but is not yet worth US$20 one-time against its comparators (Endless ATC US$7.99, FPV sims US$10–23, EFBs US$110–390/yr), Thai purchasing power, 86 % approximate volumes, English-only UI, desktop-only, and a public MIT codebase. It also found a new institutional buyer created by CAAT's May 2026 Specific-category training rule.

## Decision

Three tiers. Prices are launch prices; the escalation rule is part of the decision.

| Tier | Who | Price | Includes |
|---|---|---|---|
| **Free (web)** | everyone | ฿0 | Explore (whole catalog, Easy mode), Express tour, Legend, Rules card, Identify, MIN/PRO HUD, Sky Guardian **CADET wave 1** as a playable demo |
| **Full (one-time unlock)** | consumers | **฿349 in Thailand · US$9.99 international** | Full country tour; Sky Guardian PILOT and ACE tiers and next-wave escalation; Realistic flight model + gamepad; Daylight/NVG/Amber themes; traffic-heat recorder; bring-your-own live-traffic feed; airspace data refreshes for 12 months from purchase |
| **Education site licence** | flight schools, CAAT ATOs, universities, drone clubs, CATC-scale institutes | **฿6 000–15 000 per site per year**, ฿30 000+ at CATC scale | Full for every seat at the site, instructor pack (projector theme, lesson scripts mapped to the CAAT test topics, classroom reset), offline tiles, priority data refresh, invoice in THB |

**Escalation rule:** Full moves to US$14.99–19.99 only after the audit's P1 list, a Thai UI and a visible data-refresh cadence have shipped. A Steam/itch desktop build at US$14.99 with a Thai regional price follows P1.

**Mechanism (no backend):** an offline-verifiable, Ed25519-signed licence key (`TAS1.<payload>.<sig>`) pasted into the app or passed as `?licence=`; the public key ships in `src/licence.js`; the private key never enters the repo. Keys are issued by `scripts/issue_licence.mjs` after a checkout (Lemon Squeezy or equivalent for international card payments and VAT; a PromptPay path for Thailand). A key is never revoked offline; the 12-month window only governs the data-refresh entitlement, and the app keeps working with the catalog it has after that date.

**Two refinements of the audit's §9.2 split, both reversible by one constant:**
1. Free Explore is **not** cut to 300 km of Bangkok. Hiding catalog volumes degrades the teaching value for the people the free tier is meant to recruit, and a public MIT codebase makes the cut unenforceable anyway.
2. Sky Guardian CADET wave 1 is free. The game is the strongest retention hook; one free wave with an "Unlock Full for the next wave" debrief is the funnel.

**Open-source stance (default, owner to confirm before the price is announced):** the repository stays public under MIT. What is sold is the hosted build, the licence key, the Full content, the data-refresh service and support. The gate is therefore an honour-system gate for anyone who self-hosts, and that is accepted.

## Consequences

- A tiering module, an unlock card, a key issuer and a pricing page are now P0 work (`docs/superpowers/plans/2026-12-07-p0-launch-wave.md`, stream A).
- The audit's P0 licence-hygiene items (tiles, live-traffic terms, geocoding, vendored three.js, privacy notice) are prerequisites for charging anything (stream C).
- The four stranding exits and the panel order (stream B) must land before the free tier is promoted, because the free tier is the funnel.
- Owner actions outside the repo: create the checkout products (THB and USD), generate the Ed25519 keypair, store the private key in the password manager, decide the open-source stance, and name the refund policy (14 days is the plan's default).
- `docs/PRICING.md`, README and SPEC gain a Tiers section; the footer shows the current tier.
