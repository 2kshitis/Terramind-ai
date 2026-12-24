"use client";
import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import Analysis, { Mode, Result } from "./analysis";
import Scenes from "./scenes";

const layers = {
  ndvi: ["Vegetation", "−1", "1", "#22588f,#c28e5f,#f1d28b,#5daa6c,#054335"],
  rgb: ["True colour", "Sentinel-2", "RGB", "transparent, transparent"],
  heat: [
    "Surface heat",
    "15 °C",
    "55 °C",
    "#39409b,#4ab9cd,#f9de77,#e7613b,#751340",
  ],
  cover: [
    "Land cover",
    "Plants · Built",
    "Water · Other",
    "#45a573 25%,#e68f5a 25% 50%,#418fce 50% 75%,#cfc5a4 75%",
  ],
  confidence: ["Confidence", "25%", "100%", "#412e6a,#4aa2ab,#dcf593"],
  change: ["NDVI change", "−0.30", "+0.30", "#b34226,#efe8d1,#0e7d68"],
};
type Layer = keyof typeof layers;
type Score = {
  macro_f1: number;
  count: number;
  classes: string[];
  iou: number[];
};
type Observation = {
  optical?: boolean;
  version?: string;
  date: string;
  scene: string;
  landsat: string;
  heat_date: string;
  ndvi_mean: number;
  heat_mean: number;
  valid_fraction: number;
  thermal_fraction: number;
  metrics: { train: number; worldcover: Score; esri: Score };
};
type Atlas = {
  hosted?: boolean;
  bbox: number[];
  version: string;
  observations: Observation[];
  change: { mean_ndvi_change: number; common_cells: number };
  attribution: string;
  method: string;
};
type Cell = {
  ndvi: number | null;
  ndbi: number | null;
  cover: string | null;
  confidence: number | null;
  heat: number | null;
  grid_ndvi: number | null;
  grid_heat: number | null;
  ndvi_count: number;
  heat_count: number;
};
type Point = { lat: number; lon: number; observations: Cell[] };
const coord: [number, number] = [73.85, 18.55];
const fmt = (v: number | null, s = "", n = 2) =>
  v == null ? "Masked" : v.toFixed(n) + s;
const pct = (n: number) => Math.round(n * 100) + "%";
function save(data: unknown) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  a.download = "Pune-atlas.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export default function Home() {
  const el = useRef<HTMLDivElement>(null),
    map = useRef<maplibregl.Map | null>(null);
  const [atlas, setAtlas] = useState<Atlas>(),
    [index, setIndex] = useState(1),
    [layer, setLayer] = useState<Layer>("ndvi"),
    [opacity, setOpacity] = useState(95);
  const [tilt, setTilt] = useState(false),
    [ready, setReady] = useState(false),
    [db, setDb] = useState("Connecting"),
    [notice, setNotice] = useState("Loading atlas…"),
    [mapError, setMapError] = useState("");
  const [point, setPoint] = useState<Point>(),
    [message, setMessage] = useState("Select a map cell for local readings.");
  const [result, setResult] = useState<Result | null>(null),
    [mode, setMode] = useState<Mode>("ndvi"),
    [samples, setSamples] = useState(false);
  const [question, setQuestion] = useState(""),
    [answer, setAnswer] = useState(""),
    [asking, setAsking] = useState(false);
  const obs = atlas?.observations[index],
    cell = point?.observations[index],
    legend = layers[layer];
  const file = (name: string) =>
    "/api/atlas?action=file&version=" +
    (obs?.version ?? atlas?.version) +
    "&index=" +
    index +
    "&name=" +
    name;
  useEffect(() => {
    fetch("/api/atlas")
      .then((r) => r.json())
      .then((a) => {
        if (a.available) {
          setAtlas(a);
          const recent = a.observations.findIndex(
            (o: Observation) => o.optical && o.valid_fraction >= 0.7,
          );
          if (recent >= 0) setIndex(recent);
          setNotice("");
        } else setNotice(a.reason ?? "Connect the API to load the atlas.");
      })
      .catch(() => setNotice("Atlas service unreachable."));
    fetch("/api/areas")
      .then((r) => setDb(r.ok ? "PostGIS online" : "PostGIS offline"))
      .catch(() => setDb("PostGIS offline"));
    if (!el.current) return;
    let m: maplibregl.Map;
    try {
      m = new maplibregl.Map({
        container: el.current,
        style: {
          version: 8,
          sources: {},
          layers: [
            {
              id: "base",
              type: "background",
              paint: { "background-color": "#182d35" },
            },
          ],
        },
        center: coord,
        zoom: 10.7,
        maxZoom: 16,
        attributionControl: false,
      });
    } catch {
      setMapError(
        "WebGL unavailable. Enable hardware acceleration for the interactive map.",
      );
      return;
    }
    map.current = m;
    const observer = new ResizeObserver(() => {
      m.resize();
      if (!m.getTerrain())
        m.fitBounds(
          [
            [73.7, 18.4],
            [74, 18.7],
          ],
          { padding: 24, duration: 0, pitch: 0, bearing: 0 },
        );
    });
    observer.observe(el.current);
    m.addControl(new maplibregl.NavigationControl(), "top-right");
    m.addControl(new maplibregl.ScaleControl(), "bottom-left");
    const marker = new maplibregl.Marker({ color: "#14323b" });
    let controller: AbortController | undefined;
    m.on("error", (e) => {
      if ((e as { sourceId?: string }).sourceId === "terrain")
        setMapError(
          "Elevation tiles unavailable. Return to 2D or check network access.",
        );
      else if ((e as { sourceId?: string }).sourceId === "satellite")
        setMapError("Layer unavailable. Reload the atlas.");
    });
    m.on("load", () => {
      m.addSource("samples", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      m.addLayer({
        id: "samples",
        type: "circle",
        source: "samples",
        paint: {
          "circle-radius": 4,
          "circle-stroke-color": "white",
          "circle-stroke-width": 1,
        },
      });
      m.addSource("extent", {
        type: "geojson",
        data: {
          type: "Feature",
          properties: {},
          geometry: {
            type: "LineString",
            coordinates: [
              [73.7, 18.4],
              [74, 18.4],
              [74, 18.7],
              [73.7, 18.7],
              [73.7, 18.4],
            ],
          },
        },
      });
      m.addLayer({
        id: "boundary",
        source: "extent",
        type: "line",
        paint: {
          "line-width": 1.5,
          "line-color": "#b1eddb",
          "line-dasharray": [4, 3],
        },
      });
      m.fitBounds(
        [
          [73.7, 18.4],
          [74, 18.7],
        ],
        { padding: 24, duration: 0, pitch: 0, bearing: 0 },
      );
      setReady(true);
    });
    m.on("click", async (e) => {
      controller?.abort();
      const current = (controller = new AbortController());
      const { lat, lng } = e.lngLat;
      setPoint(undefined);
      setAnswer("");
      marker.remove();
      if (lat < 18.4 || lat > 18.7 || lng < 73.7 || lng > 74) {
        setMessage("Outside the Pune pilot. Select inside the outline.");
        return;
      }
      marker.setLngLat(e.lngLat).addTo(m);
      setMessage("Reading cell…");
      try {
        const r = await fetch(
          "/api/atlas?action=point&lat=" + lat + "&lon=" + lng,
          { signal: current.signal },
        );
        if (!r.ok) throw Error();
        const data = await r.json();
        if (!current.signal.aborted) setPoint(data);
      } catch {
        if (!current.signal.aborted) setMessage("No atlas cell available.");
      }
    });
    return () => {
      controller?.abort();
      observer.disconnect();
      marker.remove();
      m.remove();
      map.current = null;
    };
  }, []);
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !atlas) return;
    if (m.getLayer("overlay")) m.removeLayer("overlay");
    if (m.getSource("satellite")) m.removeSource("satellite");
    const [w, s, e, n] = atlas.bbox;
    m.addSource("satellite", {
      type: "image",
      url: file(layer),
      coordinates: [
        [w, n],
        [e, n],
        [e, s],
        [w, s],
      ],
    });
    m.addLayer(
      {
        id: "overlay",
        type: "raster",
        source: "satellite",
        paint: {
          "raster-opacity": opacity / 100,
          "raster-resampling": layer === "cover" ? "nearest" : "linear",
          "raster-fade-duration": 0,
        },
      },
      "samples",
    );
  }, [atlas, index, ready, layer]);
  useEffect(() => {
    const m = map.current;
    if (ready && m?.getLayer("overlay"))
      m.setPaintProperty("overlay", "raster-opacity", opacity / 100);
  }, [opacity]);
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    if (tilt && !m.getSource("terrain"))
      m.addSource("terrain", {
        type: "raster-dem",
        tiles: [
          window.location.origin +
            "/api/atlas?action=terrain&z={z}&x={x}&y={y}",
        ],
        tileSize: 256,
        encoding: "terrarium",
        minzoom: 8,
        maxzoom: 10,
        bounds: [73.7, 18.4, 74, 18.7],
      });
    if (tilt && m.getZoom() < 8) m.setZoom(8);
    m.setTerrain(tilt ? { source: "terrain", exaggeration: 1.5 } : null);
    m.easeTo({ pitch: tilt ? 55 : 0, bearing: tilt ? -18 : 0 });
    if (!tilt) setMapError("");
  }, [tilt, ready]);
  useEffect(() => {
    const m = map.current;
    if (!ready || !m || !result) return;
    const features = result.geojson.features.filter(
      (f) => f.properties?.[mode] != null,
    );
    (m.getSource("samples") as maplibregl.GeoJSONSource).setData({
      type: "FeatureCollection",
      features: samples ? features : [],
    });
    const palette: maplibregl.ExpressionSpecification =
      mode === "ndvi"
        ? [
            "interpolate",
            ["linear"],
            ["get", "ndvi"],
            -1,
            "#d97706",
            0,
            "#eab308",
            1,
            "#16a34a",
          ]
        : mode === "lst_c"
          ? [
              "interpolate",
              ["linear"],
              ["get", "lst_c"],
              10,
              "#2563eb",
              30,
              "#facc15",
              50,
              "#dc2626",
            ]
          : mode === "flood_candidate"
            ? [
                "case",
                ["==", ["get", "flood_candidate"], true],
                "#2563eb",
                "#64748b",
              ]
            : [
                "match",
                ["get", "prediction"],
                "vegetation",
                "#16a34a",
                "built",
                "#ea580c",
                "water",
                "#2563eb",
                "#a3a3a3",
              ];
    m.setPaintProperty("samples", "circle-color", palette);
  }, [ready, result, mode, samples]);
  async function ask() {
    if (!obs) return;
    setAsking(true);
    setAnswer("");
    try {
      const r = await fetch("/api/assistant", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question, evidence: { ...obs, cell } }),
      });
      const data = await r.json();
      setAnswer(r.ok ? data.answer + " · " + data.warning : data.detail);
    } catch {
      setAnswer("Local model unavailable.");
    } finally {
      setAsking(false);
    }
  }
  return (
    <main>
      <header>
        <strong>
          <span className="logo">◈</span> TerraMind <em>AI</em>
        </strong>
        <span className="brand">EARTH OBSERVATION</span>
        <a href="/routes" style={{color:"#80e3be"}}>Routes ↗</a>
        <span className="status">{atlas?.hosted ? "Published atlas" : db}</span>
      </header>
      <div className="workspace">
        <aside>
          <small>MAHARASHTRA · INDIA</small>
          <h1>Pune explorer</h1>
          <p>
            Dated satellite observations within the approximate pilot boundary.
          </p>
          {notice && <p role="status">{notice}</p>}
          {obs && atlas && (
            <>
              <h2>Observation</h2>
              <div className="pair">
                {atlas.observations.map((o, i) => (
                  <button
                    key={o.date}
                    aria-pressed={index === i}
                    onClick={() => {
                      setIndex(i);
                      if (layer === "change" || (o.optical && layer !== "rgb"))
                        setLayer("ndvi");
                      setAnswer("");
                    }}
                  >
                    {o.date}
                  </button>
                ))}
              </div>
              <h2>Map layers</h2>
              <div className="pair">
                {(Object.keys(layers) as Layer[])
                  .filter((k) => !obs.optical || k === "rgb" || k === "ndvi")
                  .map((k) => (
                    <button
                      key={k}
                      aria-pressed={layer === k}
                      onClick={() => {
                        if (k === "change") setIndex(1);
                        setLayer(k);
                      }}
                    >
                      {layers[k][0]}
                    </button>
                  ))}
              </div>
              <label className="range">
                Opacity
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={opacity}
                  onChange={(e) => setOpacity(+e.target.value)}
                />
                {opacity}%
              </label>
              <div className="metrics">
                <div>
                  Mean NDVI<b>{obs.ndvi_mean.toFixed(3)}</b>
                  {obs.optical
                    ? "Clear cells only"
                    : pct(obs.valid_fraction) + " clear"}
                </div>
                <div>
                  {obs.optical ? (
                    <>
                      NDVI coverage<b>{pct(obs.valid_fraction)}</b>Sentinel-2
                    </>
                  ) : (
                    <>
                      Surface heat<b>{obs.heat_mean.toFixed(1)} °C</b>
                      {obs.heat_date}
                    </>
                  )}
                </div>
              </div>
              <p>
                {obs.optical
                  ? layer === "rgb"
                    ? "True colour includes clouds. Switch to Vegetation to see screened cells."
                    : (obs.valid_fraction < 0.5
                        ? "Low coverage. Try 19 December for a clearer view. "
                        : "") +
                      "Dark gaps are masked. Select 2021 for heat, land cover and model evaluation."
                  : layer === "change"
                    ? `Jan 24 → Feb 3 · Mean ΔNDVI ${atlas.change.mean_ndvi_change.toFixed(3)} over ${atlas.change.common_cells.toLocaleString("en-US")} paired cells. Short-term variation only.`
                    : layer === "heat"
                      ? "Landsat land surface temperature. This differs from air temperature."
                      : layer === "confidence"
                        ? "Highest class probability. This estimate is uncalibrated."
                        : "Dark gaps indicate masked observations."}
              </p>
              <details open>
                <summary>Cell inspector</summary>
                {point && cell ? (
                  <>
                    <p>
                      {point.lat.toFixed(5)}° N · {point.lon.toFixed(5)}° E
                    </p>
                    <dl>
                      {Object.entries({
                        NDVI: fmt(cell.ndvi),
                        ...(obs.optical
                          ? { "Grid NDVI": fmt(cell.grid_ndvi) }
                          : {
                              NDBI: fmt(cell.ndbi),
                              "Surface heat": fmt(cell.heat, " °C", 1),
                              Cover: cell.cover ?? "Masked",
                              Confidence:
                                cell.confidence === null
                                  ? "Masked"
                                  : pct(cell.confidence),
                              "Grid NDVI": fmt(cell.grid_ndvi),
                              "Grid heat": fmt(cell.grid_heat, " °C", 1),
                            }),
                      }).map(([k, v]) => (
                        <div key={k}>
                          <dt>{k}</dt>
                          <dd>{v}</dd>
                        </div>
                      ))}
                    </dl>
                    <p>
                      16 × 16 grid · {cell.ndvi_count} optical readings
                      {!obs.optical &&
                        " · " + cell.heat_count + " thermal readings"}
                    </p>
                  </>
                ) : (
                  <p aria-live="polite">{message}</p>
                )}
              </details>
              {!obs.optical && (
                <details>
                  <summary>Model evaluation</summary>
                  <p>{atlas.method}</p>
                  {[obs.metrics.worldcover, obs.metrics.esri].map((s, i) => (
                    <div key={i}>
                      <b>{i ? "Esri cross-check" : "WorldCover holdout"}</b>
                      <p>
                        Macro F1 {s.macro_f1.toFixed(3)} · {s.count} cells
                      </p>
                      {s.classes.map((c, j) => (
                        <div key={c}>
                          {c} · IoU {s.iou[j].toFixed(3)}
                        </div>
                      ))}
                    </div>
                  ))}
                  <p>
                    Weak performance on other/bare surfaces. Avoid using these
                    predictions for parcel decisions.
                  </p>
                </details>
              )}
              <details>
                <summary>Sources & downloads</summary>
                <p>
                  {obs.scene} · {obs.date}
                </p>
                {obs.optical ? (
                  <p>
                    Modified Copernicus Sentinel-2 data 2026 via Earth Search.
                    Download contains NDVI.
                  </p>
                ) : (
                  <>
                    <p>
                      {obs.landsat} · {obs.heat_date}
                    </p>
                    <p>{atlas.attribution}</p>
                  </>
                )}
                <a href={file("observations")} download={obs.date + ".tif"}>
                  GeoTIFF
                </a>{" "}
                {!obs.optical && (
                  <>
                    {" "}
                    ·{" "}
                    <a download={obs.date + ".csv"} href={file("samples")}>
                      Training CSV
                    </a>
                  </>
                )}
              </details>
              {!atlas.hosted && (
                <details>
                  <summary>Local AI assistant</summary>
                  <label>
                    Question
                    <input
                      value={question}
                      maxLength={500}
                      placeholder="Explain this observation"
                      onChange={(e) => setQuestion(e.target.value)}
                    />
                  </label>
                  <button disabled={!question.trim() || asking} onClick={ask}>
                    {asking ? "Thinking…" : "Ask Ollama"}
                  </button>
                  <p>{answer || "Requires a configured local Ollama model."}</p>
                </details>
              )}
              <button
                className="primary"
                onClick={() =>
                  save({ atlas, layer, selected: obs.date, point })
                }
              >
                Download report ↓
              </button>
            </>
          )}
          {!atlas?.hosted && (
            <details>
              <summary>CSV analysis lab</summary>
              {result && (
                <label>
                  <input
                    type="checkbox"
                    checked={samples}
                    onChange={(e) => setSamples(e.target.checked)}
                  />{" "}
                  Show sample points
                </label>
              )}
              <Analysis
                onResult={(r) => {
                  setResult(r);
                  setSamples(true);
                  setMode("ndvi");
                }}
                onMode={setMode}
              />
            </details>
          )}
          <details>
            <summary>Scene catalogue</summary>
            <Scenes />
          </details>
        </aside>
        <section className="viewport">
          <div className="map" ref={el} aria-label="Interactive Pune map" />
          <div className="tools">
            <button
              disabled={!ready}
              aria-pressed={tilt}
              onClick={() => setTilt(!tilt)}
            >
              {tilt ? "2D view" : "3D terrain"}
            </button>
            <button
              onClick={() => {
                setTilt(false);
                map.current?.fitBounds(
                  [
                    [73.7, 18.4],
                    [74, 18.7],
                  ],
                  { padding: 24, pitch: 0, bearing: 0 },
                );
              }}
            >
              Recenter
            </button>
          </div>
          {mapError && <p className="error">{mapError}</p>}
          {obs && (
            <div className="legend">
              <b>{legend[0]}</b> ·{" "}
              {layer === "heat"
                ? obs.heat_date
                : layer === "change"
                  ? "24 Jan – 03 Feb 2021"
                  : obs.date}
              {layer !== "rgb" && (
                <div
                  className="gradient"
                  style={{
                    background: "linear-gradient(90deg," + legend[3] + ")",
                  }}
                />
              )}
              <div className="ends">
                <span>{legend[1]}</span>
                <span>{legend[2]}</span>
              </div>
            </div>
          )}
          <footer>
            Copernicus Sentinel-2 · USGS Landsat · ESA WorldCover
            {tilt ? " · Mapzen / AWS terrain ×1.5" : ""}
          </footer>
        </section>
      </div>
    </main>
  );
}
