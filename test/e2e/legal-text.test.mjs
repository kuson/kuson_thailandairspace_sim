// test/e2e/legal-text.test.mjs — the dated drone-rules card and the footer a
// paying user relies on.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { launchSim, waitForSim } from "./harness.mjs";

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
