// The pictures on the aircraft cards: node tools/look/cards.mjs  (writes assets/aircraft/*.webp)
import { createServer } from "node:http"; import { readFile, writeFile } from "node:fs/promises"; import { createRequire } from "node:module"; import { extname, join, normalize } from "node:path"; import { fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright"), root = fileURLToPath(new URL("../../", import.meta.url)), T = { ".js": "text/javascript", ".html": "text/html" };
const srv = createServer(async (q, s) => { try { const p = join(root, normalize(new URL(q.url, "http://x").pathname)); s.setHeader("content-type", T[extname(p)] ?? "application/octet-stream"); s.end(await readFile(p)); } catch { s.statusCode = 404; s.end(); } }).listen(0, "127.0.0.1"); await new Promise((r) => srv.once("listening", r));
const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] }), p = await b.newPage(); await p.goto(`http://127.0.0.1:${srv.address().port}/tools/look/aircraft.html`); await p.waitForFunction(() => window.ready);
for (const id of ["mavic3", "cessna172", "learjet35", "b777", "ufo"]) { const u = await p.evaluate((a) => card(a), id), d = Buffer.from(u.split(",")[1], "base64"); await writeFile(join(root, `assets/aircraft/${id}.webp`), d); console.log(id, d.length); }
await b.close(); srv.close();
