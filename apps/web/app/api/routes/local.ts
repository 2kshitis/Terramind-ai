import { makeNetwork, type Data } from "../../city/engine";

type Graph = {
  points: Record<string, [number, number]>;
  bounds: number[];
  edges: [string, string, boolean, string][];
};
function prepare() {
  // A static dependency travels with the serverless function, even when
  // the deployment serves public assets separately from its filesystem.
  const graph: Graph = require("../../../public/pilot-graph.json");
  if (!graph.points) throw Error("Missing pilot graph");
  const ids = Object.keys(graph.points);
  const index = new Map(ids.map((id, i) => [id, i]));
  const points = Object.values(graph.points);
  const data: Data = {
    bounds: graph.bounds,
    points: points.map(([x, y]) => [x * 1e6, y * 1e6]),
    names: [""],
    edges: graph.edges.map(([a, b, both]) => [
      index.get(a)!,
      index.get(b)!,
      +both,
      0,
      2,
    ]),
  };
  const rad = Math.PI / 180;
  const radians = points.map(([lon, lat]) => [lon * rad, lat * rad]);
  const net = makeNetwork(data, (a, b) => {
    const [x, y] = radians[a],
      [u, v] = radians[b];
    const h =
      Math.sin((y - v) / 2) ** 2 +
      Math.cos(y) * Math.cos(v) * Math.sin((x - u) / 2) ** 2;
    return 12742000 * Math.asin(Math.sqrt(h));
  });
  return { graph, ids, index, net };
}
let cache: ReturnType<typeof prepare> | undefined;
export function localRoute(body?: string) {
  const { graph, ids, index, net } = (cache ??= prepare());
  if (body === undefined) return Response.json(graph);
  const invalid = () =>
    Response.json(
      { detail: "Invalid endpoints or closures." },
      { status: 422 },
    );
  let trip;
  try {
    trip = JSON.parse(body);
  } catch {
    return invalid();
  }
  if (
    !trip ||
    Object.keys(trip).some((k) => !["start", "end", "closed"].includes(k))
  )
    return invalid();
  const { start, end, closed = [] } = trip;
  const a = index.get(start),
    b = index.get(end);
  if (
    a === undefined ||
    b === undefined ||
    !Array.isArray(closed) ||
    closed.length > 32 ||
    closed.some((i) => !Number.isInteger(i) || i < 0 || i >= graph.edges.length)
  )
    return invalid();
  const excluded = new Set<number>(closed);
  const visited: number[] = [],
    dijkstra: number[] = [];
  const main = net.route(a, b, false, undefined, excluded, false, visited);
  if (!main)
    return Response.json(
      { detail: "No path inside this pilot. Reopen roads or change a point." },
      { status: 404 },
    );
  net.route(a, b, false, undefined, excluded, true, dijkstra);
  const other = net.route(a, b, false, new Set(main.segments), excluded);
  const id = (i: number) => ids[i];
  const format = (r: NonNullable<typeof main>) => ({
    metres: r.metres,
    segments: r.segments,
    path: r.path.map(id),
  });
  return Response.json({
    ...format(main),
    visited: visited.map(id),
    dijkstra: dijkstra.map(id),
    alternative:
      other && other.segments.join() !== main.segments.join()
        ? format(other)
        : null,
  });
}
