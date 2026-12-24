"""Build Pune road graph from Geofabrik western-zone-latest.osm.pbf (pyosmium)."""

import base64
import gzip
import json
import sys
from pathlib import Path

import osmium

bounds = [73.735, 18.425, 73.985, 18.625]
west, south, east, north = bounds
locations = {}
names = {"": 0}
points = {}
edges = []
classes = [
    "motorway",
    "trunk",
    "primary",
    "secondary",
    "tertiary",
    "residential",
    "living_street",
    "unclassified",
]
for node in osmium.FileProcessor(sys.argv[1], osmium.osm.NODE):
    x = node.location.lon
    if west <= x <= east and south <= node.location.lat <= north:
        locations[node.id] = [round(x * 1e6), round(node.location.lat * 1e6)]
ways = osmium.FileProcessor(sys.argv[1], osmium.osm.WAY).with_filter(
    osmium.filter.TagFilter(
        *[("highway", c + s) for c in classes for s in ("", "_link")]
    )
)
for way in ways:
    tags = way.tags
    if (
        tags.get("area") == "yes"
        or tags.get("construction")
        or any(
            tags.get(k)
            in (
                "private",
                "no",
                "customers",
                "destination",
                "delivery",
                "agricultural",
                "forestry",
            )
            for k in ("access", "vehicle", "motor_vehicle", "motorcar")
        )
    ):
        continue
    kind = tags["highway"]
    direction = tags.get(
        "oneway",
        "yes" if tags.get("junction") == "roundabout" or kind == "motorway" else "no",
    )
    ids = [n.ref for n in way.nodes]
    if direction == "-1":
        ids.reverse()
    name = tags.get("name:en") or tags.get("name") or tags.get("ref") or ""
    for a, b in zip(ids, ids[1:]):
        if a not in locations or b not in locations or locations[a] == locations[b]:
            continue
        edges.append(
            [
                points.setdefault(a, len(points)),
                points.setdefault(b, len(points)),
                int(direction in ("no", "false", "0")),
                names.setdefault(name, len(names)),
                classes.index(kind.removesuffix("_link")),
            ]
        )
graph = dict(
    bounds=bounds, points=[locations[k] for k in points], edges=edges, names=list(names)
)
print(len(points), len(edges), len(names) - 1)
payload = json.dumps(graph, separators=(",", ":"), ensure_ascii=False).encode()
Path(sys.argv[2]).write_bytes(base64.b64encode(gzip.compress(payload, mtime=0)))
