// test/e2e/licence.test.mjs — Stream A: licence key, tier gates, unlock card.
// The harness's licence kit generates a throwaway Ed25519 keypair per run and
// serves the browser a patched src/licence.js carrying its public key, so the
// committed LICENCE_PUBKEY_HEX stays the placeholder / production key and no
// test hook exists in production code.
import test from "node:test";
import assert from "node:assert/strict";
import { launchSim, waitForSim, dismissStartScreen, pressKey, licenceKit, installLicenceRoute } from "./harness.mjs";

const LS_KEY = "kuson.licence.v1";
const NOW = Date.parse("2026-12-08T12:00:00+07:00");
const GOOD_KEY = licenceKit().issue({ months: 12, now: NOW });                                      // exp 2027-12-08
const EXPIRED_KEY = licenceKit().issue({ months: 1, now: Date.parse("2024-01-01T12:00:00+07:00") }); // exp 2024-02-01

/** Launch on about:blank, install the licence.js route, then open `path`. */
async function launchWithTestPubkey(t, path = "/index.html") {
  const sim = await launchSim({ url: "about:blank" });
  t.after(() => sim.close());
  await installLicenceRoute(sim.page);
  await sim.page.goto(`${sim.baseURL}${path}`, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await waitForSim(sim.page);
  await dismissStartScreen(sim.page);
  return sim;
}

const clickById = (page, id) => page.evaluate((i) => { const el = document.getElementById(i); if (!el) throw new Error(`no #${i}`); el.click(); }, id);
const hidden = (page, id) => page.evaluate((i) => { const el = document.getElementById(i); return !el || el.hasAttribute("hidden"); }, id);
const text = (page, id) => page.evaluate((i) => document.getElementById(i)?.textContent ?? null, id);
const selectValue = (page, id, value) => page.evaluate(([i, v]) => { const s = document.getElementById(i); s.value = v; s.dispatchEvent(new Event("change", { bubbles: true })); return s.value; }, [id, value]);
const state = (page) => page.evaluate((k) => ({
  tier: window.__sim.tier.current,
  refreshUntil: window.__sim.tier.refreshUntil,
  stored: localStorage.getItem(k),
  search: location.search,
  chip: document.getElementById("tierChip")?.textContent,
  fullTourLocked: document.getElementById("tourFullBtn")?.classList.contains("is-locked"),
  badgeShown: getComputedStyle(document.querySelector("#tourFullBtn .badge-full")).display !== "none",
  nvgOption: [...document.getElementById("optTheme").options].find((o) => o.value === "nvg")?.textContent,
  heatDisabled: document.getElementById("optHeatRecord")?.disabled,
  customOption: [...document.getElementById("optFlightSource").options].find((o) => o.value === "custom")?.textContent,
}), LS_KEY);
async function waitUntil(page, fn, arg, { timeout = 10_000 } = {}) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) { if (await page.evaluate(fn, arg)) return true; await new Promise((r) => setTimeout(r, 100)); }
  return false;
}

test("A: ?licence= unlocks, persists, strips the param; a stored key survives reload", { timeout: 300_000 }, async (t) => {
  const sim = await launchWithTestPubkey(t, `/index.html?licence=${GOOD_KEY}&debug=0`);
  const { page } = sim;

  await t.test("1. the tier is full and the URL no longer carries the key", async () => {
    const s = await state(page);
    assert.equal(s.tier, "full");
    assert.equal(s.refreshUntil, "2027-12-08");
    assert.deepEqual(JSON.parse(s.stored), { key: GOOD_KEY });
    assert.equal(s.search, "?debug=0", "licence param stripped, others kept");
    assert.equal(s.chip, "Full · refresh until 2027-12-08");
  });
  await t.test("2. every gate is open: no badge, no ' · Full' suffixes, heat controls enabled", async () => {
    const s = await state(page);
    assert.equal(s.fullTourLocked, false);
    assert.equal(s.badgeShown, false);
    assert.equal(s.nvgOption, "NVG");
    assert.equal(s.customOption, "My receiver (aircraft.json)");
    assert.equal(s.heatDisabled, false);
    assert.equal(await hidden(page, "unlockCard"), true, "no card for a good key");
    assert.equal(await text(page, "flyToToast"), "Key accepted — Full unlocked");
  });
  await t.test("3. PILOT is selectable on the briefing and no card opens", async () => {
    await clickById(page, "playBtn");
    assert.ok(await waitUntil(page, () => !document.getElementById("gameBriefing")?.hasAttribute("hidden")), "briefing opens");
    await page.evaluate(() => document.querySelector('#gameBriefing .gc-tier[data-tier-key="pilot"]').click());
    const active = await page.evaluate(() => document.querySelector("#gameBriefing .gc-tier--active")?.dataset.tierKey);
    assert.equal(active, "pilot");
    assert.equal(await hidden(page, "unlockCard"), true);
    await pressKey(page, "Escape");
    assert.ok(await waitUntil(page, () => document.getElementById("gameBriefing")?.hasAttribute("hidden")), "Esc closes the briefing");
  });
  await t.test("4. reload without the param: the stored key is re-verified and the tier stays full", async () => {
    await page.goto(`${sim.baseURL}/index.html`, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await waitForSim(page);
    await dismissStartScreen(page);
    const s = await state(page);
    assert.equal(s.tier, "full");
    assert.equal(s.chip, "Full · refresh until 2027-12-08");
    assert.equal(await hidden(page, "unlockCard"), true);
  });
});

test("B: free session — locked controls open the card, Esc stays on the briefing, a pasted key unlocks", { timeout: 300_000 }, async (t) => {
  const sim = await launchWithTestPubkey(t);
  const { page } = sim;

  await t.test("1. boots free with badges, suffixes and disabled heat controls", async () => {
    const s = await state(page);
    assert.equal(s.tier, "free");
    assert.equal(s.chip, "Free · Unlock Full");
    assert.equal(s.fullTourLocked, true);
    assert.equal(s.badgeShown, true);
    assert.equal(s.nvgOption, "NVG · Full");
    assert.equal(s.customOption, "My receiver (aircraft.json) · Full");
    assert.equal(s.heatDisabled, true);
    assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById("trafficHeatGateNote")).display !== "none"), true);
  });
  await t.test("2. Full tour click opens the card with its reason and starts nothing", async () => {
    await clickById(page, "tourFullBtn");
    assert.equal(await hidden(page, "unlockCard"), false);
    assert.equal(await text(page, "unlockReason"), "Full country tour is part of Full.");
    assert.equal(await text(page, "unlockTitle"), "Unlock Full");
    assert.equal(await text(page, "unlockPrice"), "฿349 one-time in Thailand · US$9.99 elsewhere");
    assert.equal(await page.evaluate(() => window.__sim.tourGuide.running), false);
    await pressKey(page, "Escape");
    assert.equal(await hidden(page, "unlockCard"), true, "Esc closes the card");
  });
  await t.test("3. a locked theme reverts to Classic and opens the card", async () => {
    const v = await selectValue(page, "optTheme", "nvg");
    assert.equal(v, "classic");
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme ?? "classic"), "classic");
    assert.equal(await hidden(page, "unlockCard"), false);
    assert.equal(await text(page, "unlockReason"), "Daylight, NVG and Amber themes is part of Full.");
    await pressKey(page, "Escape");
  });
  await t.test("4. the receiver feed reverts to Simulated and opens the card", async () => {
    const v = await selectValue(page, "optFlightSource", "custom");
    assert.equal(v, "mock");
    assert.equal(await hidden(page, "unlockCard"), false);
    assert.equal(await text(page, "unlockReason"), "Your own live-traffic feed is part of Full.");
    await pressKey(page, "Escape");
  });
  await t.test("5. K (Realistic) shows the toast and the card, and stays in Easy mode", async () => {
    await pressKey(page, "k");
    assert.equal(await hidden(page, "unlockCard"), false);
    assert.equal(await text(page, "unlockReason"), "Realistic flight model and gamepad is part of Full.");
    assert.equal(await text(page, "flyToToast"), "Realistic mode is in Full");
    assert.match(await text(page, "modeChip"), /EASY MODE/);
    await pressKey(page, "Escape");
  });
  await t.test("6. PILOT tab opens the card; Esc closes it and stays on the briefing with CADET active", async () => {
    await clickById(page, "playBtn");
    assert.ok(await waitUntil(page, () => !document.getElementById("gameBriefing")?.hasAttribute("hidden")), "briefing opens");
    const pilotBadge = await page.evaluate(() => getComputedStyle(document.querySelector('#gameBriefing .gc-tier[data-tier-key="pilot"] .badge-full')).display !== "none");
    assert.equal(pilotBadge, true, "PILOT carries a visible Full badge");
    await page.evaluate(() => document.querySelector('#gameBriefing .gc-tier[data-tier-key="pilot"]').click());
    assert.equal(await hidden(page, "unlockCard"), false);
    assert.equal(await text(page, "unlockReason"), "Sky Guardian PILOT, ACE and the next wave is part of Full.");
    await pressKey(page, "Escape");
    assert.equal(await hidden(page, "unlockCard"), true, "Esc closed the card");
    assert.equal(await hidden(page, "gameBriefing"), false, "…and the briefing is still up (Review Focus 5)");
    assert.equal(await page.evaluate(() => document.querySelector("#gameBriefing .gc-tier--active")?.dataset.tierKey), "cadet");
    await pressKey(page, "2");   // keyboard path is gated the same way
    assert.equal(await hidden(page, "unlockCard"), false);
    await pressKey(page, "Escape");
    await pressKey(page, "Escape");
    assert.ok(await waitUntil(page, () => document.getElementById("gameBriefing")?.hasAttribute("hidden")), "second Esc cancels the briefing");
  });
  await t.test("6b. debrief: Next wave and Next tier carry the badge and open the card while free", async () => {
    // A debrief shown from IDLE with an empty summary is enough to exercise the buttons.
    await page.evaluate(() => window.__sim.game._showDebrief({ contacts: [], total: 0, identified: 0, lost: 0 }, 0));
    assert.equal(await hidden(page, "gameDebrief"), false);
    const badges = await page.evaluate(() => ["gameDebriefNextBtn", "gameDebriefTierBtn"].map((id) => {
      const b = document.getElementById(id);
      return [b.hidden, getComputedStyle(b.querySelector(".badge-full")).display !== "none"];
    }));
    assert.deepEqual(badges, [[false, true], [false, true]], "both buttons visible with a visible Full badge");
    await clickById(page, "gameDebriefNextBtn");
    assert.equal(await hidden(page, "unlockCard"), false, "Next wave is gated while free (ADR-0002 one free wave)");
    assert.equal(await hidden(page, "gameDebrief"), false, "…and the debrief stays up");
    await pressKey(page, "Escape");
    assert.equal(await hidden(page, "unlockCard"), true);
    await clickById(page, "gameDebriefTierBtn");
    assert.equal(await hidden(page, "unlockCard"), false, "Next tier never bypasses the lock");
    await pressKey(page, "Escape");
    await page.evaluate(() => window.__sim.game._hideDebrief());
  });
  await t.test("7. the footer chip opens the card; a pasted key with line breaks activates and persists", async () => {
    await clickById(page, "tierChip");
    assert.equal(await hidden(page, "unlockCard"), false);
    assert.equal(await text(page, "unlockReason"), "", "no reason line from the chip");
    await page.evaluate((k) => { document.getElementById("unlockKey").value = k; }, GOOD_KEY.replace(".", ".\n  "));
    await clickById(page, "unlockActivateBtn");
    assert.ok(await waitUntil(page, () => document.getElementById("unlockStatus")?.textContent === "Key accepted — Full unlocked"), "status line");
    assert.equal(await hidden(page, "unlockBuyRow"), true, "buy buttons gone once unlocked");
    const s = await state(page);
    assert.equal(s.tier, "full");
    assert.equal(JSON.parse(s.stored).key, GOOD_KEY.replace(".", ".\n  "));
    assert.equal(s.chip, "Full · refresh until 2027-12-08");
    assert.equal(s.fullTourLocked, false);
    assert.equal(s.nvgOption, "NVG");
    assert.equal(s.heatDisabled, false);
    await pressKey(page, "Escape");
    assert.equal(await hidden(page, "unlockCard"), true);
  });
  await t.test("8. a bad paste shows the error line and keeps the tier", async () => {
    await page.evaluate(() => { localStorage.clear(); });
    await page.goto(`${sim.baseURL}/index.html`, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await waitForSim(page);
    await dismissStartScreen(page);
    await clickById(page, "tierChip");
    await page.evaluate(() => { document.getElementById("unlockKey").value = "TAS1.not.a-key"; });
    await clickById(page, "unlockActivateBtn");
    assert.ok(await waitUntil(page, () => document.getElementById("unlockStatus")?.textContent === "That key is not valid"), "error line");
    assert.equal(await page.evaluate(() => document.getElementById("unlockStatus").classList.contains("is-error")), true);
    assert.equal((await state(page)).tier, "free");
  });
});

test("C: a bad ?licence= shows the card's error line; an expired key is Full with refresh ended", { timeout: 300_000 }, async (t) => {
  const sim = await launchWithTestPubkey(t, "/index.html?licence=TAS1.bad.bad");
  const { page } = sim;

  await t.test("1. bad URL key → free, param stripped, card up with the error line", async () => {
    const s = await state(page);
    assert.equal(s.tier, "free");
    assert.equal(s.search, "");
    assert.equal(s.stored, null);
    assert.equal(await hidden(page, "unlockCard"), false);
    assert.equal(await text(page, "unlockStatus"), "That key is not valid");
    await pressKey(page, "Escape");
    assert.equal(await hidden(page, "unlockCard"), true);
  });
  await t.test("2. expired key → Full, refresh ended, every gate open", async () => {
    await page.goto(`${sim.baseURL}/index.html?licence=${EXPIRED_KEY}`, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await waitForSim(page);
    await dismissStartScreen(page);
    const s = await state(page);
    assert.equal(s.tier, "full");
    assert.equal(s.refreshUntil, null);
    assert.equal(s.chip, "Full · refresh ended");
    assert.equal(s.fullTourLocked, false);
    assert.equal(await text(page, "flyToToast"), "Key accepted — Full unlocked");
  });
});
