# TerraMind AI | Pune satellite atlas

[Open the Pune dashboard](https://terramind-pune.vercel.app) · [FastAPI docs](https://terramind-pune-api.vercel.app/docs)

## Pune city routes

Open `/city` in the web app. This view runs A* in the browser with an embedded road snapshot. It works independently of the API and database. Select a start and end by name or on the map. Use my location requests a single position after a click and snaps it locally. It requires browser permission and a supported secure context. There is no location upload. Choose Simulate rush hour for synthetic delay zones or Play route for a ten-second illustration.

### Multi-stop trips

Choose **Try 3 stops** and then **Optimize order** to see the Kothrud to Viman Nagar demo. With normal traffic and fastest estimate selected, visiting Baner, Shivajinagar and Koregaon Park in that order takes an estimated 62.0 minutes, compared with 86.3 minutes in the original demo order. These are model estimates, excluding time spent at stops.

Choose **Add stop** to insert up to four intermediate locations by search or map. Select a numbered stop to edit it, use the up arrow to reorder it, or remove it with ×. Swap reverses the whole itinerary. Optimization keeps A and B fixed. It minimizes total time or distance for the selected mode and excludes disconnected legs. Changing settings recalculates the current order. Select Optimize order again to find the best order for the new settings.

The planner caches up to 64 directed A* legs per scenario. It checks up to 24 permutations and skips partial orders that cannot beat the current best. The optional alternative preserves the chosen stop order. Run `node --experimental-strip-types scripts/check_itinerary.mjs` from the repository root for exhaustive order comparisons, one-way and disconnected cases, zero distance and stop limits.


The graph contains 158,477 points, 170,473 segments and 1,784 distinct nonempty road labels. It covers the rectangle 73.735–73.985 E, 18.425–18.625 N and includes motorway through tertiary classes and links plus residential, living street and unclassified roads. Zoom to 2× or closer to draw nearby local streets. Routing includes them at every zoom level. Paths and service roads remain outside the graph. Search picks a representative point on a road. The map labels for neighbourhoods are approximate. Directions follow changes in street names and geometry, without turn restrictions or a live traffic feed. Use for algorithm demonstrations only.

Fastest estimate minimizes travel time using assumed speeds of 30 km/h for major roads, 18 for residential roads, 10 for living streets and 22 for unclassified roads. Rush hour applies deterministic synthetic multipliers of 1, 1.7 and 3 to travel times. Orange and red overlays show delays on major roads. Shortest distance minimizes length regardless of traffic while still displaying the estimated time. The dashed alternative penalizes the primary segments during search and reports the original unpenalized time. Distances use a local planar approximation. The central `/routes` view remains available for individual road closures and algorithm comparison.

Data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) via [Geofabrik Western Zone](https://download.geofabrik.de/asia/india/western-zone/), OSM timestamp 2026-12-23T21:21:27Z. The derived database in apps/web/public/pune-city.txt is distributed under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Decode base64 then gunzip for JSON. Coordinates use integer microdegrees, longitude first. Each edge lists source index, target index, bidirectionality, name index and road class index.

To refresh, download the Western Zone PBF, install osmium in Python and run `python scripts/build_city.py western-zone-latest.osm.pbf apps/web/public/pune-city.txt`. To validate, install networkx and run `python scripts/check_city.py` from the root with Node 22.18+ and Python. Recheck sample indices after regenerating data.

### Reproducible city benchmark

Run `node --experimental-strip-types scripts/benchmark_city.mjs` from the repository root. With Node 24.24.0 in the development environment, the graph took 677 ms to decode and index. Each mode used the same 100 seeded pairs after five warmups. The times include the five disconnected queries. They cover one primary search and directions per query, excluding alternative calculation, rendering and network transfer.

| Mode | Connected pairs | Median | 95th percentile |
| --- | ---: | ---: | ---: |
| Fastest estimate | 95/100 | 11.1 ms | 40.5 ms |
| Simulated rush hour | 95/100 | 18.0 ms | 59.5 ms |
| Shortest distance | 95/100 | 9.6 ms | 30.9 ms |

The separate correctness check compares 102 queries with NetworkX using identical edges and weights. This tests search results, without validating street access rules or real journey times.

## Central Pune routing pilot

### Codespaces quick start

From the repository root, run `bash scripts/start-routes.sh` with Docker running. Open the printed URL on port 3002 at `/routes`. Keep the terminal running. Ctrl+C stops the two demo containers. This builds a standalone web app and API without touching existing Compose services or requiring npm and Python on the host. Node 22 is also included on the next dev container rebuild.

### Explore routes

Type part of a named road in either search field and select a result. Search uses a representative node on that road, so use the map for precise selection. Zoom in and scroll to explore smaller segments, then use Fit map to return. Purple shows an optional alternative found by doubling the cost of segments on the primary route for one additional A* search. Its displayed distance uses unmodified edge lengths. It can overlap the primary path and is not guaranteed to be the second shortest path. Time estimates assume constant speed without stops or traffic.

### Native setup

Open [Routes](http://localhost:3000/routes) after starting both services. The pilot runs independently of the satellite bundle, PostGIS and paid services.

From the repository root, in a Python virtual environment (tested on Python 3.12):

```sh
cd services/api
python -m pip install -r requirements-core.txt
python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

In a second terminal from the repository root:

```sh
cd apps/web
npm ci
npm run dev
```

Select Start or End and tap a road to use its nearer endpoint. Choose Close road and tap a segment to block both directions for this request. Tap it again to reopen. Reset restores the sample. Switch between A* and Dijkstra to see the order in which each algorithm settled nodes. The line shows the A* shortest path by distance. Toggle Basemap to show building footprints, green spaces and water polygons from the same OpenStreetMap extract. The map loads locally and supports up to 8× zoom.

- GET `/v1/routes/graph` returns longitude/latitude pairs keyed by node ID. Segments are indexed from zero, each storing origin, destination, bidirectional flag and road name.
- POST `/v1/routes` accepts e.g. `{"start":"2870389530","end":"769093226","closed":[1027]}`. Unknown IDs return 422, disconnected pairs return 404. Segment indices apply only to this snapshot.
- In services/api, install pytest and networkx for verification. Run `python -m pytest -q` then `python check_routes.py`. The latter checks 1,000 seeded pairs with zero to four closures against NetworkX using the same edge lengths. It checks search correctness, not map accuracy.
- The snapshot covers roughly three square kilometres of central Pune (2,279 nodes, 2,508 segments and 96 named roads). It excludes minor access roads, paths and ways outside the rectangle. Some endpoints cannot connect within the pilot. The importer handles basic one-way tags and access filters, omits turn restrictions and does not model all driving rules. For experiments only.
- Road database and basemap © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), distributed under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). [Source XML](https://api.openstreetmap.org/api/0.6/map?bbox=73.849,18.511,73.865,18.527). Download as pune.osm and run `python scripts/import_roads.py pune.osm services/api/pune-roads.json` and `python scripts/build_basemap.py pune.osm apps/web/public/pune-base.svg` from the repository root. Both files must use the same bounds. The basemap includes closed ways only, so complex multipolygons can be missing. A fresh download can change IDs, connectivity and test results. Update the sample and fixtures when refreshing.

## December 2026 update

The published dashboard includes Sentinel-2 L2A RGB and NDVI for December 19 and 21, 2026. The earlier date is selected first because 95.0% of the pilot passed the optical mask, compared with 18.4% on December 21. RGB includes clouds. Only cells with Sentinel scene classification 4, 5 or 6 and valid red/NIR reflectance contribute to NDVI. Avoid interpreting changes between differently masked dates as land conversion. These scenes have no thermal measurements or new land-cover predictions. Select January or February 2021 to access the original model, heat and change layers.

For a local copy, extract the December add-on in the same repository root as the historical bundle, or run `python scripts/add_december.py` after the historical build with the ingestion dependencies installed. Recheck with `python scripts/check_atlas.py`. The add-on uses fixed public AWS COGs for tile 43QCA, not a live feed. Contains modified Copernicus Sentinel data (2026).

The Vercel deployment is a public snapshot. It uses a packaged bounding box, precomputed model outputs and bundled data. PostGIS, Ollama and training on uploaded CSVs are local features. The deployment was uploaded separately from Git. To reproduce it, stage services/api with requirements-core.txt as requirements.txt and the generated data directory alongside main.py, then deploy the FastAPI project. Deploy apps/web as Next.js with API_URL set to the API origin. Never include .env files in uploads. Source changes and regenerated data need a new deployment.

## Historical atlas

Explore two dry-season Sentinel-2 observations of the Pune area, inspect local vegetation and Landsat surface heat, and compare a land-cover classifier with two reference maps. This historical research demo uses a rectangular pilot (73.70–74.00 E, 18.40–18.70 N). The rectangle is approximate. Do not use it as a municipal boundary or for emergency decisions.

## Start locally

Use Docker Desktop with Compose, Git and a WebGL-capable browser. Keep the forwarded ports private. The project has no paid API dependency.

1. Open the repository root. If you already have a database, keep its existing .env and volume. For a new installation, copy .env.example to .env and choose a local URL-safe POSTGRES_PASSWORD before the initial startup.
2. Extract the supplied Pune-Atlas-2021.zip in the repository root. Confirm that data/atlas.json, data/terrain and data/<version> are directly inside the repository. Alternatively run the rebuild instructions below.
3. Run the following commands in PowerShell. The first command does nothing if you already have an environment file. The Python integrity check is optional when using the prebuilt bundle.

~~~powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
python scripts/check_atlas.py
docker compose up --build -d
docker compose ps
~~~

Open [Pune explorer](http://localhost:3000), [API documentation](http://localhost:8000/docs) or [readiness](http://localhost:8000/readyz). In Codespaces open forwarded port 3000. The API reads the mounted data directory on demand. Refresh the page after replacing the data. A missing atlas leaves CSV analysis and catalogue search available. To stop without deleting database data, use `docker compose down`.

### Rebuild from public source data

Use Python 3.12 in a fresh virtual environment. On Windows use .venv/Scripts/python.exe in place of .venv/bin/python. The first build needs access to public AWS and Microsoft Planetary Computer assets, including byte-range requests. On restrictive networks use the verified bundle. No source imagery, SAS tokens, fitted pickles or credentials belong in Git.

~~~sh
python -m venv .venv
.venv/bin/python -m pip install -r scripts/requirements-ingest.txt
.venv/bin/python scripts/build_atlas.py
.venv/bin/python scripts/check_atlas.py
~~~

The builder reads fixed source windows, trains outside HTTP requests, generates a versioned directory and switches the manifest only after both observations pass coverage checks. It keeps previous versions. Use one writer. An optional --cache directory accepts source GeoTIFFs named by the keys printed by the builder plus .tif. Prepopulate data/terrain for disconnected rebuilds. The older scripts/ingest_pune.py produces a single NDVI overlay for the legacy products API only.

## Explore the pilot

- Switch dates, change opacity, enable terrain, pan and zoom. Elevation uses cached Mapzen Terrarium tiles at zoom 8–10 with 1.5× vertical exaggeration. For display only, elevations more than 250 m from the local 5 × 5 median are replaced with that median to suppress isolated spikes. Terrain is approximate. Recenter restores the pilot extent.
- Select true colour, NDVI, surface heat, predicted cover, maximum class probability or NDVI change. Dark gaps indicate masked cells. Click to inspect pixel values and 16 × 16 block means with separate optical and thermal sample counts.
- NDVI change uses February 3 minus January 24 on common clear cells only. These are two historical scenes, not seasonal composites or evidence of long-term land conversion. The first Landsat observation predates its optical scene by six days.
- Download the report with sources, timestamps, asset hashes, confusion matrices, paired change and the selected point. Sources & downloads provides training CSV and a five-band EPSG:4326 GeoTIFF. Bands are NDVI, NDBI, class ID, maximum probability and surface temperature in °C. NaN means missing. IDs 0–3 correspond to vegetation, built, water and other.
- The CSV lab accepts up to 2,000 rows / 500 KB with lat,lon,valid and optional red,nir,swir,lst_dn,vv_before_db,vv_after_db,label. Use valid=1 for QA-approved samples, reflectance in [0,1], and comparable VV dB pairs. The optional SAR threshold is exploratory and cannot establish flooding. CSV training uses a separate spatial split and smaller feature set. Its scores will differ from the atlas.
- The live scene catalogue only queries metadata. Selecting dates there does not rebuild the historical atlas.

## Data and evaluation

| Sentinel-2 | Landsat 8 | Optical coverage | Held-out cells | WorldCover macro F1 | Esri macro F1 |
| --- | --- | ---: | ---: | ---: | ---: |
| 2021-01-24 | 2021-01-18 | 73.8% | 42,811 | 0.660 | 0.581 |
| 2021-02-03 | 2021-02-03 | 76.0% | 46,557 | 0.672 | 0.548 |

These results come from atlas d05e871eab14452c. Each Random Forest uses 80 trees, seed 42 and 40,000 training cells sampled from columns 0–375. Columns 376–383 are excluded. Columns 384–511 form the eastern holdout. Features are visible, NIR and SWIR reflectance, NDVI and NDBI. Labels are collapsed to four broad groups, including cropland in vegetation. The Esri comparison map is excluded from training. Both maps share satellite inputs, so scores measure map agreement. No independent field labels were available. The bare/other class is unreliable, with February IoU 0.113 against WorldCover and zero against Esri. Confidence is uncalibrated. For separately collected labels matched to a CSV lab report, run `python scripts/evaluate_independent.py report.json reference.csv` with lat,lon,label.

The 512 × 512 grid uses nearest-neighbour resampling for categorical masks and bilinear resampling for continuous bands. The masks are applied on the output grid, so mixed or cloud-edge pixels can remain. Grids are geographic, not equal-area. Heat is land surface temperature, not air temperature.

### Sources and attribution

- Contains modified Copernicus Sentinel data (2021), [Sentinel-2 L2A](https://registry.opendata.aws/sentinel-2-l2a-cogs/) tile 43QCA. Retain SCL 4, 5, 6, use 0.0001 scaling for the selected original scenes.
- USGS Landsat 8 Collection 2 Level 2, path 147 row 047. Reject [QA_PIXEL bits 0–5](https://www.usgs.gov/landsat-missions/landsat-collection-2-quality-assessment-bands) and zero fill. Convert ST_B10 using [DN × 0.00341802 + 149 K](https://www.usgs.gov/faqs/why-are-fill-values-and-scaling-factors-landsat-collection-2-level-2-products-different-those) and subtract 273.15.
- Adapted from [ESA WorldCover 2021 v200](https://esa-worldcover.org/en/data-access) and [Esri, Impact Observatory and Microsoft annual land cover](https://planetarycomputer.microsoft.com/dataset/io-lulc-annual-v02), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Derived classes and statistical comparisons are TerraMind outputs.
- [Mapzen terrain tiles via AWS Open Data](https://registry.opendata.aws/terrain-tiles/). Preserve source credits on redistribution.

## Architecture and checks

Next.js proxies same-origin requests to FastAPI. PostGIS supplies the pilot polygon and point-in-polygon queries. Raster inspection reads bounded binary windows from the read-only data mount. GET /v1/atlas returns the manifest, /v1/atlas/point takes lat and lon, /v1/atlas/file takes version, index and name, and /v1/atlas/terrain takes z, x and y. Additional endpoints include /healthz, /readyz, /v1/areas, /v1/inspect, /v1/layers, /v1/products, /v1/scenes, POST /v1/analyze and POST /v1/assistant.

Optional local AI uses Ollama. Run `ollama pull qwen2.5:0.5b` on the host. Set OLLAMA_MODEL=qwen2.5:0.5b and OLLAMA_URL=http://host.docker.internal:11434 in .env if that endpoint is reachable from Docker Desktop. Restart the API with `docker compose up -d api`. Keep Ollama private. Generated answers may be wrong. Check the dated observations.

Compose enables CSV training by default. Set INSTALL_ML=0 for a smaller API image when package downloads are blocked. The precomputed atlas still works. For tests install services/api/requirements.txt and run `python -m unittest discover -s tests -v` from services/api. From apps/web run `npm install`, `npm run typecheck` and `npm run build`. The atlas builder runs separately from the API. This setup targets private local use and does not include authentication, public hosting or live flood forecasting.

## Web preview

The city view lets you select the primary or alternative route for playback and directions. For the central pilot, Vercel runs the TypeScript engine inside the Next.js route handler with spherical distances and the same graph as FastAPI. Local development still proxies to FastAPI by default.

When uploading only apps/web, first run `node prepare-pilot.mjs` inside that folder from a full checkout. Include the resulting public/pilot-graph.json in the deployment files. It is generated from services/api/pune-roads.json and is ignored by Git. On Vercel, the build checks that the staged file exists. Deploying this web preview does not alter the Python service.

To reproduce the parity test, run FastAPI on port 8000 and start the web app with `BUNDLED_ROUTES=1 npm run dev` on port 3000. From the repository root run `python scripts/check_preview.py` with httpx installed. It compares graph data, reachability and shortest distances for 100 seeded requests and checks four invalid closures.
