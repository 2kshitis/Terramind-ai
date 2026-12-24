"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { decode, makeNetwork } from "./engine";
import css from "./city.module.css";

type Network = ReturnType<typeof makeNetwork>;
const places: [string, number, number][] = [
  ["Kothrud", 73.807, 18.507],
  ["Shivajinagar", 73.85, 18.533],
  ["Viman Nagar", 73.914, 18.568],
  ["Kharadi", 73.948, 18.551],
  ["Hadapsar", 73.932, 18.502],
  ["Katraj", 73.858, 18.451],
  ["Baner", 73.79, 18.56],
  ["Aundh", 73.809, 18.564],
  ["Koregaon Park", 73.894, 18.539],
  ["Camp", 73.88, 18.514],
  ["Warje", 73.796, 18.487],
  ["Pune", 73.856, 18.52],
];
const distance = (m: number) =>
  m >= 1000 ? (m / 1000).toFixed(1) + " km" : Math.round(m) + " m";
export default function City({ embedded }: { embedded?: string }) {
  const [net, set] = useState<Network>();
  const [error, fail] = useState(false);
  useEffect(() => {
    let live = true;
    (embedded
      ? Promise.resolve(embedded)
      : fetch("/pune-city.txt").then((r) => r.text())
    )
      .then(decode)
      .then((data) => {
        if (live) set(makeNetwork(data));
      })
      .catch(() => {
        if (live) fail(true);
      });
    return () => {
      live = false;
    };
  }, [embedded]);
  if (!net)
    return (
      <div className={css.loading}>
        {error
          ? "Could not open the road data. Try a recent browser."
          : "Loading Pune streets…"}
      </div>
    );
  return <Planner net={net} offline={!!embedded} />;
}
function LocalStreets({ net, zoom }: { net: Network; zoom: number }) {
  const layer = useRef<SVGPathElement>(null);
  useEffect(() => {
    const path = layer.current!,
      svg = path.ownerSVGElement!,
      box = svg.parentElement!;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const matrix = svg.getScreenCTM()?.inverse();
        if (!matrix) return;
        const rect = box.getBoundingClientRect();
        const a = new DOMPoint(rect.left, rect.top).matrixTransform(matrix);
        const b = new DOMPoint(rect.right, rect.bottom).matrixTransform(matrix);
        path.setAttribute("d", net.localLines(a.x, a.y, b.x, b.y));
      });
    };
    const observer = new ResizeObserver(update);
    observer.observe(box);
    box.addEventListener("scroll", update);
    update();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      box.removeEventListener("scroll", update);
    };
  }, [net, zoom]);
  return (
    <path
      ref={layer}
      data-local-streets=""
      stroke="#c2d4d3"
      strokeWidth={22 / Math.sqrt(zoom)}
    />
  );
}
function Planner({ net, offline }: { net: Network; offline: boolean }) {
  const { width, height, xy } = net;
  const stops = useMemo(
    () => places.map(([name, x, y]) => ({ name, id: net.gps(x, y)!.id })),
    [net],
  );
  const items = useMemo(
    () => [
      ...stops,
      ...Array.from(net.roads, ([name, ids]) => ({
        name,
        id: ids[Math.floor(ids.length / 2)],
      })).sort((a, b) => a.name.localeCompare(b.name)),
    ],
    [net, stops],
  );
  const [start, A] = useState(stops[0]),
    [end, B] = useState(stops[2]);
  const [which, choose] = useState(0),
    [query, type] = useState(""),
    [notice, say] = useState("");
  const [peak, traffic] = useState(false),
    [zoom, scale] = useState(1),
    [play, animate] = useState(0);
  const view = useRef<HTMLDivElement>(null);
  const [shortest, setShortest] = useState(false);
  const [secondary, selectAlternative] = useState(false);
  const primary = useMemo(
    () =>
      net.route(
        start.id,
        end.id,
        peak,
        undefined,
        undefined,
        false,
        undefined,
        shortest,
      ),
    [start, end, net, peak, shortest],
  );
  const detour = useMemo(() => {
    if (!primary?.segments.length) return null;
    const alt = net.route(
      start.id,
      end.id,
      peak,
      new Set(primary.segments),
      undefined,
      false,
      undefined,
      shortest,
    );
    return alt?.d === primary.d ? null : alt;
  }, [primary, net, start, end, peak, shortest]);
  const result = secondary && detour ? detour : primary;
  const alternative = secondary && detour ? primary : detour;
  useEffect(() => {
    selectAlternative(false);
  }, [primary]);
  function setStop(stop: typeof start, side = which) {
    if (!side) {
      A(stop);
      choose(1);
    } else B(stop);
    say("");
    type("");
    animate(0);
  }
  function locate() {
    if (!navigator.geolocation) {
      say("Location unavailable. Select a road instead.");
      return;
    }
    say("Finding your position…");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const hit = net.gps(coords.longitude, coords.latitude);
        if (!hit || hit.metres > 600) {
          say("Outside the mapped road network. Choose a point in Pune.");
          return;
        }
        setStop({ name: "Current location", id: hit.id }, 0);
        say("Start snapped " + distance(hit.metres) + " to a mapped road.");
      },
      () => say("Location unavailable. Choose a starting point on the map."),
      { timeout: 10000 },
    );
  }
  function changeZoom(z: number) {
    const box = view.current!;
    const cx = (box.scrollLeft + box.clientWidth / 2) / box.scrollWidth,
      cy = (box.scrollTop + box.clientHeight / 2) / box.scrollHeight;
    scale(z);
    requestAnimationFrame(() =>
      box.scrollTo(
        cx * box.scrollWidth - box.clientWidth / 2,
        cy * box.scrollHeight - box.clientHeight / 2,
      ),
    );
  }
  const hits = items
    .filter((s) =>
      s.name.toLocaleLowerCase().includes(query.toLocaleLowerCase().trim()),
    )
    .slice(0, 6);
  const size = 1 / Math.sqrt(zoom);
  return (
    <div className={css.city}>
      <div className={css.sidebar}>
        <div className={css.brand}>◈　TERRAMIND　 /　 PUNE</div>
        <h1>City routes</h1>
        <div className={css.stops}>
          {[start, end].map((stop, i) => (
            <button
              key={i}
              aria-pressed={which === i}
              onClick={() => {
                choose(i);
                type("");
              }}
            >
              <b>{i ? "B" : "A"}</b> {stop.name}
            </button>
          ))}
          <button
            aria-label="Swap endpoints"
            onClick={() => {
              A(end);
              B(start);
              animate(0);
            }}
          >
            ⇅
          </button>
        </div>
        <div className={css.search}>
          <input
            value={query}
            onChange={(e) => type(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && hits.length && query.trim())
                setStop(hits[0]);
              if (e.key === "Escape") type("");
            }}
            placeholder={"Search " + (which ? "destination" : "starting point")}
            aria-label="Find a road or neighbourhood"
          />
          {query.trim() && (
            <div>
              {hits.map((h) => (
                <button key={h.name + h.id} onClick={() => setStop(h)}>
                  {h.name}
                </button>
              ))}
              {!hits.length && "No matching road"}
            </div>
          )}
        </div>
        <div className={css.buttons}>
          <button onClick={locate}>Use my location</button>
          <button
            onClick={() => {
              selectAlternative(false);
              setShortest(false);
              A(stops[0]);
              B(stops[2]);
              type("");
              choose(0);
              traffic(false);
              animate(0);
              say("");
              changeZoom(1);
            }}
          >
            Reset
          </button>
        </div>
        <p role="status">
          {notice ||
            "Tap the map to set " +
              (which ? "B" : "A") +
              ". Scroll to pan when zoomed."}
        </p>
        <div className={css.buttons}>
          <button
            aria-pressed={!peak}
            onClick={() => {
              traffic(false);
              animate(0);
            }}
          >
            Normal
          </button>
          <button
            aria-pressed={peak}
            onClick={() => {
              traffic(true);
              animate(0);
            }}
          >
            Simulate rush hour
          </button>
        </div>
        <div className={css.buttons} style={{ marginTop: 6 }}>
          <button
            aria-pressed={!shortest}
            onClick={() => {
              setShortest(false);
              animate(0);
            }}
          >
            Fastest estimate
          </button>
          <button
            aria-pressed={shortest}
            onClick={() => {
              setShortest(true);
              animate(0);
            }}
          >
            Shortest distance
          </button>
        </div>
        {peak && (
          <p>Orange roads take 1.7× as long. Red roads take 3× as long.</p>
        )}
        {result ? (
          <>
            <div className={css.card}>
              <div>
                <strong>{Math.ceil(result.minutes)} min</strong> ·{" "}
                {distance(result.metres)}
              </div>
              {alternative && (
                <p>
                  {secondary ? "Dashed primary" : "Dashed alternative"} ·{" "}
                  {Math.ceil(alternative.minutes)} min ·{" "}
                  {distance(alternative.metres)}
                </p>
              )}
              {alternative && (
                <button
                  style={{ marginRight: 6 }}
                  onClick={() => {
                    selectAlternative(!secondary);
                    animate(0);
                  }}
                >
                  {secondary ? "Use primary" : "Use alternative"}
                </button>
              )}
              <button
                disabled={!result.segments.length}
                onClick={() => animate(play + 1)}
              >
                {play ? "Replay route" : "Play route"}
              </button>
            </div>
            <details>
              <summary>Directions · {result.steps.length} steps</summary>
              <ol>
                {result.steps.map((step, i) => (
                  <li key={i}>
                    <b>{step.turn}</b> · {step.name} · {distance(step.length)}
                  </li>
                ))}
                <li>Arrive at {end.name}</li>
              </ol>
            </details>
          </>
        ) : (
          <p>No connection on mapped roads. Try a nearby road.</p>
        )}
        <p>
          Planning demo only. Approximate turns and assumed speeds of 10–30
          km/h. No live traffic or turn restrictions. GPS stays on this device.
        </p>
        {!offline && (
          <p>
            <a href="/routes">Open central Pune · closures and algorithms →</a>
          </p>
        )}
        <a href="https://www.openstreetmap.org/copyright">
          © OpenStreetMap contributors · ODbL
        </a>{" "}
        ·{" "}
        <a href="https://download.geofabrik.de/asia/india/western-zone.html">
          Geofabrik
        </a>
      </div>
      <div className={css.map}>
        <div className={css.controls}>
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
        </div>
        <span className={css.zoomHint}>
          {zoom === 1
            ? "Zoom in for local streets"
            : zoom + "× · Local streets"}
        </span>
        <div ref={view} className={css.scroll} tabIndex={0}>
          <svg
            viewBox={"0 0 " + width + " " + height}
            style={{ width: zoom * 100 + "%", height: zoom * 100 + "%" }}
            aria-label="Pune road network"
            onClick={(e) => {
              const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
                e.currentTarget.getScreenCTM()!.inverse(),
              );
              if (p.x < 0 || p.y < 0 || p.x > width || p.y > height) return;
              const hit = net.nearest(p.x, p.y);
              if (hit.metres > 800) {
                say("Choose a point closer to a mapped road.");
                return;
              }
              const road = net.adj[hit.id][0];
              setStop({
                name: (road && net.street(road.id)) || "Map point " + hit.id,
                id: hit.id,
              });
              say("Snapped " + distance(hit.metres) + " to a mapped road.");
            }}
          >
            <g fill="none" strokeLinecap="round" strokeLinejoin="round">
              {zoom >= 2 && <LocalStreets net={net} zoom={zoom} />}
              {net.lines.map((d, i) => (
                <path
                  key={i}
                  d={d}
                  stroke={["#98b7bc", "#bad0d1", "#c9dada"][i]}
                  strokeWidth={[72, 54, 38][i] * size}
                />
              ))}
              {peak &&
                net.slow.map((d, i) => (
                  <path
                    key={i}
                    d={d}
                    stroke={i ? "#da483f" : "#eea539"}
                    strokeWidth={80 * size}
                  />
                ))}
              {alternative && (
                <path
                  d={alternative.d}
                  stroke="#92459e"
                  strokeDasharray={180 * size}
                  strokeWidth={95 * size}
                />
              )}
              {result && (
                <>
                  <path d={result.d} stroke="white" strokeWidth={240 * size} />
                  <path
                    d={result.d}
                    stroke="#195cdf"
                    strokeWidth={146 * size}
                  />
                </>
              )}
            </g>
            {stops.map(({ id, name }) => (
              <text
                key={name}
                x={xy[id][0]}
                y={xy[id][1] - 480 * size}
                textAnchor="middle"
                fontSize={380 * size}
                fontWeight="600"
                fill="#24424c"
                stroke="#edf5f4"
                strokeWidth={110 * size}
                paintOrder="stroke"
              >
                {name}
              </text>
            ))}
            {[start, end].map(({ id }, i) => (
              <g
                key={i}
                transform={"translate(" + xy[id] + ") scale(" + size + ")"}
              >
                <circle
                  r="400"
                  fill={i ? "#102f42" : "#047563"}
                  stroke="white"
                  strokeWidth="65"
                />
                <text
                  textAnchor="middle"
                  y="145"
                  fontWeight="bold"
                  fontSize="425"
                  fill="white"
                >
                  {i ? "B" : "A"}
                </text>
              </g>
            ))}
            {play > 0 && result && (
              <circle
                key={play}
                r={210 * size}
                fill="#ffae25"
                stroke="white"
                strokeWidth={65 * size}
              >
                <animateMotion path={result.d} dur="10s" fill="freeze" />
              </circle>
            )}
          </svg>
        </div>
      </div>
    </div>
  );
}
