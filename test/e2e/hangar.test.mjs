// The start screen's aircraft, the dock along the bottom, the closed menu, and the common 3D map.
import test from "node:test";
import assert from "node:assert/strict";
import { launchSim, waitForSim, dismissStartScreen, commonMap } from "./harness.mjs";

test("first visit: choose an aircraft, fly with a closed menu, switch in the dock", async () => {
  const sim = await launchSim({ panel: false }), { page } = sim;
  try {
    await waitForSim(page);
    await page.waitForFunction(() => document.querySelector('#startScreen .ss-btn[data-idx="0"]')?.offsetParent, null, { timeout: 60_000 });
    const id = () => page.evaluate(() => __sim.drone.speedPresetId);
    assert.equal(await id(), "1x");
    await page.keyboard.press("ArrowRight");
    assert.equal(await id(), "cessna172");
    assert.match(await page.textContent(".ss-pick"), /Cessna 172/);
    assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById("dock")).visibility), "hidden");
    await dismissStartScreen(page);
    assert.equal(await id(), "cessna172");
    assert.ok(await page.evaluate(() => document.getElementById("panel").classList.contains("collapsed")));
    // nothing along the bottom covers anything else
    const over = await page.evaluate(() => {
      const box = (s) => document.querySelector(s).getBoundingClientRect(), B = { dock: box("#dock"), map: box("#minimap"), foot: box("#footer") };
      const hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
      return [["dock", "map"], ["dock", "foot"], ["map", "foot"]].filter(([a, b]) => hit(B[a], B[b])).join();
    });
    assert.equal(over, "");
    await page.evaluate(() => document.querySelector('#dock .ac-card:nth-child(4)').click());
    assert.equal(await id(), "b777");
    await page.evaluate(() => document.getElementById("panelToggle").click());
    await page.reload({ waitUntil: "domcontentloaded" });
    await waitForSim(page); await dismissStartScreen(page);
    assert.equal(await id(), "b777", "the aircraft is remembered");
    assert.equal(await page.evaluate(() => document.getElementById("panel").classList.contains("collapsed")), false, "so is the open menu");
    await page.waitForFunction(() => document.getElementById("profileNext").textContent.length > 0, null, { timeout: 15_000 });
    assert.deepEqual(sim.consoleErrors.filter((e) => e.startsWith("pageerror")), []);
  } finally { await sim.close(); }
});

test("without the map's data the simulator keeps its own ground", async () => {
  const sim = await launchSim(), { page } = sim;
  try {
    await waitForSim(page); await dismissStartScreen(page);
    await page.waitForFunction(() => __sim.commonMap.state === "missing", null, { timeout: 30_000 });
    assert.ok(await page.evaluate(() => document.getElementById("placesBtn").hidden));
  } finally { await sim.close(); }
});

test("with the map: it opens, lists its cities, and can be switched off and on", { skip: !commonMap && "no kuson_bangkok beside this repository" }, async () => {
  const sim = await launchSim({ map: true }), { page } = sim;
  try {
    await waitForSim(page); await dismissStartScreen(page);
    await page.waitForFunction(() => __sim.commonMap.state === "on", null, { timeout: 90_000 });
    assert.ok(await page.evaluate(() => document.getElementById("hud").classList.contains("minimal")), "a first visit gets the small read-out");
    assert.ok(await page.evaluate(() => document.querySelectorAll("#placesList button").length) >= 10);
    const tap = (id) => page.evaluate((i) => document.getElementById(i).click(), id);
    await tap("optCommonMap");
    assert.equal(await page.evaluate(() => __sim.commonMap.state), "off");
    await tap("optCommonMap");
    await page.waitForFunction(() => __sim.commonMap.state === "on", null, { timeout: 30_000 });
    assert.deepEqual(sim.consoleErrors.filter((e) => e.startsWith("pageerror")), []);
  } finally { await sim.close(); }
});
