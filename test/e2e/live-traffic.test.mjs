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
    if (/^https?:/.test(url) && !url.startsWith(sim.baseURL)) external.push(url);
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

test("own receiver with extras: photo is credited and third-party markup stays text", { timeout: 180_000 }, async (t) => {
  // Stream A: your own receiver feed is a Full feature, so this session boots unlocked.
  const sim = await launchSim({ tier: "full" });
  t.after(() => sim.close());
  const { page } = sim;
  const json = (body) => (route) => route.fulfill({
    contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body),
  });
  const evil = '<img src=x onerror="window.__pwned=1">';
  await page.route("https://feed.example/aircraft.json", json({ aircraft: [
    { hex: "885123", flight: "THA102", lat: 13.9, lon: 100.6, alt_baro: 3000, gs: 200 },
  ] }));
  await page.route("https://api.adsbdb.com/**", json({ response: { flightroute: {
    airline: { name: evil, iata: "TG" }, origin: { name: evil }, destination: { name: "Phuket" },
  } } }));
  await page.route("https://api.planespotters.net/**", json({ photos: [{
    thumbnail_large: { src: "https://photos.example/a.jpg" }, link: "https://photos.example/p/1", photographer: "Ann",
  }] }));

  await waitForSim(page);
  await dismissStartScreen(page);
  await page.evaluate(() => {
    const set = (id, value) => {
      const el = document.getElementById(id);
      el.value = value;
      el.dispatchEvent(new Event("change", { bubbles: true }));
    };
    set("optFlightSource", "custom");
    set("optFeedUrl", "https://feed.example/aircraft.json");
    document.getElementById("optFlightExtras").click();
    document.getElementById("optLiveFlights").click();
  });
  await page.waitForFunction(() => window.__sim.liveFlights.flights.size === 1, null, { timeout: 60_000 });
  await page.evaluate(() => window.__sim.ui._selectFlight("885123"));
  await page.waitForFunction(() => document.querySelector("#liveFlightsCard .lf-credit a")
    && document.getElementById("liveFlightsCard").textContent.includes("Phuket"), null, { timeout: 30_000 });

  const card = await page.evaluate(() => ({
    credit: document.querySelector("#liveFlightsCard .lf-credit").textContent,
    href: document.querySelector("#liveFlightsCard .lf-credit a").getAttribute("href"),
    pwned: !!window.__pwned,
  }));
  assert.match(card.credit, /Ann.*planespotters\.net/);
  assert.equal(card.href, "https://photos.example/p/1");
  assert.equal(card.pwned, false);
});
