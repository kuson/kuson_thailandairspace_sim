// test/e2e/legal-text.test.mjs — the dated drone-rules card and the footer a
// paying user relies on.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { launchSim, waitForSim, dismissStartScreen } from "./harness.mjs";

const catalog = JSON.parse(fs.readFileSync(new URL("../../data/airspaces.json", import.meta.url)));
const DISCLAIMER = "Educational visualization only. Not for flight planning. Data may be approximate or out of date. Consult CAAT and current AIP Thailand.";

test("rules card is dated and sourced; footer names the AIP issue", { timeout: 180_000 }, async (t) => {
  const sim = await launchSim();
  t.after(() => sim.close());
  const { page } = sim;
  await waitForSim(page);
  await page.waitForFunction(() => document.querySelector("#droneRules li"), null, { timeout: 60_000 });

  const card = await page.evaluate(() => {
    const el = document.getElementById("droneRules");
    return {
      text: el.textContent,
      links: [...el.querySelectorAll("a")].map((a) => a.getAttribute("href")),
      unsourced: [...el.querySelectorAll("li")]
        .filter((li) => ![...li.childNodes].some((n) => n.nodeType === Node.COMMENT_NODE && n.data.includes("https://")))
        .map((li) => li.textContent.trim()),
    };
  });
  assert.match(card.text, /Rules as of \d{1,2} \w+ \d{4}/);
  assert.ok(card.links.includes("https://uasportal.caat.or.th"));
  assert.deepEqual(card.unsourced, []);
  assert.doesNotMatch(card.text, /250\s*g/);

  const footer = await page.evaluate(() => document.getElementById("footer").textContent);
  assert.ok(footer.includes(`AIP data: ${catalog.meta.sourceAIRAC}`), footer);
  assert.ok(footer.includes(DISCLAIMER), footer);
});

test("footer privacy link opens the notice", { timeout: 180_000 }, async (t) => {
  const sim = await launchSim();
  t.after(() => sim.close());
  const { page } = sim;
  await waitForSim(page);

  const link = await page.evaluate(() => {
    const a = document.querySelector('#footer a[href="privacy.html"]');
    return a && { pointerEvents: getComputedStyle(a).pointerEvents };
  });
  assert.deepEqual(link, { pointerEvents: "auto" });   // the footer itself ignores the mouse

  const doc = await sim.browser.newPage();
  await doc.goto(`${sim.baseURL}/privacy.html`);
  await doc.waitForFunction(() => document.body.textContent.includes("What leaves your browser"), null, { timeout: 30_000 });
});

test("Strict CAAT holds the drone at the card's 90 m above ground, everywhere", { timeout: 180_000 }, async (t) => {
  const sim = await launchSim();
  t.after(() => sim.close());
  const { page } = sim;
  await waitForSim(page);
  await dismissStartScreen(page);
  // The physics loop starts only after the start location resolves (and that moves the drone).
  await page.waitForFunction(() => window.__sim.drone._simTime > 0, null, { timeout: 60_000 });

  await page.evaluate(async () => {
    const { geoToWorld } = await import("/src/coords.js");
    const terrain = await import("/src/terrain.js");
    await terrain.loadTerrain();
    const { drone, layer } = window.__sim;
    const at = (lat, lon) => ({ ...geoToWorld(lat, lon), y: terrain.elevationAt(lat, lon) + 300 });
    window.__agl = () => terrain.AGL(drone.position);
    window.__inside = (lat, lon) => { const p = at(lat, lon); return layer.airspacesAtUnfiltered(p.x, p.y, p.z).map((a) => a.id); };
    window.__place = (lat, lon) => { const p = at(lat, lon); drone.teleport(p.x, p.y, p.z); };
  });
  // Put the drone 300 m up over a place, let the physics run, return its height above ground.
  const fly = async (spot, { strict, preset }) => {
    const from = await page.evaluate(([[lat, lon], strict, preset]) => {
      window.__sim.simState.setStrictCaat(strict);
      window.__sim.drone.setSpeedPreset(preset);
      window.__place(lat, lon);
      return window.__sim.drone._simTime;
    }, [spot, strict, preset]);
    await page.waitForFunction((t0) => window.__sim.drone._simTime > t0 + 0.5, from, { timeout: 30_000 });
    return page.evaluate(() => window.__agl());
  };

  const bangkok = [13.598, 100.592];                 // Class C zone, where Explore starts
  const openCountry = await page.evaluate(() => [[15.6, 99.6], [16.0, 101.4], [14.9, 99.0], [17.9, 101.9]]
    .find(([lat, lon]) => window.__inside(lat, lon).length === 0));
  assert.deepEqual(await page.evaluate(([lat, lon]) => window.__inside(lat, lon), bangkok), ["VTBD-CTR"]);
  assert.ok(openCountry, "a spot outside every volume");

  for (const spot of [bangkok, openCountry]) {
    const agl = await fly(spot, { strict: true, preset: "1x" });
    assert.ok(Math.abs(agl - 90) < 1, `at ${spot}: held at ${agl.toFixed(1)} m above ground`);
  }
  // Outside controlled airspace the banner is the altitude one, and it must not claim a breach.
  const banner = await page.evaluate(() => document.getElementById("alertBanner").textContent);
  assert.match(banner, /Held at 90 m AGL/);

  // Holding the climb key does not get past it.
  await page.evaluate(() => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "e", code: "KeyE", bubbles: true })));
  const from = await page.evaluate(() => window.__sim.drone._simTime);
  await page.waitForFunction((t0) => window.__sim.drone._simTime > t0 + 1, from, { timeout: 30_000 });
  const climbing = await page.evaluate(() => window.__agl());
  await page.evaluate(() => document.body.dispatchEvent(new KeyboardEvent("keyup", { key: "e", code: "KeyE", bubbles: true })));
  assert.ok(climbing < 91, `climbing: ${climbing.toFixed(1)} m above ground`);

  // Off, or in an aircraft that is not a drone: no cap.
  assert.ok((await fly(bangkok, { strict: false, preset: "1x" })) > 250, "Strict CAAT off");
  assert.ok((await fly(bangkok, { strict: true, preset: "cessna172" })) > 250, "Cessna");

  const tooltip = await page.evaluate(() => [...document.querySelectorAll("button")]
    .find((b) => b.title.startsWith("Strict CAAT"))?.title);
  assert.match(tooltip, /90 m above ground everywhere|90 m AGL everywhere/);
});
