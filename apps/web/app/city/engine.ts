export type Data = {
  bounds: number[];
  points: [number, number][];
  edges: [number, number, number, number, number][];
  names: string[];
};
type Arc = { to: number; id: number; length: number };
export type Step = { turn: string; name: string; length: number };
export async function decode(payload: string): Promise<Data> {
  const raw = atob(payload);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return new Response(
    new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")),
  ).json();
}
export function makeNetwork(
  data: Data,
  metric?: (a: number, b: number) => number,
) {
  const {
    edges,
    points,
    names,
    bounds: [w, s, e, n],
  } = data;
  const xy = points.map(([lon, lat]) => [
    (lon / 1e6 - w) * 105500,
    (n - lat / 1e6) * 111200,
  ]);
  const width = (e - w) * 105500,
    height = (n - s) * 111200;
  const distance =
    metric ??
    ((a: number, b: number) =>
      Math.hypot(xy[a][0] - xy[b][0], xy[a][1] - xy[b][1]));
  const adj: Arc[][] = points.map(() => []);
  const roads = new Map<string, number[]>();
  const lines = ["", "", ""],
    slow = ["", ""];
  const factors = new Float64Array(edges.length);
  const delay = new Float64Array(edges.length);
  // Lower estimated speeds on local streets. Costs stay >= straight-line metres.
  const localTiles = new Map<number, string[]>();
  const tileSize = 1500;
  const tileId = (x: number, y: number) =>
    Math.floor(y / tileSize) * 100 + Math.floor(x / tileSize);
  function localLines(
    left: number,
    top: number,
    right: number,
    bottom: number,
  ) {
    const paths: string[] = [];
    for (
      let y = Math.max(0, top - tileSize);
      y <= bottom + tileSize;
      y += tileSize
    )
      for (
        let x = Math.max(0, left - tileSize);
        x <= right + tileSize;
        x += tileSize
      ) {
        const lines = localTiles.get(tileId(x, y));
        if (lines) paths.push(lines.join(""));
      }
    return paths.join("");
  }
  const coords = xy.map(([x, y]) => Math.round(x) + "," + Math.round(y));
  edges.forEach(([a, b, both, key, rank], id) => {
    const length = distance(a, b);
    adj[a].push({ to: b, id, length });
    if (both) adj[b].push({ to: a, id, length });
    const name = names[key];
    if (name) {
      if (!roads.has(name)) roads.set(name, []);
      roads.get(name)!.push(a, b);
    }
    const line = "M" + coords[a] + "L" + coords[b];
    delay[id] =
      rank === 5 ? 30 / 18 : rank === 6 ? 30 / 10 : rank === 7 ? 30 / 22 : 1;
    if (rank >= 5) {
      const bucket = tileId(xy[a][0], xy[a][1]);
      if (!localTiles.has(bucket)) localTiles.set(bucket, []);
      localTiles.get(bucket)!.push(line);
    } else lines[rank < 3 ? 0 : rank - 2] += line;
    // Fixed synthetic zones make peak-hour scenarios reproducible.
    const [x, y] = xy[a];
    const zone =
      Math.sin(x / 760) + Math.cos(y / 940) + Math.sin((x + y) / 1350);
    factors[id] = zone > 1.45 ? 3 : zone > 0.6 ? 1.7 : 1;
    if (rank < 5 && factors[id] > 1) slow[factors[id] === 3 ? 1 : 0] += line;
  });
  function nearest(x: number, y: number) {
    let id = 0,
      d = Infinity;
    xy.forEach(([a, b], i) => {
      const current = (a - x) ** 2 + (b - y) ** 2;
      if (current < d) {
        id = i;
        d = current;
      }
    });
    return { id, metres: Math.sqrt(d) };
  }
  function gps(lon: number, lat: number) {
    if (lon < w || lon > e || lat < s || lat > n) return null;
    return nearest((lon - w) * 105500, (n - lat) * 111200);
  }
  function route(
    start: number,
    end: number,
    peak: boolean,
    avoid = new Set<number>(),
    closed?: Set<number>,
    dijkstra = false,
    visited?: number[],
    shortest = false,
  ) {
    const cost = new Float64Array(points.length).fill(Infinity);
    const prev = new Int32Array(points.length).fill(-1),
      via = new Int32Array(points.length);
    const heap: [number, number, number][] = [[0, start, 0]];
    cost[start] = 0;
    while (heap.length) {
      const [, u, g] = heap[0],
        last = heap.pop()!;
      if (heap.length) {
        let j = 0;
        while (2 * j + 1 < heap.length) {
          let k = 2 * j + 1;
          if (k + 1 < heap.length && heap[k + 1][0] < heap[k][0]) k++;
          if (heap[k][0] >= last[0]) break;
          heap[j] = heap[k];
          j = k;
        }
        heap[j] = last;
      }
      if (g !== cost[u]) continue;
      visited?.push(u);
      if (u === end) break;
      for (const { to, id, length } of adj[u]) {
        if (closed?.has(id)) continue;
        const next =
          g +
          length *
            (shortest ? 1 : delay[id] * (peak ? factors[id] : 1)) *
            (avoid.has(id) ? 2 : 1);
        if (next >= cost[to]) continue;
        cost[to] = next;
        prev[to] = u;
        via[to] = id;
        const f = next + (dijkstra ? 0 : distance(to, end));
        let j = heap.length;
        while (j > 0) {
          const p = (j - 1) >> 1;
          if (heap[p][0] <= f) break;
          heap[j] = heap[p];
          j = p;
        }
        heap[j] = [f, to, next];
      }
    }
    if (!Number.isFinite(cost[end])) return null;
    const path = [end],
      segments: number[] = [];
    for (let u = end; u !== start; u = prev[u]) {
      segments.push(via[u]);
      path.push(prev[u]);
    }
    path.reverse();
    segments.reverse();
    const steps: Step[] = [];
    let metres = 0,
      weighted = 0,
      bearing = 0;
    segments.forEach((id, i) => {
      const a = path[i],
        b = path[i + 1],
        len = distance(a, b);
      metres += len;
      weighted += len * delay[id] * (peak ? factors[id] : 1);
      const name = names[edges[id][3]] || "Unnamed road";
      const angle =
        (Math.atan2(xy[b][1] - xy[a][1], xy[b][0] - xy[a][0]) * 180) / Math.PI;
      const delta = ((angle - bearing + 540) % 360) - 180;
      const last = steps[steps.length - 1];
      if (
        !last ||
        last.name !== name ||
        (adj[a].length > 2 && Math.abs(delta) > 55)
      ) {
        const turn = !last
          ? "Start"
          : Math.abs(delta) < 28
            ? "Continue"
            : Math.abs(delta) > 150
              ? "U-turn"
              : delta > 0
                ? "Right"
                : "Left";
        steps.push({ turn, name, length: len });
      } else last.length += len;
      bearing = angle;
    });
    return {
      d: "M" + path.map((i) => coords[i]).join("L"),
      path,
      segments,
      metres,
      minutes: (weighted * 0.06) / 30,
      steps,
    };
  }
  return {
    localLines,
    street: (id: number) => names[edges[id][3]],
    width,
    height,
    xy,
    adj,
    roads,
    lines,
    slow,
    nearest,
    gps,
    route,
    factors,
  };
}
