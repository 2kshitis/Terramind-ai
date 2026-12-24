"use client";
import { useEffect, useState } from "react";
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
};
const sample = {
  start: "2870389530",
  end: "769093226",
  closed: [] as number[],
};
const tools = ["Start", "End", "Close road"] as const;

export default function Routes() {
  const [graph, setGraph] = useState<Graph>();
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
  return (
    <div className={styles.layout}>
      <div className={styles.panel}>
        <a href="/">← TerraMind atlas</a>
        <h1>Pune routes</h1>
        <small>CENTRAL PUNE · DISTANCE PILOT</small>
        <p>
          <b>A</b>　{label(trip.start)}
        </p>
        <p>
          <b>B</b>　{label(trip.end)}
        </p>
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
                shortest path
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
        <p>Blue route · teal search · red closures</p>
        <p>
          Small central Pune snapshot. Some roads end at the boundary. No live
          traffic or turn restrictions. For algorithm experiments only.
        </p>
        <a href="https://www.openstreetmap.org/copyright">
          © OpenStreetMap contributors · ODbL
        </a>
      </div>
      <svg
        className={styles.map}
        viewBox="-30 -30 1010 1060"
        aria-label="Central Pune road network"
      >
        {graph.edges.map(([a, b, , name], i) => (
          <path
            key={i}
            d={"M" + line(a) + "L" + line(b)}
            stroke="#a2b4b8"
            strokeWidth="5"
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
              r="5"
            />
          ))}
          <polyline
            points={result?.path.map(line).join(" ")}
            fill="none"
            stroke="#2459dd"
            strokeWidth="10"
            strokeLinejoin="round"
          />
          {trip.closed.map((i) => (
            <path
              key={i}
              stroke="#d63535"
              strokeWidth="13"
              d={"M" + line(graph.edges[i][0]) + "L" + line(graph.edges[i][1])}
            />
          ))}
          {[trip.start, trip.end].map((id, i) => (
            <g key={i} transform={"translate(" + line(id) + ")"}>
              <circle r="22" fill="#10252c" stroke="white" strokeWidth="4" />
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
            strokeWidth="15"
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
  );
}
