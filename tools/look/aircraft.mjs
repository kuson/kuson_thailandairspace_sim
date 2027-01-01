// Pictures of the aircraft models: node tools/look/aircraft.mjs OUT id[,id] view[,view] [x,y,z,dist,dx,dy,dz ...close-ups]
import { createServer } from "node:http"; import { readFile, mkdir } from "node:fs/promises"; import { createRequire } from "node:module"; import { extname, join, normalize } from "node:path"; import { fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright"), root = fileURLToPath(new URL("../../", import.meta.url)), T = { ".js": "text/javascript", ".html": "text/html" };
const srv = createServer(async (q, s) => { try { const p = join(root, normalize(new URL(q.url, "http://x").pathname)); s.setHeader("content-type", T[extname(p)] ?? "application/octet-stream"); s.end(await readFile(p)); } catch { s.statusCode = 404; s.end(); } }).listen(0, "127.0.0.1"); await new Promise((r) => srv.once("listening", r));
const [out, ids, views, ...near] = process.argv.slice(2); await mkdir(out, { recursive: true });
const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] }), p = await b.newPage({ viewport: { width: 1280, height: 800 } });
p.on("pageerror", (e) => console.log("ERROR", e.message)); p.on("console", (m) => ["error", "warning"].includes(m.type()) && console.log(m.text().slice(0, 300)));
await p.goto(`http://127.0.0.1:${srv.address().port}/tools/look/aircraft.html?id=${ids.split(",")[0]}`); await p.waitForFunction(() => window.ready, null, { timeout: 60000 }).catch(() => {});
for (const id of ids.split(",")) { let i = null;
  for (const v of views.split(",").filter(Boolean)) { i = await p.evaluate(([a, c]) => look(a, c), [id, v]); await p.screenshot({ path: join(out, `${id}-${v}.png`) }); }
  for (const [k, n] of near.entries()) { const [x, y, z, d, a, c, e] = n.split(",").map(Number); await p.evaluate(([id, o]) => look(id, "near", o), [id, { at: [x, y, z], dist: d, dir: [a, c, e] }]); await p.screenshot({ path: join(out, `${id}-near${k}.png`) }); }
  console.log(id, JSON.stringify(i)); }
await b.close(); srv.close();
