"""Distance routing on the bundled Pune pilot. Closures apply to one query only."""

import json
from collections import defaultdict
from heapq import heappop, heappush
from math import asin, cos, radians, sin, sqrt
from pathlib import Path

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

router = APIRouter(prefix="/v1/routes")
graph = json.loads(
    Path(__file__).with_name("pune-roads.json").read_text(encoding="utf8")
)
points = graph["points"]


def metres(a, b):
    x, y = map(radians, points[a])
    u, v = map(radians, points[b])
    h = sin((y - v) / 2) ** 2 + cos(y) * cos(v) * sin((x - u) / 2) ** 2
    return 12742000 * asin(sqrt(h))


adj = defaultdict(list)
for i, (a, b, both, _) in enumerate(graph["edges"]):
    length = metres(a, b)
    adj[a].append((b, length, i))
    if both:
        adj[b].append((a, length, i))


def search(start, end, closed, astar, penalized=frozenset()):
    queue = [(0, 0, start)]
    best, parent, visited = {start: 0}, {}, []
    while queue:
        _, distance, node = heappop(queue)
        if distance != best[node]:
            continue
        visited.append(node)
        if node == end:
            path = [node]
            segments = []
            while node != start:
                node, edge = parent[node]
                segments.append(edge)
                path.append(node)
            return dict(
                metres=distance,
                path=path[::-1],
                segments=segments[::-1],
                visited=visited,
            )
        for target, length, edge in adj.get(node, ()):
            candidate = distance + length * (2 if edge in penalized else 1)
            if edge in closed or candidate >= best.get(target, float("inf")):
                continue
            best[target] = candidate
            parent[target] = node, edge
            estimate = metres(target, end) if astar else 0
            heappush(queue, (candidate + estimate, candidate, target))
    return None


class Trip(BaseModel, extra="forbid", strict=True):
    start: str
    end: str
    closed: list[int] = Field(default_factory=list, max_length=32)


@router.get("/graph")
def network():
    return graph


@router.post("")
def route(trip: Trip):
    if trip.start not in points or trip.end not in points:
        raise HTTPException(422, "Select two points on the pilot network.")
    if any(i < 0 or i >= len(graph["edges"]) for i in trip.closed):
        raise HTTPException(422, "Unknown road segment.")
    closed = set(trip.closed)
    result = search(trip.start, trip.end, closed, True)
    if result is None:
        raise HTTPException(
            404, "No path inside this pilot. Reopen roads or change a point."
        )
    baseline = search(trip.start, trip.end, closed, False)
    # One extra search discourages overlap. Report actual length, never the penalty.
    primary = set(result["segments"])
    other = search(trip.start, trip.end, closed, True, primary)
    alternative = None
    if other and other["segments"] != result["segments"]:
        path = other["path"]
        alternative = {
            "path": path,
            "segments": other["segments"],
            "metres": sum(metres(a, b) for a, b in zip(path, path[1:])),
        }
    return {**result, "dijkstra": baseline["visited"], "alternative": alternative}
