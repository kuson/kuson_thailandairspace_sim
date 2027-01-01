#!/bin/sh
# Collects the simulator and the common 3D map in one folder, ready to publish as a private static page:
#   tools/build-preview.sh OUT chiang-mai pattaya      (Bangkok is always in; kuson_bangkok lies beside this repo)
# A page there may hold 512 files and 256 MB and serves no .bin files, so only some cities fit and binary data goes as text.
set -e
out=${1:?usage: build-preview.sh OUT CITY...}; shift; here=$(cd "$(dirname "$0")/.." && pwd); maprepo=${MAP_REPO:-$here/../kuson_bangkok}
if [ -e "$out" ]; then echo "$out exists already; give a new folder" >&2; exit 1; fi
python3 - "$here" "$maprepo" "$out" "$@" <<'PY'
import base64, json, re, pathlib, shutil, subprocess, sys, tempfile
here, maprepo, out = map(pathlib.Path, sys.argv[1:4]); keep = {"bangkok", *sys.argv[4:]}; out.mkdir(parents=True)
for n in ("index.html", "src", "vendor", "data", "assets", "LICENSE"):
    (shutil.copytree if (here / n).is_dir() else shutil.copy)(here / n, out / n, **({"ignore": shutil.ignore_patterns(".gitkeep", "terrain.bin", "*.geojson")} if (here / n).is_dir() else {}))
def swap(file, a, b):
    f = out / file; s = f.read_text(); assert a in s, (file, a); f.write_text(s.replace(a, b))
with tempfile.TemporaryDirectory() as t:  # the map's own preview, then only what the simulator reads
    m = pathlib.Path(t) / "map"; subprocess.run(["sh", str(maprepo / "tools/city/build-preview.sh"), str(m)], check=True)
    cities = json.loads((m / "data/cities.json").read_text()); gone = {c["id"] for c in cities} - keep
    shutil.copytree(m, out / "common-map", ignore=lambda d, names: [n for n in names if n in gone or n == "three186" or (n == "index.html" and pathlib.Path(d) == m)])
# fewer files: the small roads' packs in larger ones, and only the modules the simulator reaches
packs = {}
for p in sorted((out / "common-map/data/thailand").glob("p_*_*.txt")):
    _, x, y = p.stem.split("_"); packs.setdefault((int(x) >> 1, int(y) >> 1), []).append(p)
for (x, y), ps in packs.items():
    text = "\n".join(p.read_text().rstrip("\n") for p in ps); [p.unlink() for p in ps]; (ps[0].parent / f"p_{x}_{y}.txt").write_text(text + "\n")
swap("common-map/src/world/source.js", "kind === 'r' ? 3 :", "kind === 'r' ? 3 : kind === 't' ? 2 :")
root = (out / "common-map").resolve(); seen = set(); todo = [root / f"src/world/{n}.js" for n in "stage materials furniture solids rain physics network source road-file".split()]
while todo:
    f = todo.pop().resolve()
    if f in seen or not f.exists(): continue
    seen.add(f); todo += [f.parent / q for q in re.findall(r"""["'`](\.[^"'`\s]+\.js)["'`]""", f.read_text())]
for f in [*root.rglob("*.js"), *root.rglob("*.css")]:
    if f.resolve() not in seen: f.unlink()
shutil.rmtree(root / "vendor/anuphan")
(out / "common-map/data/cities.json").write_text(json.dumps([c for c in cities if c["id"] in keep], ensure_ascii=False))
(out / "common-map.json").write_text('{ "base": "./common-map/" }\n')
swap("index.html", "</title>", '</title>\n  <meta name="claude:search" content="A flight simulator over a 3D map of Thailand that shows controlled, restricted and prohibited airspace as light curtains in the sky. Choose a drone, a light aircraft, a jet or a saucer, fly to a city and see what airspace lies ahead. Teal and yellow look. Educational, not for flight planning." />')
(out / "data/terrain.txt").write_text(base64.b64encode((here / "data/terrain.bin").read_bytes()).decode())
swap("src/terrain.js", "./data/terrain.bin", "./data/terrain.txt")
swap("src/terrain.js", "await binRes.arrayBuffer()", "Uint8Array.from(atob(await binRes.text()), (c) => c.charCodeAt(0)).buffer")
for g in (here / "data").glob("*.geojson"):
    shutil.copy(g, out / "data" / f"{g.stem}.json")
    for f in (out / "src").rglob("*.js"):
        s = f.read_text()
        if g.name in s: f.write_text(s.replace(g.name, f"{g.stem}.json"))
files = [p for p in out.rglob("*") if p.is_file()]
print(len(files), "files,", round(sum(p.stat().st_size for p in files) / 1e6, 1), "MB")
PY
