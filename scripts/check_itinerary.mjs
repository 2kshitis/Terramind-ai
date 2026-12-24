import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decode, makeNetwork } from "../apps/web/app/city/engine.ts";
import { createPlanner } from "../apps/web/app/city/itinerary.ts";

function orders(stops) {
  if (!stops.length) return [[]];
  return stops.flatMap((stop, i) =>
    orders(stops.filter((_, j) => j !== i)).map((tail) => [stop, ...tail]),
  );
}
const net = makeNetwork(
  await decode(readFileSync("apps/web/public/pune-city.txt", "utf8")),
);
const [a, b, ...via] = [
  [73.807, 18.507],
  [73.914, 18.568],
  [73.894, 18.539],
  [73.79, 18.56],
  [73.85, 18.533],
  [73.858, 18.451],
].map(([x, y]) => net.gps(x, y));
for (const [peak, shortest] of [
  [false, false],
  [true, false],
  [false, true],
  [true, true],
]) {
  const planner = createPlanner(net, peak, shortest);
  const unit = shortest ? "metres" : "minutes";
  for (let count = 0; count <= 4; count++) {
    const middle = via.slice(0, count);
    const paths = orders(middle);
    const expected = Math.min(
      ...paths.map((p) => planner.trip([a, ...p, b])?.[unit] ?? Infinity),
    );
    const best = planner.optimize(a, middle, b);
    assert.ok(best);
    const trip = planner.trip([a, ...best, b]);
    assert.equal(trip[unit], expected);
    assert.equal(trip.parts.length, count + 1);
    assert.deepEqual(new Set(best), new Set(middle));
    assert.equal(trip.d.split("M").length, 2);
    if (count === 3)
      console.log({
        peak,
        unit,
        before: planner.trip([a, ...middle, b])[unit],
        after: expected,
      });
  }
}
const nodes = [0, 1, 2, 3].map((id) => ({ id }));
const oneWay = makeNetwork({
  bounds: [0, 0, 1, 1],
  names: [""],
  points: nodes.map(({ id }) => [id * 1000, 0]),
  edges: [
    [0, 1, 0, 0, 1],
    [1, 2, 0, 0, 1],
    [2, 3, 0, 0, 1],
  ],
});
const planner = createPlanner(oneWay, false, false);
assert.equal(planner.trip([nodes[0], nodes[2], nodes[1], nodes[3]]), null);
assert.deepEqual(
  planner.optimize(nodes[0], [nodes[2], nodes[1]], nodes[3]),
  nodes.slice(1, 3),
);
assert.equal(planner.optimize(nodes[3], nodes.slice(1, 3), nodes[0]), null);
assert.equal(planner.trip([nodes[0], nodes[0]]).metres, 0);
assert.throws(() => planner.optimize(a, [...via, via[0]], b), RangeError);
console.log("20 Pune order checks and 5 boundary cases passed.");
