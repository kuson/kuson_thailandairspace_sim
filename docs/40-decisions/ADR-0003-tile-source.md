---
id: adr-0003-tile-source
title: ADR-0003 — Ground tile source
class: adr
version: 1.0.0
status: accepted
updated: 2026-12-08
owner: kuson
applies_to: [src/basemap.js, src/proceduralTile.js, src/ground.js, index.html]
supersedes: []
superseded_by: []
---

# ADR-0003 — Ground tile source

**Status:** decided in the P0 launch wave (Stream C, task C1) under ADR-0002. The owner can reverse it by shipping a default URL in `src/basemap.js`.

## Context

The app charges money (ADR-0002), so its default ground imagery must allow commercial use at this app's volume. A flying camera requests a few hundred raster tiles per location and keeps requesting as it moves. The app is a static page with no build step and no runtime dependency beyond three.js.

## Options (checked 2026-12-08)

| Source | Finding |
|---|---|
| CARTO Voyager (previous default) | Not usable as a default: the launch audit (§4.5) found the free key is for non-commercial use. |
| `tile.openstreetmap.org` | [Tile Usage Policy](https://operations.osmfoundation.org/policies/tiles/) does not ban paid apps but warns that access may be withdrawn at any point and forbids prefetch and offline use. Not a dependency to sell. |
| [OpenFreeMap](https://openfreemap.org/) | Commercial use allowed with attribution, but it serves vector tiles. Rendering them needs MapLibre or a hand-written decoder, which breaks the no-new-dependency rule. |
| A paid raster provider | Needs an account, a key shipped in a public repository and a running bill. An owner decision, not a code default. |
| Draw the tiles in the browser | No request, no terms, works offline. Less detail: no roads, rivers or built-up areas. |

## Decision

1. **Default: tiles are drawn in the browser** from the bundled terrain grid and province outlines (`src/proceduralTile.js`): sea, land, hill tint, field patches and a graticule for motion cues, province lines. The 3D ground and the minimap use the same function.
2. **Bring your own service:** Settings → World → "Own map tiles" takes an `http(s)` XYZ template (`{z}/{x}/{y}`, optional `{s}`, `{r}`) and a credit line. It is stored in `kuson.basemap.v1`. A tile that fails to load is drawn locally.
3. **Attribution** in the footer follows the active source:
   - built-in: "Basemap drawn from SRTM/GMTED2010 terrain (courtesy of USGS), ETOPO1 (NOAA) and apisit/thailand.json outlines" (terrain baked from AWS Terrain Tiles, whose [attribution list](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) names these);
   - own service: the user's credit line, or the host name and "your provider's terms apply", followed by "Terrain and outlines: USGS, NOAA, apisit/thailand.json" (that data is still drawn, and a failed tile is drawn locally).

## Consequences

- The ground looks plainer than the CARTO build, most visibly at low level over cities.
- No ground-tile request leaves the browser unless the user adds a service. The service must send CORS headers.
- A detailed default can return later as a self-hosted raster pyramid (education tier "offline tiles") or a paid provider.

## Province outlines: licence

`data/provinces.geojson` comes from [apisit/thailand.json](https://github.com/apisit/thailand.json), whose README publishes it under the MIT licence (© 2012 Apisit Toompakdee); the notice is bundled as `data/provinces.LICENSE.txt`. There is no `LICENSE` file, so GitHub's API reports none, which an earlier revision of this ADR wrongly took to mean unlicensed.

One point is still open: the README says the file was converted from an ESRI shapefile (`gi_changwatv7308.shp`) and does not say who published that shapefile or on what terms. If the owner wants a source with a stated chain, [geoBoundaries gbOpen THA ADM1](https://www.geoboundaries.org/api/current/gbOpen/THA/ADM1/) (OpenStreetMap-derived, ODbL 1.0, 77 provinces) is a drop-in candidate: rename `shapeName` to `name`, re-run `test/geo/`, and change the attribution string.
