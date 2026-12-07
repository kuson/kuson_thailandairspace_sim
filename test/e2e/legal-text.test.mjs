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

test("Strict CAAT holds the drone at the card's 90 m above ground", { timeout: 180_000 }, async (t) => {
  const sim = await launchSim();
  t.after(() => sim.close());
  const { page } = sim;
  await waitForSim(page);
  await dismissStartScreen(page);
  // The physics loop starts only after the start location resolves (and that moves the drone).
  await page.waitForFunction(() => window.__sim.drone._simTime > 0, null, { timeout: 60_000 });

  // Chiang Rai CTR: the catalog's only Class D from the surface. Its centre is also
  // inside a no-fly volume (Strict CAAT would bounce the drone back), so step aside.
  const ctr = catalog.airspaces.find((a) => a.id === "VTCT-CTR");
  const inside = await page.evaluate(async ([lat, lon]) => {
    const { geoToWorld } = await import("/src/coords.js");
    const terrain = await import("/src/terrain.js");
    await terrain.loadTerrain();
    const { drone, simState, layer } = window.__sim;
    simState.setStrictCaat(true);
    drone.setSpeedPreset("1x");
    window.__agl = () => terrain.AGL(drone.position);   // waitForFunction needs a synchronous predicate
    for (const [dLat, dLon] of [[0, 0.1], [0, -0.1], [0.1, 0], [-0.1, 0]]) {
      const w = geoToWorld(lat + dLat, lon + dLon);
      const y = terrain.elevationAt(lat + dLat, lon + dLon) + 300;
      const ids = layer.airspacesAtUnfiltered(w.x, y, w.z).map((a) => a.id);
      if (ids.join() !== "VTCT-CTR") continue;
      drone.teleport(w.x, y, w.z);
      return ids;
    }
    return null;
  }, ctr.center);
  assert.deepEqual(inside, ["VTCT-CTR"]);

  await page.waitForFunction(() => window.__agl() < 150, null, { timeout: 30_000 });
  const agl = await page.evaluate(() => window.__agl());
  assert.ok(Math.abs(agl - 90) < 1, `held at ${agl.toFixed(1)} m above ground`);

  const tooltip = await page.evaluate(() => [...document.querySelectorAll("button")]
    .find((b) => b.title.startsWith("Strict CAAT"))?.title);
  assert.match(tooltip, /90 m above ground|90 m AGL/);
});
