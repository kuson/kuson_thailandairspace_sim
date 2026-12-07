# test/e2e — headless browser smoke tests

Plain `node:test` specs that boot the real app in headless Chromium
(SwiftShader WebGL) with **zero** external network: everything the page
requests is served locally, stubbed, or aborted.

## Run

```sh
node --test test/e2e/*.test.mjs
```

First run downloads the three.js vendor cache (see below), so it is slower;
after that a boot spec takes ~10–20 s.

## Vendor cache (`test/e2e/.cache/` — gitignored)

The app's importmap pins `https://unpkg.com/three@0.170.0/…`. The browser has
no internet in test, so `ensureThreeVendor()` downloads the npm tarball
`three-0.170.0.tgz` from registry.npmjs.org once, extracts it to
`test/e2e/.cache/three/` (pruned to `build/` + `examples/jsm/`), and the
harness fulfills unpkg requests from that copy. The download is atomic
(temp dir + rename), so concurrent test runs don't race. Delete the `.cache/`
dir to force a re-download.

## Playwright resolution

The harness uses the Playwright **library** (not `@playwright/test`), resolved
in this order:

1. `import("playwright")` — if it's on the module path;
2. `$PLAYWRIGHT_LIB` — set this env var to the library's `index.mjs` on other
   machines (e.g. `PLAYWRIGHT_LIB=/path/to/node_modules/playwright/index.mjs`);
3. `/opt/node22/lib/node_modules/playwright/index.mjs` — this container's
   global install.

Chromium binaries must already be installed (`PLAYWRIGHT_BROWSERS_PATH` is
preset in the container). Never run `playwright install` here.

### macOS (outside the container)

The repo stays package-json-free by design, so `import("playwright")` never
resolves on a plain macOS dev machine — only `$PLAYWRIGHT_LIB` or the
container fallback can satisfy it, and the fallback path doesn't exist here.
If Chromium is already cached under `~/Library/Caches/ms-playwright/`
(`chromium-<rev>/INSTALLATION_COMPLETE` present) but the library itself is
missing, install the library only — never `playwright install`, which would
also try to fetch browsers:

```sh
npm install -g playwright
```

Then point `$PLAYWRIGHT_LIB` at the global install for every test run:

```sh
export PLAYWRIGHT_LIB="$(npm root -g)/playwright/index.mjs"
node --test test/e2e/*.test.mjs
```

The installed `playwright` version must bundle the same Chromium **revision**
already sitting in the cache (check
`$(npm root -g)/playwright/node_modules/playwright-core/browsers.json` against
the `chromium-<rev>` directory names in the cache) — otherwise `chromium.launch()`
fails looking for a revision that was never downloaded, and downloading one is
off-limits here. Picking the `playwright` version whose bundled revision
matches the newest cached `chromium-<rev>` directory (the most recently
installed one) is the reliable way to land on a match.

**Known macOS-only flake, fixed in `harness.mjs`:** the app's own render loop
starts `requestAnimationFrame` ticks before the start screen is ever
dismissed. Under headless Chromium's SwiftShader software rendering — worse
on a busy dev machine with several browsers/processes competing for CPU —
that per-frame work can starve Playwright's own rAF-driven "element is
stable" wait for a real pointer `.click()`, timing it out even though the
button never moves. `dismissStartScreen()` now clicks via `page.evaluate()`
instead of a real pointer click, which sidesteps the stability wait entirely
(safe here because `startScreen.js`'s button handler only listens for
`"click"`). This didn't surface in the container, which never runs other
CPU-heavy work alongside the suite.

A shared, heavily-loaded dev machine (`uptime` load average well above core
count — check with concurrent unrelated processes via `ps -Ao pcpu,comm -r`)
can still push a handful of physics/animation-timing waits past their
timeout on any given run; that's genuine system contention, not a suite bug
— rerun once the load drops and confirm before treating it as a regression.

## Writing specs

Import from `./harness.mjs` — specs need no knowledge of servers, routes, or
ports:

```js
import { launchSim, waitForSim, dismissStartScreen, pressKey } from "./harness.mjs";

const sim = await launchSim();          // static server + chromium + routes
await waitForSim(sim.page);             // window.__sim.drone ready (≤60 s)
await dismissStartScreen(sim.page);     // click Explore, wait until hidden
await pressKey(sim.page, "m");          // keydown+keyup on document.body
// assert via sim.page.evaluate(...); console errors are in sim.consoleErrors
await sim.close();                      // always: closes browser AND server
```
