// test/e2e/offline.test.mjs — the app loads nothing from other hosts, and a
// browser that has opened it once opens it again with no network at all
// (what DevTools "Offline" + reload does).
import test from "node:test";
import assert from "node:assert/strict";
import { launchSim, waitForSim, dismissStartScreen } from "./harness.mjs";

const startScreenReady = () => {
  const btn = document.querySelector('#startScreen .ss-btn[data-idx="0"]');
  return !!btn && btn.offsetParent !== null;
};

test("boots with no outside request and reloads offline", { timeout: 240_000 }, async (t) => {
  const sim = await launchSim({ serviceWorkers: "allow" });
  t.after(() => sim.close());
  const { page } = sim;
  const external = [];
  page.context().on("request", (r) => {
    const url = r.url();
    if (/^https?:/.test(url) && !url.startsWith(sim.baseURL)) external.push(url);
  });

  // Reload once so the listener sees a whole boot.
  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForSim(page);
  await page.waitForFunction(startScreenReady, null, { timeout: 60_000 });
  assert.deepEqual(external, []);

  await page.waitForFunction(() => document.documentElement.dataset.offline === "ready", null, { timeout: 60_000 });
  await page.context().setOffline(true);
  sim.consoleErrors.length = 0;
  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForSim(page);
  await dismissStartScreen(page);
  assert.deepEqual(sim.consoleErrors, []);
});
