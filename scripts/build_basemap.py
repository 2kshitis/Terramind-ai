"""Turn the same trusted OSM XML as import_roads.py into offline SVG geometry."""

import sys
import xml.etree.ElementTree as ET
from pathlib import Path


def render(root):
    bounds = root.find("bounds")
    west, south, east, north = [
        float(bounds.get(k)) for k in ("minlon", "minlat", "maxlon", "maxlat")
    ]
    points = {
        n.get("id"): (
            round(950 * (float(n.get("lon")) - west) / (east - west), 1),
            round(1000 * (north - float(n.get("lat"))) / (north - south), 1),
        )
        for n in root.findall("node")
    }
    layers = {"park": [], "water": [], "building": []}
    for way in root.findall("way"):
        tags = {t.get("k"): t.get("v") for t in way.findall("tag")}
        if tags.get("natural") == "water":
            layer = "water"
        elif tags.get("leisure") in ("park", "garden", "pitch") or tags.get(
            "landuse"
        ) in ("grass", "recreation_ground"):
            layer = "park"
        elif tags.get("building", "no") != "no":
            layer = "building"
        else:
            continue
        refs = [n.get("ref") for n in way.findall("nd")]
        if len(refs) < 4 or refs[0] != refs[-1] or not all(r in points for r in refs):
            continue
        coords = [points[r] for r in refs[:-1]]
        layers[layer].append("M" + " ".join(f"{x:g},{y:g}" for x, y in coords) + "Z")
    svg = [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 950 1000">',
        "<title>Central Pune · © OpenStreetMap contributors · ODbL</title>",
        '<path fill="#f0eee7" d="M0 0H950V1000H0Z"/>',
    ]
    for layer, color in [
        ("park", "#b8ddba"),
        ("water", "#97cde6"),
        ("building", "#dbd7cd"),
    ]:
        for start in range(0, len(layers[layer]), 100):
            path = "".join(layers[layer][start : start + 100])
            svg.append(f'<path fill="{color}" d="{path}"/>')
    return "\n".join(svg + ["</svg>", ""])


if __name__ == "__main__":
    Path(sys.argv[2]).write_text(
        render(ET.parse(sys.argv[1]).getroot()), encoding="utf8"
    )
