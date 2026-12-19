"""Refresh Pune basemap, route previews, and estimated driving distances.

From a Python 3.11+ virtual environment at the repo root, with Node installed:
    python -m pip install osmium==4.4.0 shapely==2.2.0
    python scripts/update-map.py path/to/western-zone-latest.osm.pbf

Extract: https://download.geofabrik.de/asia/india/western-zone.html
Map data © OpenStreetMap contributors, https://www.openstreetmap.org/copyright
Derived datasets under ODbL 1.0, https://opendatacommons.org/licenses/odbl/1-0/

The map is a preview. It approximates private access, junctions and one-way
roads, without turn restrictions, road closures or live traffic. Coordinates
are integer 1e-5 degrees east and south of 73.78 E, 18.595 N.
"""

import argparse
import json
import math
import subprocess
from collections import defaultdict
from heapq import heappop, heappush
from itertools import pairwise
from pathlib import Path

import osmium as osm
import shapely
from shapely.geometry import LineString, MultiLineString

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("extract", type=Path, help="Geofabrik Western Zone .osm.pbf")
source = parser.parse_args().extract
places = json.loads(
    subprocess.check_output(
        [
            "node",
            "--input-type=module",
            "-e",
            "import {places} from './shared/places.js'; process.stdout.write(JSON.stringify(places))",
        ],
        cwd=root,
    )
)


def local_ways():
    """Stream the regional extract. Keep a margin around Pune for wide displays."""
    fp = (
        osm.FileProcessor(str(source), osm.osm.NODE | osm.osm.WAY)
        .with_locations("sparse_mem_array")
        .with_filter(osm.filter.EntityFilter(osm.osm.WAY))
        .with_filter(osm.filter.KeyFilter("highway", "waterway"))
    )
    for way in fp:
        if len(way.nodes) < 2:
            continue
        first = way.nodes[0].location
        if not first.valid() or not (
            18.36 <= first.lat <= 18.7 and 73.68 <= first.lon <= 74.04
        ):
            continue
        if not any(
            18.44 <= n.lat <= 18.62 and 73.75 <= n.lon <= 73.97 for n in way.nodes
        ):
            continue
        tags = dict(way.tags)
        yield (
            tags,
            [
                (
                    n.ref,
                    round((n.lon - 73.78) * 100000),
                    round((18.595 - n.lat) * 100000),
                )
                for n in way.nodes
            ],
        )


# Share road geometry between the display layers and the directional graph.
layers = {"minor": [], "secondary": [], "major": [], "rivers": []}
coords = {}
roads = defaultdict(dict)
eligible = set()


def dist(p, q):
    return math.hypot((p[0] - q[0]) * 1.055, (p[1] - q[1]) * 1.112)


for tags, nodes in local_ways():
    hw = tags.get("highway", "").replace("_link", "")
    if tags.get("waterway") == "river":
        layer = "rivers"
    elif hw in {"motorway", "trunk", "primary"}:
        layer = "major"
    elif hw in {"secondary", "tertiary"}:
        layer = "secondary"
    elif hw in {"residential", "living_street", "unclassified", "road", "service"}:
        layer = "minor"
    else:
        continue
    line = [(x, y) for n, x, y in nodes]
    if hw != "service" or tags.get("name"):
        layers[layer].append(line)
    if (
        layer == "rivers"
        or hw == "motorway"
        or tags.get("area") == "yes"
        or any(
            tags.get(t) in {"private", "no"}
            for t in ["access", "motor_vehicle", "vehicle", "motorcar"]
        )
    ):
        continue
    if hw == "service" and tags.get("service") in {
        "driveway",
        "parking_aisle",
        "emergency_access",
    }:
        continue
    for n, x, y in nodes:
        coords[n] = (x, y)
        if hw != "service":
            eligible.add(n)
    ow = tags.get("oneway", "yes" if tags.get("junction") == "roundabout" else "no")
    factor = (
        2.8
        if hw == "service"
        else {"minor": 1.65, "secondary": 1.12, "major": 1.0}[layer]
    )
    for (a, *p), (b, *q) in pairwise(nodes):
        cost = max(0.1, dist(p, q)) * factor
        if ow != "-1":
            roads[a][b] = cost
        if ow not in {"yes", "1", "true"}:
            roads[b][a] = cost


def save(name, data):
    raw = json.dumps(data, separators=(",", ":")).encode()
    print(name, len(raw), "bytes")
    (root / name).write_bytes(raw)


def flatten(line):
    return [round(v) for p in line.coords for v in p]


result = {}
for layer, lines in layers.items():
    geom = shapely.line_merge(MultiLineString(lines))
    tol = {"minor": 9, "secondary": 5, "major": 5, "rivers": 10}[layer]
    cutoff = 45 if layer == "minor" else 0
    result[layer] = [
        flatten(l.simplify(tol, preserve_topology=False))
        for l in geom.geoms
        if l.length > cutoff
    ]
    print(layer, len(result[layer]), geom.bounds)


# Dijkstra search from nearby candidates for one stop to all other stops.
def path_tree(starts, ends):
    costs = starts.copy()
    prev = dict.fromkeys(starts)
    queue = sorted((cost, n) for n, cost in starts.items())
    while queue and ends:
        d, pos = heappop(queue)
        if d > costs[pos]:
            continue
        ends.discard(pos)
        for node, weight in roads[pos].items():
            if d + weight < costs.get(node, float("inf")):
                costs[node] = d + weight
                prev[node] = pos
                heappush(queue, (d + weight, node))
    return prev, costs


def reachable(graph, start):
    seen = {start}
    queue = [start]
    while queue:
        a = queue.pop()
        for b in graph.get(a, []):
            if b not in seen:
                seen.add(b)
                queue.append(b)
    return seen


# Use only stops reachable in both directions from the central road network.
reverse = defaultdict(list)
for a in roads:
    for b in roads[a]:
        reverse[b].append(a)
first = max(eligible, key=lambda n: len(roads.get(n, {})) + len(reverse.get(n, [])))
connected = eligible & reachable(roads, first) & reachable(reverse, first)
print("eligible", len(eligible), "connected", len(connected))
points = {
    s["id"]: (round((s["lng"] - 73.78) * 1e5), round((18.595 - s["lat"]) * 1e5))
    for s in places
}
# Use either carriageway at a stop on a divided road to avoid arbitrary U-turns.
snap = {}
for key, pt in points.items():
    candidates = {
        n: dist(coords[n], pt)
        for n in connected
        if abs(coords[n][0] - pt[0]) < 300 and abs(coords[n][1] - pt[1]) < 300
    }
    if not candidates or min(candidates.values()) > 200:
        raise ValueError(f"No nearby road for {key}. Check place coordinates.")
    radius = min(candidates.values()) + 22
    snap[key] = {n: d * 3 for n, d in candidates.items() if d <= radius}
targets = {n for nodes in snap.values() for n in nodes}
routes, km = {}, {}
for a, starts in snap.items():
    prev, costs = path_tree(starts, targets.copy())
    for b, ends in snap.items():
        if a == b:
            continue
        m = min(ends, key=lambda n: costs[n] + ends[n])
        path = [points[b]]
        while m is not None:
            path.append(coords[m])
            m = prev[m]
        path.append(points[a])
        path.reverse()
        key = a + ":" + b
        km[key] = round(sum(dist(p, q) for p, q in pairwise(path)) * 0.001, 1)
        routes[key] = flatten(LineString(path).simplify(6, preserve_topology=False))
print(len(routes), "computed routes")
save("public/pune.json", result)
save("public/routes.json", routes)
save("shared/km.json", km)
