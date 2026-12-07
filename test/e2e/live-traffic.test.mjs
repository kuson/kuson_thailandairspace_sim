// test/e2e/live-traffic.test.mjs — air traffic with the default (simulated)
// feed: nothing leaves the page, and selecting a flight with no known route
// must not hang it.
import test from "node:test";
import assert from "node:assert/strict";
import { launchSim, waitForSim, dismissStartScreen } from "./harness.mjs";

const within = (ms, promise, what) => Promise.race([
  promise,
  new Promise((_, reject) => setTimeout(() => reject(new Error(`timed out: ${what}`)), ms)),
]);

test("simulated traffic stays local and its flight card does not hang", { timeout: 180_000 }, async (t) => {
  const sim = await launchSim();
  t.after(() => sim.close());
  const { page } = sim;
  const external = [];
  page.on("request", (r) => {
    const url = r.url();
    if (/^https?:/.test(url) && !url.startsWith(sim.baseURL) && !url.includes("unpkg.com/three@")) external.push(url);
  });

  await waitForSim(page);
  await dismissStartScreen(page);
  await page.evaluate(() => document.getElementById("optLiveFlights").click());
  await page.waitForFunction(() => window.__sim.liveFlights.flights.size > 0, null, { timeout: 60_000 });

  await within(20_000, page.evaluate(() => {
    const id = window.__sim.liveFlights.flights.keys().next().value;
    window.__sim.ui._selectFlight(id);
    return new Promise((resolve) => setTimeout(resolve, 500));
  }), "page unresponsive after selecting a flight");
  assert.ok(await page.evaluate(() => document.getElementById("liveFlightsCard").classList.contains("show")));
  assert.deepEqual(external, []);
});
