// Run with Node >=22.18 from the repository root.
import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { decode, makeNetwork } from "../apps/web/app/city/engine.ts";
const raw = readFileSync("apps/web/public/pune-city.txt", "utf8");
const t0 = performance.now();
const data = await decode(raw);
const net = makeNetwork(data);
console.log(
  "Graph",
  data.points.length,
  "points,",
  data.edges.length,
  "segments,",
  data.names.length - 1,
  "labels. Decode + index:",
  Math.round(performance.now() - t0),
  "ms",
);
let seed = 2027;
const random = () => {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return seed / 4294967296;
};
const pairs = Array.from({ length: 100 }, () => [
  Math.floor(random() * net.xy.length),
  Math.floor(random() * net.xy.length),
]);
for (const [mode, peak, shortest] of [
  ["normal", false, false],
  ["peak", true, false],
  ["distance", false, true],
]) {
  let found = 0;
  const query = ([a, b]) =>
    net.route(a, b, peak, undefined, undefined, false, undefined, shortest);
  pairs.slice(0, 5).forEach(query);
  const ms = pairs
    .map((pair) => {
      const start = performance.now();
      if (query(pair)) found++;
      return performance.now() - start;
    })
    .sort((a, b) => a - b);
  console.log(
    mode,
    found + "/100 reachable",
    "median",
    ((ms[49] + ms[50]) / 2).toFixed(1),
    "ms, p95",
    ms[94].toFixed(1),
    "ms",
  );
}
