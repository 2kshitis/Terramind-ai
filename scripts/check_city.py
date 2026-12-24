"""Compare browser A* with NetworkX. Run from the repository root with Node 22.18+."""

import base64
import gzip
import json
import math
import random
import subprocess
from pathlib import Path

import networkx as nx

data = json.loads(
    gzip.decompress(
        base64.b64decode(Path("apps/web/public/pune-city.txt").read_bytes())
    )
)
west, _, _, north = data["bounds"]
points = [
    ((lon / 1e6 - west) * 105500, (north - lat / 1e6) * 111200)
    for lon, lat in data["points"]
]
roads = nx.MultiDiGraph()
for i, (a, b, both, *_) in enumerate(data["edges"]):
    x, y = points[a]
    v = math.sin(x / 760) + math.cos(y / 940) + math.sin((x + y) / 1350)
    factor = 3 if v > 1.45 else 1.7 if v > 0.6 else 1
    d = math.dist(points[a], points[b])
    roads.add_edge(a, b, key=i, normal=d, peak=d * factor)
    if both:
        roads.add_edge(b, a, key=i, normal=d, peak=d * factor)
rng = random.Random(2027)
pairs = [rng.sample(range(len(points)), 2) + [bool(i % 2)] for i in range(100)]
pairs.extend([[0, 0, False], [23566, 32504, True]])
js = """
import {decode,makeNetwork} from './apps/web/app/city/engine.ts';
import fs from 'node:fs';
const n=makeNetwork(await decode(fs.readFileSync('apps/web/public/pune-city.txt','utf8')));
const queries=JSON.parse(fs.readFileSync(0,'utf8'));
console.log(JSON.stringify(queries.map(args=>n.route(...args)?.minutes??null)));
"""
answers = json.loads(
    subprocess.check_output(
        ["node", "--experimental-strip-types", "--input-type=module", "-e", js],
        input=json.dumps(pairs).encode(),
    )
)
assert len(answers) == len(pairs)
for (a, b, peak), actual in zip(pairs, answers):
    try:
        expected = (
            nx.dijkstra_path_length(roads, a, b, weight="peak" if peak else "normal")
            / 500
        )
        assert math.isclose(expected, actual, abs_tol=1e-7), (a, b, expected, actual)
    except nx.NetworkXNoPath:
        assert actual is None
print(len(pairs), "city queries matched NetworkX")
