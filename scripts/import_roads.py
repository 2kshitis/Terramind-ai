"""Build a small directed road graph from a trusted OpenStreetMap XML export."""

import json
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ROADS = set(
    "primary secondary tertiary residential living_street unclassified primary_link secondary_link tertiary_link".split()
)


def extract(root):
    bounds = root.find("bounds")
    west, south, east, north = [
        float(bounds.get(k)) for k in ("minlon", "minlat", "maxlon", "maxlat")
    ]
    coords = {}
    for node in root.findall("node"):
        x, y = float(node.get("lon")), float(node.get("lat"))
        if west <= x <= east and south <= y <= north:
            coords[node.get("id")] = [x, y]
    points, edges = {}, []
    for way in root.findall("way"):
        tags = {t.get("k"): t.get("v") for t in way.findall("tag")}
        if tags.get("highway") not in ROADS or tags.get("area") == "yes":
            continue
        if any(
            tags.get(k) in {"no", "private", "customers", "destination"}
            for k in ("access", "vehicle", "motor_vehicle", "motorcar")
        ):
            continue
        direction = tags.get(
            "oneway", "yes" if tags.get("junction") == "roundabout" else "no"
        )
        nodes = [n.get("ref") for n in way.findall("nd")]
        if direction == "-1":
            nodes.reverse()
        for a, b in zip(nodes, nodes[1:]):
            if a in coords and b in coords and coords[a] != coords[b]:
                points[a], points[b] = coords[a], coords[b]
                edges.append(
                    [
                        a,
                        b,
                        direction in ("no", "false", "0"),
                        tags.get("name:en") or tags.get("name", ""),
                    ]
                )
    return {"bounds": [west, south, east, north], "points": points, "edges": edges}


if __name__ == "__main__":
    graph = extract(ET.parse(sys.argv[1]).getroot())
    if not graph["edges"]:
        sys.exit("No supported roads")
    Path(sys.argv[2]).write_text(
        json.dumps(graph, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf8",
    )
