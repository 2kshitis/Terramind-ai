"use client";
import { useEffect, useState, useRef, useMemo } from "react";
import styles from "./routes.module.css";

type Graph = {
  bounds: number[];
  points: Record<string, [number, number]>;
  edges: [string, string, boolean, string][];
};
type Result = {
  path: string[];
  metres: number;
  visited: string[];
  dijkstra: string[];
  segments: number[];
  alternative?: { path: string[]; metres: number } | null;
};
const sample = {
  start: "2870389530",
  end: "769093226",
  closed: [] as number[],
};
const tools = ["Start", "End", "Close road"] as const;

function StreetSearch({
  names,
  choose,
  title,
}: {
  names: string[];
  choose: (name: string) => void;
  title: string;
}) {
  const [query, setQuery] = useState("");
  const matches = names
    .filter((n) => n.toLowerCase().includes(query.trim().toLowerCase()))
    .slice(0, 5);
  return (
    <div className={styles.lookup}>
      <input
        aria-label={title}
        placeholder={title}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setQuery("");
          if (e.key === "Enter" && matches.length) {
            choose(matches[0]);
            setQuery("");
          }
        }}
      />
      {query.trim() && (
        <div className={styles.matches}>
          {!matches.length && <p>No named road found in this area.</p>}
          {matches.map((name) => (
            <button
              key={name}
              onClick={() => {
                choose(name);
                setQuery("");
              }}
            >
              {name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
export default function Routes() {
  const [graph, setGraph] = useState<Graph>();
  const [showBase, setShowBase] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [speed, setSpeed] = useState(20);
  const viewport = useRef<HTMLDivElement>(null);
  const streets = useMemo(() => {
    const groups = new Map<string, string[]>();
    for (const [a, b, , name] of graph?.edges ?? []) {
      if (!name) continue;
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name)!.push(a, b);
    }
    return Array.from(groups, ([name, ids]) => ({
      name,
      id: ids[Math.floor(ids.length / 2)],
      size: ids.length,
    })).sort((a, b) => b.size - a.size);
  }, [graph]);
  function changeZoom(next: number) {
    const el = viewport.current;
    if (!el) return;
    const cx = (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth;
    const cy = (el.scrollTop + el.clientHeight / 2) / el.scrollHeight;
    setZoom(next);
    requestAnimationFrame(() =>
      el.scrollTo(
        cx * el.scrollWidth - el.clientWidth / 2,
        cy * el.scrollHeight - el.clientHeight / 2,
      ),
    );
  }
  const [trip, setTrip] = useState(sample);
  const [tool, setTool] = useState<(typeof tools)[number]>("Start");
  const [result, setResult] = useState<Result>();
  const [message, setMessage] = useState("Loading roads…");
  const [search, setSearch] = useState<"visited" | "dijkstra">("visited");
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/routes", { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw Error();
        const data: Graph = await res.json();
        if (!data.points[sample.start] || !data.points[sample.end]) {
          const [a, b] = data.edges[0];
          setTrip({ start: a, end: b, closed: [] });
        }
        setGraph(data);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setMessage("Roads unavailable. Check the API and reload.");
      });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (!graph) return;
    const controller = new AbortController();
    setResult(undefined);
    setMessage("Calculating…");
    fetch("/api/routes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(trip),
      signal: controller.signal,
    })
      .then(async (res) => {
        const data = await res.json();
        if (controller.signal.aborted) return;
        if (!res.ok) {
          setMessage(
            typeof data.detail === "string"
              ? data.detail
              : "Could not calculate route.",
          );
          return;
        }
        setResult(data);
        setMessage("");
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setMessage("Service offline. Reload to retry.");
      });
    return () => controller.abort();
  }, [trip, graph]);

  if (!graph)
    return (
      <div className={styles.loading} role="status">
        {message} <a href="/">Atlas</a>
      </div>
    );
  const [west, south, east, north] = graph.bounds;
  const xy = (id: string) => {
    const [lon, lat] = graph.points[id];
    return {
      x: (950 * (lon - west)) / (east - west),
      y: (1000 * (north - lat)) / (north - south),
    };
  };
  const line = (id: string) => xy(id).x + "," + xy(id).y;
  function select(i: number, x: number, y: number) {
    if (tool === "Close road") {
      if (trip.closed.length >= 32 && !trip.closed.includes(i)) return;
      setTrip({
        ...trip,
        closed: trip.closed.includes(i)
          ? trip.closed.filter((j) => j !== i)
          : [...trip.closed, i],
      });
    } else {
      const [a, b] = graph!.edges[i];
      const dist = (id: string) => Math.hypot(xy(id).x - x, xy(id).y - y);
      setTrip({
        ...trip,
        [tool === "Start" ? "start" : "end"]: dist(a) < dist(b) ? a : b,
      });
      if (tool === "Start") setTool("End");
    }
  }
  const label = (id: string) =>
    graph.edges.find(([a, b, , name]) => name && (a === id || b === id))?.[3] ||
    graph.points[id]
      .slice()
      .reverse()
      .map((v) => v.toFixed(4))
      .join(", ");
  const labels: { x: number; y: number; name: string; width: number }[] = [];
  for (const { name, id } of streets) {
    const point = xy(id);
    const width = (name.length * 5.5 + 8) / zoom;
    const x = Math.max(width, Math.min(950 - width, point.x));
    const y = point.y - 12 / zoom;
    if (
      !labels.some(
        (l) =>
          Math.abs(l.x - x) < l.width + width && Math.abs(l.y - y) < 28 / zoom,
      ) &&
      ![trip.start, trip.end].some(
        (k) => Math.abs(xy(k).x - x) < width + 24 && Math.abs(xy(k).y - y) < 35,
      )
    )
      labels.push({ x, y, name, width });
  }
  const minutes = (distance: number) =>
    distance === 0
      ? "0 min"
      : (distance * 0.06) / speed < 1
        ? "<1 min"
        : Math.round((distance * 0.06) / speed) + " min";
  return (
    <div className={styles.layout}>
      <div className={styles.panel}>
        <a href="/">← TerraMind atlas</a> ·{" "}
        <a href="/city">Pune city routes →</a>
        <h1>Pune routes</h1>
        <small>CENTRAL PUNE · DISTANCE PILOT</small>
        {(["start", "end"] as const).map((k) => (
          <div key={k}>
            <p>
              <b>{k === "start" ? "A" : "B"}</b>　{label(trip[k])}
            </p>
            <StreetSearch
              title={
                k === "start"
                  ? "Search starting road"
                  : "Search destination road"
              }
              names={streets.map((s) => s.name)}
              choose={(name) => {
                setTrip({
                  ...trip,
                  [k]: streets.find((s) => s.name === name)!.id,
                });
                setTool(k === "start" ? "End" : "Start");
                changeZoom(1);
              }}
            />
          </div>
        ))}
        <div className={styles.row}>
          {tools.map((t) => (
            <button
              key={t}
              aria-pressed={tool === t}
              onClick={() => setTool(t)}
            >
              {t}
            </button>
          ))}
        </div>
        <p>
          {tool === "Close road"
            ? "Tap a segment to toggle a simulated closure in both directions."
            : "Tap a road to set the nearest endpoint of that segment."}
        </p>
        <div className={styles.row}>
          <button
            onClick={() =>
              setTrip({ ...trip, start: trip.end, end: trip.start })
            }
          >
            Swap A/B
          </button>
          {graph.points[sample.start] && graph.points[sample.end] && (
            <button
              onClick={() => {
                setTrip(sample);
                changeZoom(1);
                setTool("Start");
              }}
            >
              Reset
            </button>
          )}
          <button
            disabled={!trip.closed.length}
            onClick={() => setTrip({ ...trip, closed: [] })}
          >
            Reopen all ({trip.closed.length}/32)
          </button>
        </div>
        <div className={styles.stats} role="status">
          {message ||
            (result && (
              <>
                <strong>
                  {Math.round(result.metres).toLocaleString("en-US")} m
                </strong>{" "}
                shortest path · {minutes(result.metres)}
                {result.alternative && (
                  <p className={styles.alt}>
                    Alternative ·{" "}
                    {Math.round(result.alternative.metres).toLocaleString(
                      "en-US",
                    )}{" "}
                    m · {minutes(result.alternative.metres)}
                  </p>
                )}
                <label>
                  Assumed speed{" "}
                  <select
                    value={speed}
                    onChange={(e) => setSpeed(Number(e.target.value))}
                  >
                    {[10, 20, 30, 40].map((v) => (
                      <option key={v} value={v}>
                        {v} km/h
                      </option>
                    ))}
                  </select>
                </label>
                <p>Nodes explored · select to replay</p>
                <div className={styles.row}>
                  {(["visited", "dijkstra"] as const).map((k) => (
                    <button
                      key={k}
                      aria-pressed={search === k}
                      onClick={() => setSearch(k)}
                    >
                      {k === "visited" ? "A*" : "Dijkstra"} · {result[k].length}
                    </button>
                  ))}
                </div>
              </>
            ))}
        </div>
        <p>Blue shortest · purple alternative · teal search · red closures</p>
        <p>
          Central Pune · {streets.length} named roads. Some roads end at the
          boundary. No live traffic or turn restrictions. For algorithm
          experiments only.
        </p>
        <a href="https://www.openstreetmap.org/copyright">
          © OpenStreetMap contributors · ODbL
        </a>
      </div>
      <div className={styles.frame}>
        <div className={styles.controls}>
          <button
            aria-label="Zoom in"
            disabled={zoom >= 8}
            onClick={() => changeZoom(zoom * 2)}
          >
            +
          </button>
          <button
            aria-label="Zoom out"
            disabled={zoom <= 1}
            onClick={() => changeZoom(zoom / 2)}
          >
            −
          </button>
          <button onClick={() => changeZoom(1)}>Fit map</button>
          <button
            aria-pressed={showBase}
            onClick={() => setShowBase(!showBase)}
          >
            Basemap
          </button>
        </div>
        <div
          className={styles.viewport}
          ref={viewport}
          tabIndex={0}
          aria-label="Scroll to pan when zoomed"
        >
          <svg
            style={{ width: zoom * 100 + "%", height: zoom * 100 + "%" }}
            className={styles.map}
            viewBox="-30 -30 1010 1060"
            aria-label="Central Pune road network"
          >
            {showBase && (
              <image
                href="/pune-base.svg"
                width="950"
                height="1000"
                pointerEvents="none"
              />
            )}
            {graph.edges.map(([a, b, , name], i) => (
              <path
                key={i}
                d={"M" + line(a) + "L" + line(b)}
                stroke="#fff"
                strokeWidth={name ? 5 : 3}
                strokeLinecap="round"
              >
                <title>{name}</title>
              </path>
            ))}
            <g pointerEvents="none">
              {result?.[search].map((id, i, all) => (
                <circle
                  className={styles.dot}
                  key={search + id + JSON.stringify(trip)}
                  style={{ animationDelay: (i / all.length) * 1.4 + "s" }}
                  cx={xy(id).x}
                  cy={xy(id).y}
                  r="3"
                />
              ))}
              {result?.alternative && (
                <polyline
                  points={result.alternative.path.map(line).join(" ")}
                  fill="none"
                  stroke="#963bbb"
                  strokeWidth={7 / Math.sqrt(zoom)}
                  strokeLinejoin="round"
                />
              )}
              <polyline
                points={result?.path.map(line).join(" ")}
                fill="none"
                stroke="#2459dd"
                strokeWidth={7 / Math.sqrt(zoom)}
                strokeLinejoin="round"
              />
              {trip.closed.map((i) => (
                <path
                  key={i}
                  stroke="#d63535"
                  strokeWidth={10 / Math.sqrt(zoom)}
                  d={
                    "M" +
                    line(graph.edges[i][0]) +
                    "L" +
                    line(graph.edges[i][1])
                  }
                />
              ))}
              {labels.map((l) => (
                <text
                  key={l.name}
                  x={l.x}
                  y={l.y}
                  textAnchor="middle"
                  fontSize={18 / zoom}
                  fill="#26474c"
                  stroke="white"
                  strokeWidth={4 / zoom}
                  paintOrder="stroke"
                >
                  {l.name}
                </text>
              ))}
              {[trip.start, trip.end].map((id, i) => (
                <g
                  key={i}
                  transform={
                    "translate(" +
                    line(id) +
                    ") scale(" +
                    1 / Math.sqrt(zoom) +
                    ")"
                  }
                >
                  <circle
                    r="22"
                    fill="#10252c"
                    stroke="white"
                    strokeWidth="4"
                  />
                  <text textAnchor="middle" y="9" fontSize="26" fill="white">
                    {i ? "B" : "A"}
                  </text>
                </g>
              ))}
            </g>
            {graph.edges.map(([a, b, , name], i) => (
              <path
                key={i}
                d={"M" + line(a) + "L" + line(b)}
                stroke="transparent"
                strokeWidth={10 / Math.sqrt(zoom)}
                onClick={(e) => {
                  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
                    e.currentTarget.getScreenCTM()!.inverse(),
                  );
                  select(i, p.x, p.y);
                }}
              >
                <title>{name || "Road segment"}</title>
              </path>
            ))}
          </svg>
        </div>
      </div>
    </div>
  );
}
