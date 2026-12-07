#!/usr/bin/env python3
"""Build data/airspaces.json from AIP ENR 5.1 + ENR 2.1 airport CTR/TMA tables."""
import json
import math
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ENR51 = ROOT / "scripts" / "data" / "enr51_aip.txt"
if not ENR51.exists():
    ENR51 = Path("/Users/sintusingha/.cursor/projects/Volumes-ExtremeProApple-dev-2026-kuson-thailandairspace-sim/agent-tools/8e77f254-8420-4613-ad3b-eeb692644ffb.txt")
PROVINCES = ROOT / "data" / "provinces.geojson"
OUT = ROOT / "data" / "airspaces.json"

CAT_MAP = {"VTP": "Prohibited", "VTR": "Restricted", "VTD": "Danger"}

# Latitude in DD or DDMM or DDMMSS (with optional decimal seconds) — explicit
# lengths instead of \d{3,8} so the regex can't eat a token-ID prefix like
# "1164" and parse a vertex as "64°15'13"N" (which then fails Thailand bounds).
_LAT_DIGITS = r"(?:\d{6}(?:\.\d+)?|\d{4}(?:\.\d+)?|\d{2,3}(?:\.\d+)?)"
_LON_DIGITS = r"(?:\d{7}(?:\.\d+)?|\d{5}(?:\.\d+)?|\d{3,4}(?:\.\d+)?)"

COORD_PAIR_RE = re.compile(
    rf"(?<![0-9])({_LAT_DIGITS})([NS])"
    r"(?:TAIRSPACE[^0-9]*(?:\d+\s*)?|\s+)?"
    rf"({_LON_DIGITS})([EW])(?:TAIRSPACE|TNAVAID|[^\d]|$)",
    re.I,
)

# AIP HTML dump glues an internal numeric token-ID (e.g. ";1164") directly
# in front of the real lat value. Strip the prefix explicitly, and allow
# decimal seconds (151305.60N, not just 151305N).
ARC_VERTEX_RE = re.compile(
    r"TAIRSPACE_VERTEX;VAL_RADIUS_ARC;\d{3,5}"
    r"(\d{6}(?:\.\d+)?)([NS])\s+(\d{7}(?:\.\d+)?)([EW])",
    re.I,
)

TACAN_COORD_RE = re.compile(
    r"TACAN.*?\((\d{3,8}(?:\.\d+)?)([NS])"
    r"(?:TAIRSPACE[^0-9]*(?:\d+\s*)?|TNAVAID[^0-9]*(?:\d+\s*)?|\s+)?"
    r"(\d{4,9}(?:\.\d+)?)([EW])(?:TAIRSPACE|TNAVAID|[^\d]|$)",
    re.I | re.S,
)

PAREN_COORD_RE = re.compile(
    r"\((\d{3,8}(?:\.\d+)?)([NS])"
    r"(?:TAIRSPACE[^0-9]*(?:\d+\s*)?|TNAVAID[^0-9]*(?:\d+\s*)?|\s+)?"
    r"(\d{4,9}(?:\.\d+)?)([EW])(?:TAIRSPACE|TNAVAID|[^\d]|$)",
    re.I,
)

# An arc leg between two listed vertices. All four AIP phrasings resolve here:
#   "then clockwise along 45<tok>NM<tok> arc<tok> radius centred on BKK … (…) to"
#   "then counter clockwise along 45 NM arc radius centred on BKK … (…) to"
#   "then follow the arc 30 NM counter clockwise from PSL … (…) to"
#   "then follow the arc 30 NM clockwise from\n\nPUTT … (…) to"
#   "then follow the arc 10 NM counter clockwise from CHM … (…)"   ← no "to"
# "arc" is matched without word boundaries on purpose: the HTML dump glues
# token-IDs on ("arcTAIRSPACE_VERTEX;…"), which kills \barc\b, and the token
# names themselves ("VAL_RADIUS_ARC") sit inside the same directive anyway.
# The navaid coordinate lives in parentheses and must be masked out before the
# vertex scan runs, or the VOR/DME centre lands in the polygon as a vertex.
ARC_DIRECTIVE_RE = re.compile(
    r"\bthen\b(?:(?!\bthen\b).){0,400}?arc(?:(?!\bthen\b).){0,400}?"
    r"\((\d{4,8}(?:\.\d+)?)\s*([NS])(?:[A-Z][A-Z_;0-9]*)?\s*"
    r"(\d{5,9}(?:\.\d+)?)\s*([EW])(?:[A-Z][A-Z_;0-9]*)?\)(?:\s*to\b)?",
    re.I | re.S,
)

# Most blocks put the direction word before the centre ("…30 NM clockwise from
# PSL … (…) to"), but VTD61 puts it after ("…arc 25 NM from STN … (…) counter
# clockwise to"), so the tail has to be inspected too.
ARC_TAIL_CHARS = 48
DIRECTION_RE = re.compile(r"counter[\s-]*clockwise", re.I)

# Same "real value sits before NM-or-token" trick parse_circle() uses.
ARC_RADIUS_RE = re.compile(r"(\d+(?:\.\d+)?)(?=\s*(?:NM\b|TAIRSPACE))", re.I)

NM_TO_KM = 1.852
KM_PER_DEG_LAT = 110.574
# One sample every 5° of sweep: at the widest arc in the catalog (45 NM) the
# chord sags ~80 m off the true arc, far below the AIP's own vertex precision.
ARC_STEP_DEG = 5.0
# An arc leg is only trusted when both bracketing vertices actually sit on the
# stated circle. Published endpoints run up to ~7% off nominal (VTD63-2), so the
# gate is loose — it exists to reject legs whose bracketing vertex belongs to a
# different area (VTD64's South-Area preamble bleeds a 108 NM "endpoint" in).
ARC_ENDPOINT_TOLERANCE = 0.20
# Douglas–Peucker tolerance for the province-derived border traverse.
BORDER_SIMPLIFY_KM = 1.0

CAMBODIA_FACING_PROVINCES = (
    "Trat", "Chanthaburi", "Sa Kaeo", "Buri Ram",
    "Surin", "Si Sa Ket", "Ubon Ratchathani",
)


def km_per_deg_lon(lat):
    return 111.320 * math.cos(math.radians(lat))


def local_km(origin, pt):
    """(east, north) km of pt relative to origin on a tangent plane at origin."""
    return (
        (pt[1] - origin[1]) * km_per_deg_lon((origin[0] + pt[0]) / 2.0),
        (pt[0] - origin[0]) * KM_PER_DEG_LAT,
    )


def dist_km(a, b):
    east, north = local_km(a, b)
    return math.hypot(east, north)


def bearing_deg(center, pt):
    east, north = local_km(center, pt)
    return math.degrees(math.atan2(east, north)) % 360.0


def destination(center, bearing, radius_km):
    north = radius_km * math.cos(math.radians(bearing))
    east = radius_km * math.sin(math.radians(bearing))
    lat = center[0] + north / KM_PER_DEG_LAT
    lon = center[1] + east / km_per_deg_lon((center[0] + lat) / 2.0)
    return [round(lat, 6), round(lon, 6)]


def sample_arc(center, radius_nm, start_pt, end_pt, ccw):
    """Interior points of the arc leg from start_pt to end_pt around center.

    Endpoints are omitted — the AIP's own listed vertices stay authoritative.
    They sit 0–2 NM off the nominal radius, so the sweep is walked at a radius
    interpolated between the two measured endpoint distances rather than at the
    nominal one: sampling a perfect `radius_nm` circle leaves the last sample
    short of the published vertex and spikes the ring back on itself (VTD63-2
    self-intersected that way). `radius_nm` is kept only to sanity-check the
    leg; the drawn geometry is anchored on the published vertices.
    """
    r0 = dist_km(center, start_pt)
    r1 = dist_km(center, end_pt)
    b0 = bearing_deg(center, start_pt)
    b1 = bearing_deg(center, end_pt)
    sweep = (b0 - b1) % 360.0 if ccw else (b1 - b0) % 360.0
    flipped = False
    if sweep > 180.0:
        # VTD58 is the one AIP block whose direction word points the long way
        # round (341.8° instead of 18.2°); the major arc there would cross the
        # area's own western boundary. Take the minor arc and record it.
        ccw = not ccw
        sweep = 360.0 - sweep
        flipped = True
    steps = max(3, int(math.ceil(sweep / ARC_STEP_DEG)))
    pts = []
    for i in range(1, steps):
        t = i / steps
        b = (b0 - sweep * t) % 360.0 if ccw else (b0 + sweep * t) % 360.0
        pts.append(destination(center, b, r0 + (r1 - r0) * t))
    return pts, flipped


def find_arc_directives(block):
    """Ordered arc legs in a block: span in the source text + arc geometry."""
    out = []
    for m in ARC_DIRECTIVE_RE.finditer(block):
        body = block[m.start():m.end()]
        radius = ARC_RADIUS_RE.search(body)
        lat = parse_coord_value(m.group(1), m.group(2))
        lon = parse_coord_value(m.group(3), m.group(4))
        if not radius or not thailand_ok(lat, lon):
            continue
        tail = block[m.end():m.end() + ARC_TAIL_CHARS]
        out.append({
            "span": (m.start(), m.end()),
            "radiusNM": float(radius.group(1)),
            "center": [lat, lon],
            "ccw": bool(DIRECTION_RE.search(body) or DIRECTION_RE.search(tail)),
        })
    return out


def rdp_simplify(pts, tolerance_km):
    """Douglas–Peucker on a [lat, lon] polyline, tolerance in km.

    Projected with one fixed lon scale taken at the polyline's mean latitude —
    local_km()'s per-point cos(lat) is fine for a single distance but is not an
    affine map, so over the 600 km border traverse it bends straight lines and
    the tolerance stops meaning km.
    """
    if len(pts) < 3:
        return list(pts)
    kx = km_per_deg_lon(sum(p[0] for p in pts) / len(pts))
    xy = [(p[1] * kx, p[0] * KM_PER_DEG_LAT) for p in pts]
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        i, j = stack.pop()
        if j <= i + 1:
            continue
        x1, y1 = xy[i]
        x2, y2 = xy[j]
        dx, dy = x2 - x1, y2 - y1
        span = math.hypot(dx, dy)
        worst, worst_i = -1.0, -1
        for k in range(i + 1, j):
            x0, y0 = xy[k]
            if span:
                d = abs(dy * x0 - dx * y0 + x2 * y1 - y2 * x1) / span
            else:
                d = math.hypot(x0 - x1, y0 - y1)
            if d > worst:
                worst, worst_i = d, k
        if worst > tolerance_km:
            keep[worst_i] = True
            stack.append((i, worst_i))
            stack.append((worst_i, j))
    return [p for p, k in zip(pts, keep) if k]


_BORDER_CACHE = {}


def thai_cambodian_border():
    """Ordered [lat, lon] polyline of Thailand's south-eastern national outline.

    Derived from data/provinces.geojson — no external data. The province rings
    are topologically clean (every internal boundary edge appears in exactly
    two provinces), so an edge carried by only one province is on the national
    outline. Collecting those edges for the seven Cambodia-facing provinces and
    chaining them yields one open polyline running from the Rayong/Chanthaburi
    coast, east along the Gulf shore to Hat Lek, then north-east along the
    Thai-Cambodian land border to the Laos tripoint.
    """
    if "chain" in _BORDER_CACHE:
        return _BORDER_CACHE["chain"]
    if not PROVINCES.exists():
        _BORDER_CACHE["chain"] = []
        return []

    features = json.loads(PROVINCES.read_text(encoding="utf-8"))["features"]

    def rings(feature):
        geom = feature["geometry"]
        if geom["type"] == "Polygon":
            return geom["coordinates"]
        return [ring for poly in geom["coordinates"] for ring in poly]

    def vkey(pt):
        return (round(pt[0], 6), round(pt[1], 6))

    shared = {}
    for feature in features:
        for ring in rings(feature):
            for a, b in zip(ring, ring[1:]):
                ka, kb = vkey(a), vkey(b)
                if ka == kb:
                    continue
                edge = (ka, kb) if ka < kb else (kb, ka)
                shared[edge] = shared.get(edge, 0) + 1

    adjacency = {}
    for feature in features:
        if feature["properties"].get("name") not in CAMBODIA_FACING_PROVINCES:
            continue
        for ring in rings(feature):
            for a, b in zip(ring, ring[1:]):
                ka, kb = vkey(a), vkey(b)
                if ka == kb:
                    continue
                edge = (ka, kb) if ka < kb else (kb, ka)
                if shared.get(edge) != 1:
                    continue
                adjacency.setdefault(ka, set()).add(kb)
                adjacency.setdefault(kb, set()).add(ka)

    def walk(start):
        path = [start]
        used = set()
        cur = start
        while True:
            nxt = sorted(n for n in adjacency[cur]
                         if (min(cur, n), max(cur, n)) not in used)
            if not nxt:
                return path
            n = nxt[0]
            used.add((min(cur, n), max(cur, n)))
            path.append(n)
            cur = n

    # Degree-1 nodes are the two loose ends of the mainland outline; the closed
    # rings left over are Trat's offshore islands (Ko Chang, Ko Kut).
    ends = sorted(k for k, v in adjacency.items() if len(v) == 1)
    chain = []
    for end in ends:
        candidate = walk(end)
        if len(candidate) > len(chain):
            chain = candidate
    result = [[lat, lon] for lon, lat in chain]
    _BORDER_CACHE["chain"] = result
    return result


def border_path_between(start, end):
    """Interior border vertices from start to end, simplified, ordered."""
    chain = thai_cambodian_border()
    if len(chain) < 2:
        return []
    i = min(range(len(chain)), key=lambda k: dist_km(chain[k], start))
    j = min(range(len(chain)), key=lambda k: dist_km(chain[k], end))
    if i == j:
        return []
    segment = chain[i:j + 1] if i < j else chain[j:i + 1][::-1]
    simplified = rdp_simplify(segment, BORDER_SIMPLIFY_KM)
    return simplified[1:-1]


def parse_coord_value(raw, hemi):
    """Parse AIP lat/lon (DDMMSS.ss, DDMM.mm, or DDMM) to decimal degrees."""
    s = re.sub(r"[^0-9.]", "", str(raw))
    if not s:
        return None
    hemi = (hemi or "").upper()
    is_lon = hemi in "EW"

    if "." in s:
        intpart, frac = s.split(".", 1)
        sec_thresh = 7 if is_lon else 6
        if len(intpart) >= sec_thresh:
            if is_lon:
                d, m, sec = int(intpart[:3]), int(intpart[3:5]), float(intpart[5:] + "." + frac)
            else:
                d, m, sec = int(intpart[:2]), int(intpart[2:4]), float(intpart[4:] + "." + frac)
            v = d + m / 60.0 + sec / 3600.0
        else:
            if is_lon:
                if len(intpart) >= 5:
                    d = int(intpart[:3])
                    m = float(intpart[3:] + "." + frac)
                elif len(intpart) >= 3:
                    d = int(intpart[:3])
                    m = float(intpart[3:] + "." + frac) if len(intpart) > 3 else float(frac)
                else:
                    d, m = int(intpart), float(frac)
            else:
                if len(intpart) >= 4:
                    d = int(intpart[:2])
                    m = float(intpart[2:] + "." + frac)
                elif len(intpart) >= 2:
                    d = int(intpart[:2])
                    m = float(intpart[2:] + "." + frac) if len(intpart) > 2 else float(frac)
                else:
                    d, m = int(intpart), float(frac)
            v = d + m / 60.0
    else:
        if is_lon:
            if len(s) >= 7:
                d, m, sec = int(s[:3]), int(s[3:5]), float(s[5:])
            elif len(s) == 5:
                d, m, sec = int(s[:3]), int(s[3:5]), 0.0
            elif len(s) == 4:
                d, m, sec = int(s[:3]), int(s[3]), 0.0
            else:
                return None
        else:
            if len(s) >= 6:
                d, m, sec = int(s[:2]), int(s[2:4]), float(s[4:])
            elif len(s) == 4:
                d, m, sec = int(s[:2]), int(s[2:4]), 0.0
            else:
                return None
        v = d + m / 60.0 + sec / 3600.0

    if hemi in "SW":
        v = -v
    return round(v, 6)


def extract_coord_hits(text):
    """Vertices in source order, as (start, end, [lat, lon]).

    ARC_VERTEX_RE outranks COORD_PAIR_RE on overlap so token-prefixed vertices
    ("TAIRSPACE_VERTEX;VAL_RADIUS_ARC;1164151305.60N …") are stripped of the
    token-ID rather than having the prefix eaten into the digit run — but the
    two regexes are merged by position, not run one after the other, so a block
    that mixes both forms keeps its published vertex order.
    """
    hits = []
    for rank, regex in enumerate((ARC_VERTEX_RE, COORD_PAIR_RE)):
        for m in regex.finditer(text):
            lat = parse_coord_value(m.group(1), m.group(2))
            lon = parse_coord_value(m.group(3), m.group(4))
            if not thailand_ok(lat, lon):
                continue
            hits.append((m.start(), rank, m.end(), lat, lon))
    hits.sort()

    out = []
    seen = set()
    last_end = -1
    for start, _rank, end, lat, lon in hits:
        if start < last_end:
            continue
        last_end = end
        key = (round(lat, 5), round(lon, 5))
        if key in seen:
            continue
        seen.add(key)
        out.append((start, end, [lat, lon]))
    return out


def extract_coord_pairs(text):
    return [p for _s, _e, p in extract_coord_hits(text)]


def parse_vertices(block):
    """Ordered polygon vertices plus the notes describing how they were built.

    Arc legs ("then clockwise along the 45 NM arc …") and the one border
    traverse ("then westward along the Thai-Cambodian border …") used to be
    dropped, leaving a straight chord across the real boundary. Both are now
    materialised as sampled points.
    """
    arcs = find_arc_directives(block)
    masked = block
    for arc in arcs:
        start, end = arc["span"]
        masked = masked[:start] + ("\x00" * (end - start)) + masked[end:]

    hits = extract_coord_hits(masked)
    if len(hits) < 2:
        return None

    notes = []

    def on_circle(arc, pt):
        nominal = arc["radiusNM"] * NM_TO_KM
        return abs(dist_km(arc["center"], pt) - nominal) <= nominal * ARC_ENDPOINT_TOLERANCE

    def leg(arc, from_pt, to_pt):
        if not (on_circle(arc, from_pt) and on_circle(arc, to_pt)):
            return []
        samples, flipped = sample_arc(
            arc["center"], arc["radiusNM"], from_pt, to_pt, arc["ccw"]
        )
        notes.append(
            f"{arc['radiusNM']:g} NM arc segment sampled from its AIP centre"
            + (" (minor arc — the AIP direction word points the long way round)"
               if flipped else "")
            + "."
        )
        return samples

    pts = [hits[0][2]]
    for (_prev_start, prev_end, prev_pt), (start, _end, pt) in zip(hits, hits[1:]):
        for arc in arcs:
            a_start, a_end = arc["span"]
            if prev_end <= a_start and a_end <= start:
                pts.extend(leg(arc, prev_pt, pt))
                break
        pts.append(pt)

    if len(pts) > 1 and pts[0] == pts[-1]:
        pts.pop()
    if len(pts) < 3:
        return None

    # A trailing arc ("… then counter clockwise along the 45 NM arc to
    # <first vertex>") has no vertex after it: extract_coord_hits already
    # dropped the repeated target as a duplicate. Close the ring on it.
    last_end = hits[-1][1]
    for arc in arcs:
        if arc["span"][0] >= last_end:
            pts.extend(leg(arc, pts[-1], pts[0]))
            break

    if re.search(r"Thai[-\s]?Cambodian border", block, re.I):
        traverse = border_path_between(pts[-1], pts[0])
        if traverse:
            pts.extend(traverse)
            notes.append(
                "Closing leg follows the Thai-Cambodian border, traced from the "
                "outer edge of the Cambodia-facing provinces in provinces.geojson "
                f"and simplified to ~{BORDER_SIMPLIFY_KM:g} km."
            )
        else:
            notes.append("Thai-Cambodian border leg closed by a straight line.")

    if re.search(r"Thai[-\s]?Laotian border|follow the boundary|coast line", block, re.I):
        notes.append("Remaining boundary/coast legs closed by straight lines — approximate.")

    return pts, notes


# The eAIP publishes one "<upper> / <lower>" cell per volume. Every form the
# 2025-08-07 dump produces is that same cell with internal token-IDs glued in
# at up to three points:
#   "FLTAIRSPACE_VOLUME;UOM_DIST_VER_UPPER;124 240TAIRSPACE_VOLUME;VAL_…;124 / GNDTAIRSPACE_VOLUME;VAL_…;124"
#   "ALT 7 000TAIRSPACE_VOLUME;VAL_…;136 ftTAIRSPACE_VOLUME;UOM_…;136FT / GNDTAIRSPACE_VOLUME;VAL_…;136"
#   "ALT 6 000 ftFT / GND"                                (7 of 87 arrive clean)
# Deleting the tokens collapses all three to the clean cell, so one regex
# covers the lot. The deletion stays local to this parser on purpose — the
# geometry regexes above deliberately match *through* the same glue.
VERT_TOKEN_RE = re.compile(r"T(?:AIRSPACE|NAVAID)[A-Z_]*;[A-Z_]+;\d+")
_LEVEL = r"(?:UNL|GND|SFC|FL\s*\d+|ALT\s*\d[\d\s]*\s*ft\s*[A-Z]*)"
# Anchored to the whole line: an unanchored search picks prose out of the
# Remarks column ("Training aircraft at FL200 and above will be authorized…"
# gave VTD41 a 20 000 ft ceiling against a published UNL).
VERT_LIMIT_RE = re.compile(rf"^\s*({_LEVEL})\s*/\s*({_LEVEL})\s*$", re.I | re.M)
# "Unlimited" is drawn at the catalog's ceiling rather than at infinity.
UNLIMITED_FT = 60000


def parse_level(token):
    """One side of a vertical-limits cell → feet."""
    token = token.strip()
    if re.match(r"UNL", token, re.I):
        return UNLIMITED_FT
    if re.match(r"(?:GND|SFC)", token, re.I):
        return 0
    fl = re.match(r"FL\s*(\d+)", token, re.I)
    if fl:
        return int(fl.group(1)) * 100
    alt = re.match(r"ALT\s*([\d\s]+?)\s*ft", token, re.I)
    return int(re.sub(r"\s", "", alt.group(1)))


def vertical_rows(text):
    """[(lowerFt, upperFt)] for every vertical-limits cell in `text`, in order."""
    return [
        (parse_level(lower), parse_level(upper))
        for upper, lower in VERT_LIMIT_RE.findall(VERT_TOKEN_RE.sub("", text))
    ]


def parse_upper_lower(block):
    """Envelope of every vertical-limits cell in `block`.

    Five areas publish two stacked strata under one designator — VTD50 SONGKHLA
    is GND–6 000 ft for the RTN and 8 000 ft–UNL for the RTAF. The catalog
    carries one volume per area, so the strata merge into their envelope: the
    gap between them is not representable, and erring inward would draw a
    volume smaller than the published hazard.
    """
    rows = vertical_rows(block)
    if not rows:
        return 0, UNLIMITED_FT
    return min(r[0] for r in rows), max(r[1] for r in rows)


def vertical_note(block):
    """Description note naming the strata that were merged, or '' for one row."""
    rows = vertical_rows(block)
    if len(rows) < 2:
        return ""
    strata = ", ".join(f"{lo}–{up} ft" for lo, up in rows)
    return f"{len(rows)} published vertical strata ({strata}) merged into one volume."


def thailand_ok(lat, lon):
    return lat is not None and lon is not None and 5.0 <= lat <= 21.0 and 97.0 <= lon <= 106.0


def parse_circle(block):
    # Only treat the block as a circle if "Circle" / "semi-circle" appears.
    # Use a leading word-boundary only — the trailing side often runs straight
    # into a token-ID like "CircleTAIRSPACE_VERTEX;…", so a trailing \b would
    # miss every mangled block.
    if not re.search(r"\b(?:Circle|semi-circle)", block, re.I):
        return None

    # The AIP HTML dump produces strings like:
    #   "Circle of 50 NM radius centred on point KRT TACAN …"          (clean)
    #   "CircleTAIRSPACE_VERTEX;CODE_TYPE;461 of 3TAIRSPACE_VERTEX;VAL_RADIUS_ARC;461 NM …"
    #     ↑ real radius is 3, NOT 461 (which is an internal token-ID)
    #   "A semi-circle 14TAIRSPACE_VERTEX;VAL_RADIUS_ARC;308 NM …"
    #     ↑ real radius is 14
    #
    # In every form, the real radius sits right after "of " or "semi-circle ",
    # and is followed by either " NM" (clean) or "TAIRSPACE" (mangled).
    r_m = re.search(
        r"\bof\s+(\d+(?:\.\d+)?)(?=\s*(?:NM\b|TAIRSPACE))",
        block, re.I,
    )
    if not r_m:
        r_m = re.search(
            r"semi-circle\s+(\d+(?:\.\d+)?)(?=\s*(?:NM\b|TAIRSPACE))",
            block, re.I,
        )
    if not r_m:
        r_m = re.search(r"(\d+(?:\.\d+)?)\s*NM\s+radius", block, re.I)
    if not r_m:
        return None

    center_m = re.search(
        r"(?:centred on point|GEO_LAT_ARC)[^\n]*\n+\s*(\d{3,8}(?:\.\d+)?)([NS])"
        r"(?:TAIRSPACE[^0-9]*(?:\d+\s*)?|\s+)?"
        r"(\d{4,9}(?:\.\d+)?)([EW])(?:TAIRSPACE|TNAVAID|[^\d]|$)",
        block,
        re.I | re.S,
    )
    if not center_m:
        center_m = re.search(
            r"centred on point.*?(\d{3,8}(?:\.\d+)?)([NS])"
            r"(?:TAIRSPACE[^0-9]*(?:\d+\s*)?|\s+)?"
            r"(\d{4,9}(?:\.\d+)?)([EW])(?:TAIRSPACE|TNAVAID|[^\d]|$)",
            block,
            re.I | re.S,
        )
    if not center_m:
        center_m = TACAN_COORD_RE.search(block)
    if not center_m:
        center_m = PAREN_COORD_RE.search(block)
    if not center_m:
        center_m = re.search(
            r"VOR/DME.*?\((\d{3,8}(?:\.\d+)?)\s*([NS])"
            r"(?:TAIRSPACE[^0-9]*(?:\d+\s*)?|\s+)?"
            r"(\d{4,9}(?:\.\d+)?)\s*([EW])\)",
            block,
            re.I | re.S,
        )
    if not center_m:
        after = re.search(
            r"centred on point\s*\n?\s*(\d{3,8}(?:\.\d+)?)\s*([NS])\s+(\d{4,9}(?:\.\d+)?)\s*([EW])",
            block,
            re.I,
        )
        if after:
            center_m = after
    if not center_m:
        pairs = extract_coord_pairs(block)
        if pairs:
            return float(r_m.group(1)), pairs[0]
        return None

    lat = parse_coord_value(center_m.group(1), center_m.group(2))
    lon = parse_coord_value(center_m.group(3), center_m.group(4))
    if not thailand_ok(lat, lon):
        return None
    return float(r_m.group(1)), [lat, lon]


def parse_tacan_training_circle(block):
    m = re.search(
        r"(\d+(?:\.\d+)?)\s*NM\s+arc\s+from\s+\w+\s+TACAN",
        block,
        re.I,
    )
    tacan = TACAN_COORD_RE.search(block)
    if m and tacan:
        lat = parse_coord_value(tacan.group(1), tacan.group(2))
        lon = parse_coord_value(tacan.group(3), tacan.group(4))
        if thailand_ok(lat, lon):
            return float(m.group(1)), [lat, lon]

    m = re.search(
        r"(\d+(?:\.\d+)?)\s*NM.*?TACAN.*?\((\d{3,8}(?:\.\d+)?)\s*([NS])"
        r"(?:TAIRSPACE[^0-9]*(?:\d+\s*)?|\s+)?"
        r"(\d{4,9}(?:\.\d+)?)\s*([EW])\)",
        block,
        re.I | re.S,
    )
    if not m:
        m = re.search(
            r"arc\s+(\d+(?:\.\d+)?)\s*NM.*?(\d{3,8}(?:\.\d+)?)\s*([NS])"
            r"(?:TAIRSPACE[^0-9]*(?:\d+\s*)?|\s+)?"
            r"(\d{4,9}(?:\.\d+)?)\s*([EW])",
            block,
            re.I | re.S,
        )
    if not m:
        return None
    lat = parse_coord_value(m.group(2), m.group(3))
    lon = parse_coord_value(m.group(4), m.group(5))
    if not thailand_ok(lat, lon):
        return None
    return float(m.group(1)), [lat, lon]


def parse_name(chunk, prefix, code_num):
    m = re.search(
        rf"{prefix}{re.escape(code_num)}(?:TAIRSPACE[^A-Za-z]*)?(?:\d+\s+)?([A-Z0-9][A-Z0-9 ,\-/().]+?)(?:TAIRSPACE|Area\b|Circle|Type of restriction)",
        chunk,
        re.I | re.S,
    )
    if m:
        return re.sub(r"\s+", " ", m.group(1)).strip()[:80]
    m2 = re.search(rf"{prefix}{re.escape(code_num)}\s+([A-Z][A-Z0-9 ,\-/().]+)", chunk)
    if m2:
        return re.sub(r"\s+", " ", m2.group(1)).strip()[:80]
    return f"{prefix}{code_num}"


def restriction_hint(block):
    m = re.search(r"Type of restriction\s*:\s*([^\n]+)", block, re.I)
    if m:
        return m.group(1).strip()
    return ""


def describe(cat, name, restriction, notes=()):
    """Sentence-join the description parts, skipping the empty ones.

    Call sites used to interpolate `{note} {restriction}.` directly, which left
    a stray " . " whenever the block had no "Type of restriction" line — and an
    area with two arc legs repeated the same note verbatim.
    """
    parts = [f"{cat} area {name}."]
    for note in dict.fromkeys(n.strip() for n in notes if n and n.strip()):
        parts.append(note)
    if restriction:
        parts.append(f"{restriction.rstrip('.')}.")
    parts.append("Verify against current AIP before flight.")
    return " ".join(parts)


def make_volume(vol_id, name, cat, lower, upper, shape, restriction, **extra):
    desc = describe(cat, name, restriction)
    base = {
        "id": vol_id,
        "name": name,
        "shortName": vol_id,
        "category": cat,
        "class": cat[0],
        "lowerFt": lower,
        "upperFt": upper,
        "lowerRef": "GND",
        "upperRef": "AMSL",
        "shape": shape,
        "approximate": True,
        "source": "AIP ENR 5.1 (2025-08-07 AIRAC) — parsed",
        "description": desc,
    }
    base.update(extra)
    return base


def parse_area_block(vol_id, name, cat, block, body=None, limits=None):
    """Build one volume. `block` carries the shared metadata (restriction type)
    that lives in the chunk preamble; `body`, when given, is the slice that
    holds *this* area's own geometry; `limits` is the slice that holds the
    vertical-limits cell governing this area (see split_areas).

    `block` and `body` differ because split_areas() prepends the preamble to
    every area — but VTD64's preamble is a complete South-Area definition
    (vertices and a 30 NM UDN arc), which otherwise bleeds into the unrelated
    Nakhon Phanom sub-areas that follow it. Geometry is read from `body` first
    and only falls back to the whole block when the body defines none.
    """
    lower, upper = parse_upper_lower(block if limits is None else limits)
    limit_note = vertical_note(block if limits is None else limits)
    restriction = restriction_hint(block)
    if body is None:
        body = block
    elif not (parse_circle(body) or parse_vertices(body) or parse_tacan_training_circle(body)):
        body = block

    circle = parse_circle(body)
    if circle:
        radius, center = circle
        notes = [limit_note]
        if re.search(r"semi-circle", block, re.I):
            notes.append("Semi-circle approximated as full circle.")
        return make_volume(
            vol_id,
            name,
            cat,
            lower,
            upper,
            "circle",
            restriction,
            center=center,
            radiusNM=radius,
            description=describe(cat, name, restriction, notes),
        )

    parsed = parse_vertices(body)
    if parsed:
        pts, notes = parsed
        notes = [limit_note] + notes
        return make_volume(
            vol_id,
            name,
            cat,
            lower,
            upper,
            "polygon",
            restriction,
            points=pts,
            description=describe(cat, name, restriction, notes),
        )

    tacan = parse_tacan_training_circle(body)
    if tacan:
        radius, center = tacan
        return make_volume(
            vol_id,
            name,
            cat,
            lower,
            upper,
            "circle",
            restriction,
            center=center,
            radiusNM=radius,
            description=describe(cat, name, restriction,
                                 [limit_note, "TACAN arc approximated as circle."]),
        )

    return None


def split_areas(chunk, base_id, base_name):
    """(vol_id, name, block, body, limits) per area. `body` is the area's own
    text; `block` is that text with the shared preamble prepended for metadata;
    `limits` is the text holding the vertical-limits cell that governs the area.

    The cell sits *after* the geometry it belongs to, and one cell can govern
    several areas — VTD72 lists Area 1 and Area 2 and then a single
    "ALT 5 000 ft / GND". So an area takes its own cell when it declares one and
    otherwise borrows the next area's; only when no area declares one at all
    does it fall back to the whole chunk.
    """
    parts = re.split(r"\bArea\s*(\d+)\b", chunk, flags=re.I)
    if len(parts) <= 1:
        return [(base_id, base_name, chunk, chunk, chunk)]

    preamble = parts[0]
    bodies = [
        (parts[i], f"Area {parts[i]}" + (parts[i + 1] if i + 1 < len(parts) else ""))
        for i in range(1, len(parts), 2)
    ]

    out = []
    for idx, (area_num, body) in enumerate(bodies):
        limits = next((b for _, b in bodies[idx:] if vertical_rows(b)), chunk)
        out.append((
            f"{base_id}-{area_num}",
            f"{base_name} Area {area_num}",
            preamble + body,
            body,
            limits,
        ))
    return out


def parse_enr51(text):
    items = []
    chunks = re.split(r"\n(?=(?:VTP|VTR|VTD)\d+)", text)
    for chunk in chunks:
        chunk = chunk.strip()
        if not chunk:
            continue

        m = re.match(r"(VTP|VTR|VTD)(\d+)(?:TAIRSPACE|[\s(]|$)", chunk, re.I)
        if not m:
            continue

        prefix, num = m.group(1).upper(), m.group(2)
        base_id = f"{prefix}{num}"
        cat = CAT_MAP[prefix]
        base_name = parse_name(chunk, prefix, num)

        for vol_id, name, area_block, area_body, area_limits in split_areas(chunk, base_id, base_name):
            vol = parse_area_block(vol_id, name, cat, area_block, area_body, area_limits)
            if vol:
                items.append(vol)

        south = re.search(
            rf"{prefix}{num}\s+[^(]+\(South Area\)\s+Area bounded by lines joining successively the following points:(.*?)(?:\n\n|VTD|\Z)",
            chunk,
            re.I | re.S,
        )
        if south:
            vol_id = f"{base_id}-S"
            # The South Area's own match stops at the blank line before its
            # vertical-limits cell, and the chunk carries a second cell for the
            # unrelated Nakhon Phanom sub-areas — so take the first cell that
            # follows the South Area geometry, not the chunk's envelope.
            tail = VERT_LIMIT_RE.search(VERT_TOKEN_RE.sub("", chunk[south.end():]))
            vol = parse_area_block(
                vol_id,
                f"{base_name} South Area",
                cat,
                south.group(0),
                limits=tail.group(0) if tail else chunk,
            )
            if vol and not any(x["id"] == vol_id for x in items):
                items.append(vol)

    orphan = re.findall(
        r"(VTR\d+)\s+([A-Z][A-Z0-9 ,\-]+)\n\nCircle of (\d+(?:\.\d+)?) NM radius centred on point\n\n(\d{3,8}(?:\.\d+)?)\s*([NS])\s+(\d{4,9}(?:\.\d+)?)\s*([EW])",
        text,
        re.I,
    )
    for code, name, radius, lat_raw, lat_h, lon_raw, lon_h in orphan:
        lat = parse_coord_value(lat_raw, lat_h)
        lon = parse_coord_value(lon_raw, lon_h)
        if lat is None or lon is None:
            continue
        vol_id = code.upper()
        if any(x["id"] == vol_id for x in items):
            continue
        lower, upper = 0, 6000
        items.append(
            make_volume(
                vol_id,
                name.strip(),
                "Restricted",
                lower,
                upper,
                "circle",
                "Royal Residence Area",
                center=[lat, lon],
                radiusNM=float(radius),
                approximate=False,
                source="AIP ENR 5.1 (2025-08-07 AIRAC)",
            )
        )

    return items


# Major airport CTR/TMA — AIP ENR 2.1 (2025-08-07), ARP/DME coords approximate where noted
AIRPORT_ZONES = [
    {"id": "VTBD-CTR", "shortName": "Bangkok CTR", "name": "Bangkok Control Zone (VTBD/VTBS)", "category": "CTR", "class": "C", "center": [13.91444, 100.60556], "radiusNM": 35, "lowerFt": 0, "upperFt": 11000, "approximate": False, "source": "AIP ENR 2.1", "description": "Don Mueang / Suvarnabhumi CTR. ATC clearance required."},
    {"id": "VTBD-TMA", "shortName": "Bangkok TMA", "name": "Bangkok Terminal Control Area", "category": "TMA", "class": "C", "center": [13.91444, 100.60556], "radiusNM": 50, "lowerFt": 3000, "upperFt": 16500, "approximate": False, "source": "AIP ENR 2.1", "description": "Bangkok terminal area FL160–3000 ft."},
    {"id": "VTSP-CTR", "shortName": "Phuket CTR", "name": "Phuket Control Zone", "category": "CTR", "class": "C", "center": [8.11306, 98.31694], "radiusNM": 15, "lowerFt": 0, "upperFt": 8000, "approximate": True, "source": "AIP ENR 2.1", "description": "Phuket International (VTSP) CTR."},
    {"id": "VTSP-TMA", "shortName": "Phuket TMA", "name": "Phuket Terminal Control Area", "category": "TMA", "class": "C", "center": [8.11306, 98.31694], "radiusNM": 40, "lowerFt": 3000, "upperFt": 11000, "approximate": True, "source": "AIP ENR 2.1", "description": "Phuket terminal area."},
    {"id": "VTCC-CTR", "shortName": "Chiang Mai CTR", "name": "Chiang Mai Control Zone", "category": "CTR", "class": "C", "center": [18.76685, 98.96264], "radiusNM": 15, "lowerFt": 0, "upperFt": 9000, "approximate": True, "source": "AIP ENR 2.1", "description": "Chiang Mai International (VTCC) CTR."},
    {"id": "VTCC-TMA", "shortName": "Chiang Mai TMA", "name": "Chiang Mai Terminal Control Area", "category": "TMA", "class": "C", "center": [18.76685, 98.96264], "radiusNM": 40, "lowerFt": 3000, "upperFt": 11000, "approximate": True, "source": "AIP ENR 2.1", "description": "Chiang Mai terminal area."},
    {"id": "VTCT-CTR", "shortName": "Chiang Rai CTR", "name": "Chiang Rai Control Zone", "category": "CTR", "class": "D", "center": [19.95219, 99.88297], "radiusNM": 10, "lowerFt": 0, "upperFt": 8000, "approximate": True, "source": "AIP ENR 2.1", "description": "Chiang Rai (VTCT) CTR."},
    {"id": "VTCT-TMA", "shortName": "Chiang Rai TMA", "name": "Chiang Rai Terminal Control Area", "category": "TMA", "class": "C", "center": [19.95219, 99.88297], "radiusNM": 30, "lowerFt": 3000, "upperFt": 11000, "approximate": True, "source": "AIP ENR 2.1", "description": "Chiang Rai terminal area."},
    {"id": "VTSS-CTR", "shortName": "Hat Yai CTR", "name": "Hat Yai Control Zone", "category": "CTR", "class": "C", "center": [6.93306, 100.39278], "radiusNM": 15, "lowerFt": 0, "upperFt": 8000, "approximate": True, "source": "AIP ENR 2.1", "description": "Hat Yai International (VTSS) CTR."},
    {"id": "VTSS-TMA", "shortName": "Hat Yai TMA", "name": "Hat Yai Terminal Control Area", "category": "TMA", "class": "C", "center": [6.93306, 100.39278], "radiusNM": 40, "lowerFt": 3000, "upperFt": 11000, "approximate": True, "source": "AIP ENR 2.1", "description": "Hat Yai terminal area."},
    {"id": "VTUK-CTR", "shortName": "Khon Kaen CTR", "name": "Khon Kaen Control Zone", "category": "CTR", "class": "C", "center": [16.46667, 102.78389], "radiusNM": 10, "lowerFt": 0, "upperFt": 8000, "approximate": True, "source": "AIP ENR 2.1", "description": "Khon Kaen (VTUK) CTR."},
    {"id": "VTUK-TMA", "shortName": "Khon Kaen TMA", "name": "Khon Kaen Terminal Control Area", "category": "TMA", "class": "C", "center": [16.46667, 102.78389], "radiusNM": 30, "lowerFt": 3000, "upperFt": 11000, "approximate": True, "source": "AIP ENR 2.1", "description": "Khon Kaen terminal area."},
    {"id": "VTUD-CTR", "shortName": "Udon Thani CTR", "name": "Udon Thani Control Zone", "category": "CTR", "class": "C", "center": [17.38639, 102.78833], "radiusNM": 10, "lowerFt": 0, "upperFt": 8000, "approximate": True, "source": "AIP ENR 2.1", "description": "Udon Thani (VTUD) CTR."},
    {"id": "VTUD-TMA", "shortName": "Udon Thani TMA", "name": "Udon Thani Terminal Control Area", "category": "TMA", "class": "C", "center": [17.38639, 102.78833], "radiusNM": 30, "lowerFt": 3000, "upperFt": 11000, "approximate": True, "source": "AIP ENR 2.1", "description": "Udon Thani terminal area."},
    {"id": "VTUQ-CTR", "shortName": "Surat Thani CTR", "name": "Surat Thani Control Zone", "category": "CTR", "class": "C", "center": [9.13278, 99.13556], "radiusNM": 10, "lowerFt": 0, "upperFt": 8000, "approximate": True, "source": "AIP ENR 2.1", "description": "Surat Thani (VTUQ) CTR."},
    {"id": "VTUQ-TMA", "shortName": "Surat Thani TMA", "name": "Surat Thani Terminal Control Area", "category": "TMA", "class": "C", "center": [9.13278, 99.13556], "radiusNM": 30, "lowerFt": 3000, "upperFt": 11000, "approximate": True, "source": "AIP ENR 2.1", "description": "Surat Thani terminal area."},
    {"id": "VTBU-CTR", "shortName": "U-Tapao CTR", "name": "U-Tapao Control Zone", "category": "CTR", "class": "C", "center": [12.6797, 101.0050], "radiusNM": 7, "lowerFt": 0, "upperFt": 3000, "approximate": True, "source": "AIP ENR 2.1", "description": "U-Tapao (VTBU) RTN/RTAF joint base CTR."},
    {"id": "VTBU-TMA", "shortName": "U-Tapao TMA", "name": "U-Tapao Terminal Control Area", "category": "TMA", "class": "C", "center": [12.6797, 101.0050], "radiusNM": 30, "lowerFt": 3000, "upperFt": 11000, "approximate": True, "source": "AIP ENR 2.1", "description": "U-Tapao terminal area."},
    {"id": "KPS-CTR", "shortName": "Kamphaeng Saen CTR", "name": "Kamphaeng Saen Control Zone", "category": "CTR", "class": "C", "center": [14.08944, 99.91556], "radiusNM": 25, "lowerFt": 0, "upperFt": 6000, "approximate": False, "source": "AIP ENR 2.1", "description": "RTAF Kamphaeng Saen training CTR."},
    {"id": "VTBP-CTR", "shortName": "Hua Hin CTR", "name": "Hua Hin Control Zone (VTBP)", "category": "Class D", "class": "D", "center": [12.63444, 99.95117], "radiusNM": 10, "lowerFt": 0, "upperFt": 2000, "approximate": False, "source": "AIP ENR 2.1", "description": "Hua Hin (VTBP) Class D CTR."},
    # VTBS-CTR removed 2026-05-21: Suvarnabhumi (VTBS) does not have its own
    # published CTR — it sits inside Bangkok's single 35 NM CTR (VTBD-CTR).
    # Keeping it created an overlapping 20 NM disc inside the Bangkok CTR,
    # contributing to visual crowding around Bangkok with no information gain.
    #
    # VTCI-CTR removed 2026-05-21: explicit "Alias overlay for VTCC" duplicate
    # of VTCC-CTR (same coords, same radius). Pure visual clutter; no info.
    {"id": "VTSE-CTR", "shortName": "Krabi CTR", "name": "Krabi Control Zone", "category": "CTR", "class": "C", "center": [8.09917, 98.98639], "radiusNM": 10, "lowerFt": 0, "upperFt": 6000, "approximate": True, "source": "AIP ENR 2.1", "description": "Krabi (VTSE) CTR."},
    {"id": "VTSE-TMA", "shortName": "Krabi TMA", "name": "Krabi Terminal Control Area", "category": "TMA", "class": "C", "center": [8.09917, 98.98639], "radiusNM": 30, "lowerFt": 3000, "upperFt": 11000, "approximate": True, "source": "AIP ENR 2.1", "description": "Krabi terminal area."},
    {"id": "VTCL-CTR", "shortName": "Lampang CTR", "name": "Lampang Control Zone", "category": "CTR", "class": "C", "center": [18.27417, 99.50417], "radiusNM": 10, "lowerFt": 0, "upperFt": 8000, "approximate": True, "source": "AIP ENR 2.1", "description": "Lampang (VTCL) CTR."},
    {"id": "VTCL-TMA", "shortName": "Lampang TMA", "name": "Lampang Terminal Control Area", "category": "TMA", "class": "C", "center": [18.27417, 99.50417], "radiusNM": 25, "lowerFt": 3000, "upperFt": 11000, "approximate": True, "source": "AIP ENR 2.1", "description": "Lampang terminal area."},
    {"id": "VTPO-CTR", "shortName": "Phitsanulok CTR", "name": "Phitsanulok Control Zone", "category": "CTR", "class": "C", "center": [16.78278, 100.27917], "radiusNM": 10, "lowerFt": 0, "upperFt": 8000, "approximate": True, "source": "AIP ENR 2.1", "description": "Phitsanulok (VTPO) CTR."},
    {"id": "VTPO-TMA", "shortName": "Phitsanulok TMA", "name": "Phitsanulok Terminal Control Area", "category": "TMA", "class": "C", "center": [16.78278, 100.27917], "radiusNM": 30, "lowerFt": 3000, "upperFt": 11000, "approximate": True, "source": "AIP ENR 2.1", "description": "Phitsanulok terminal area."},
    {"id": "VTUU-CTR", "shortName": "Ubon Ratchathani CTR", "name": "Ubon Ratchathani Control Zone", "category": "CTR", "class": "C", "center": [15.25139, 104.87028], "radiusNM": 10, "lowerFt": 0, "upperFt": 8000, "approximate": True, "source": "AIP ENR 2.1", "description": "Ubon (VTUU) CTR."},
    {"id": "VTUU-TMA", "shortName": "Ubon TMA", "name": "Ubon Terminal Control Area", "category": "TMA", "class": "C", "center": [15.25139, 104.87028], "radiusNM": 30, "lowerFt": 3000, "upperFt": 11000, "approximate": True, "source": "AIP ENR 2.1", "description": "Ubon terminal area."},
    {"id": "VTUR-CTR", "shortName": "Roi Et CTR", "name": "Roi Et Control Zone", "category": "CTR", "class": "C", "center": [16.11667, 103.77389], "radiusNM": 10, "lowerFt": 0, "upperFt": 8000, "approximate": True, "source": "AIP ENR 2.1", "description": "Roi Et (VTUR) CTR."},
    {"id": "VTUW-CTR", "shortName": "Mae Sot CTR", "name": "Mae Sot Control Zone", "category": "CTR", "class": "C", "center": [16.69972, 98.54528], "radiusNM": 10, "lowerFt": 0, "upperFt": 8000, "approximate": True, "source": "AIP ENR 2.1", "description": "Mae Sot (VTUW) CTR."},
    {"id": "VTUN-CTR", "shortName": "Nan CTR", "name": "Nan Control Zone", "category": "CTR", "class": "C", "center": [18.80778, 100.78333], "radiusNM": 10, "lowerFt": 0, "upperFt": 8000, "approximate": True, "source": "AIP ENR 2.1", "description": "Nan (VTUN) CTR."},
    {"id": "VTSN-CTR", "shortName": "Chumphon CTR", "name": "Chumphon Control Zone", "category": "CTR", "class": "C", "center": [10.71111, 99.36167], "radiusNM": 10, "lowerFt": 0, "upperFt": 6000, "approximate": True, "source": "AIP ENR 2.1", "description": "Chumphon (VTSN) CTR."},
    {"id": "VTSG-CTR", "shortName": "Nakhon Si Thammarat CTR", "name": "Nakhon Si Thammarat Control Zone", "category": "CTR", "class": "C", "center": [8.53917, 99.94472], "radiusNM": 10, "lowerFt": 0, "upperFt": 8000, "approximate": True, "source": "AIP ENR 2.1", "description": "Nakhon Si Thammarat (VTSG) CTR."},
    {"id": "VTSC-CTR", "shortName": "Narathiwat CTR", "name": "Narathiwat Control Zone", "category": "CTR", "class": "C", "center": [6.51972, 101.74333], "radiusNM": 10, "lowerFt": 0, "upperFt": 6000, "approximate": True, "source": "AIP ENR 2.1", "description": "Narathiwat (VTSC) CTR."},
    {"id": "VTSF-CTR", "shortName": "Pattani CTR", "name": "Pattani Control Zone", "category": "CTR", "class": "C", "center": [6.78528, 101.15389], "radiusNM": 10, "lowerFt": 0, "upperFt": 6000, "approximate": True, "source": "AIP ENR 2.1", "description": "Pattani (VTSF) CTR."},
    {"id": "VTPT-CTR", "shortName": "Tak CTR", "name": "Tak Control Zone", "category": "CTR", "class": "C", "center": [16.89583, 99.25333], "radiusNM": 10, "lowerFt": 0, "upperFt": 8000, "approximate": True, "source": "AIP ENR 2.1", "description": "Tak (VTPT) CTR."},
    {"id": "VTPP-CTR", "shortName": "Phetchabun CTR", "name": "Phetchabun Control Zone", "category": "CTR", "class": "C", "center": [16.67639, 101.19528], "radiusNM": 10, "lowerFt": 0, "upperFt": 8000, "approximate": True, "source": "AIP ENR 2.1", "description": "Phetchabun (VTPP) CTR."},
    # VTPR-CTR removed 2026-05-21: bogus ICAO (VTPR is not the Hua Hin code —
    # VTBP is) with a category/ID mismatch (category=TMA, id-suffix=-CTR).
    # No published AIP TMA exists for Hua Hin in the 2025-08-07 AIRAC. The
    # entry was speculative and only contributed to crowding.
    # ID "VTUR-KKZ" is a synthetic disambiguator — real ICAO for Korat RTAF is
    # not separately published (Wing 1 shares the Nakhon Ratchasima airfield).
    # ID kept stable so tour route / flight history doesn't break. Description
    # corrected: previously misreferenced "VTUK area" — VTUK is Khon Kaen, this
    # entry is actually around the Nakhon Ratchasima / Korat airfield.
    {"id": "VTUR-KKZ", "shortName": "Korat CTR (RTAF Wing 1)", "name": "Korat (Nakhon Ratchasima) Control Zone", "category": "CTR", "class": "C", "center": [14.93556, 102.07861], "radiusNM": 15, "lowerFt": 0, "upperFt": 8000, "approximate": True, "source": "AIP ENR 2.1 (synthetic ID — Korat RTAF Wing 1 not separately published)", "description": "RTAF Wing 1 Korat military CTR at Nakhon Ratchasima."},
    {"id": "VTPI-CTR", "shortName": "Takhli CTR", "name": "Takhli RTAF Control Zone", "category": "CTR", "class": "C", "center": [15.27722, 100.29583], "radiusNM": 10, "lowerFt": 0, "upperFt": 8000, "approximate": True, "source": "AIP ENR 2.1", "description": "RTAF Wing 4 Takhli (VTPI) military CTR."},
    {"id": "VTBC-CTR", "shortName": "Watthana Nakhon CTR", "name": "Watthana Nakhon RTAF Control Zone", "category": "CTR", "class": "C", "center": [13.76806, 102.31389], "radiusNM": 10, "lowerFt": 0, "upperFt": 8000, "approximate": True, "source": "AIP ENR 2.1", "description": "RTAF Watthana Nakhon (VTBC) military CTR."},
    {"id": "VTUC-CTR", "shortName": "Buri Ram CTR", "name": "Buri Ram Control Zone", "category": "CTR", "class": "C", "center": [15.22917, 103.25222], "radiusNM": 10, "lowerFt": 0, "upperFt": 8000, "approximate": True, "source": "AIP ENR 2.1", "description": "Buri Ram (VTUC) CTR."},
    {"id": "VTUP-CTR", "shortName": "Nakhon Phanom CTR", "name": "Nakhon Phanom Control Zone", "category": "CTR", "class": "C", "center": [17.38389, 104.64306], "radiusNM": 10, "lowerFt": 0, "upperFt": 8000, "approximate": True, "source": "AIP ENR 2.1", "description": "Nakhon Phanom (VTUP) CTR."},
    {"id": "VTSR-CTR", "shortName": "Ranong CTR", "name": "Ranong Control Zone", "category": "CTR", "class": "C", "center": [9.77778, 98.58556], "radiusNM": 10, "lowerFt": 0, "upperFt": 6000, "approximate": True, "source": "AIP ENR 2.1", "description": "Ranong (VTSR) CTR."},
    {"id": "VTUL-CTR", "shortName": "Loei CTR", "name": "Loei Control Zone", "category": "CTR", "class": "C", "center": [17.43917, 101.72194], "radiusNM": 10, "lowerFt": 0, "upperFt": 8000, "approximate": True, "source": "AIP ENR 2.1", "description": "Loei (VTUL) CTR."},
    {"id": "VTCH-CTR", "shortName": "Mae Hong Son CTR", "name": "Mae Hong Son Control Zone", "category": "CTR", "class": "C", "center": [19.30139, 97.97583], "radiusNM": 10, "lowerFt": 0, "upperFt": 8000, "approximate": True, "source": "AIP ENR 2.1", "description": "Mae Hong Son (VTCH) CTR."},
    {"id": "VTCP-CTR", "shortName": "Phrae CTR", "name": "Phrae Control Zone", "category": "CTR", "class": "C", "center": [18.13222, 100.16528], "radiusNM": 10, "lowerFt": 0, "upperFt": 8000, "approximate": True, "source": "AIP ENR 2.1", "description": "Phrae (VTCP) CTR."},
    {"id": "VTBW-CTR", "shortName": "Betong CTR", "name": "Betong Control Zone", "category": "CTR", "class": "C", "center": [5.79028, 101.15083], "radiusNM": 10, "lowerFt": 0, "upperFt": 6000, "approximate": True, "source": "AIP ENR 2.1", "description": "Betong (VTBW) CTR — southern border."},
]


def normalize_airport(a):
    base = {
        "lowerRef": "GND",
        "upperRef": "AMSL",
        "shape": "circle",
    }
    base.update(a)
    return base


def main():
    text = ENR51.read_text(encoding="utf-8", errors="replace") if ENR51.exists() else ""
    parsed = parse_enr51(text) if text else []

    curated_prd = ROOT / "scripts" / "data" / "curated_prd.json"
    curated = json.loads(curated_prd.read_text()) if curated_prd.exists() else []

    by_id = {}
    for a in [normalize_airport(x) for x in AIRPORT_ZONES]:
        by_id[a["id"]] = a
    for a in parsed:
        if a["id"] not in by_id:
            by_id[a["id"]] = a
    for a in curated:
        by_id[a["id"]] = a

    airspaces = sorted(by_id.values(), key=lambda x: (x["category"], x["shortName"]))

    doc = {
        "meta": {
            "centerLat": 13.7563,
            "centerLon": 100.5018,
            "radiusKm": 900,
            "sourceAIRAC": "AIP Thailand ENR 2.1 + ENR 5.1 (2025-08-07 AIRAC)",
            "sourceUrls": [
                "https://aip.caat.or.th/2025-08-07-AIRAC/html/eAIP/VT-ENR-2.1-en-GB.html",
                "https://aip.caat.or.th/2025-08-07-AIRAC/html/eAIP/VT-ENR-5.1-en-GB.html",
            ],
            "disclaimer": "Educational visualization only. Not for flight planning. Parsed/approximate volumes — verify against current CAAT AIP.",
            "volumeCount": len(airspaces),
        },
        "airspaces": airspaces,
    }
    OUT.write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {len(airspaces)} airspaces to {OUT}")

    cats = {}
    military = 0
    for a in airspaces:
        cats[a["category"]] = cats.get(a["category"], 0) + 1
        d = a.get("description", "").upper()
        if "RTAF" in d or "RTN" in d or "MILITARY" in d or "NAVAL" in d:
            military += 1
    print("By category:", cats)
    print("Military-related:", military)


if __name__ == "__main__":
    main()
