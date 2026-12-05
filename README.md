# TerraMind AI — Pune pilot

Phase 1 foundation: interactive MapLibre map, Next.js frontend, FastAPI API, spatial PostGIS queries and local Docker Compose. No ML or satellite observations yet. The pilot bounds are approximate, not municipal boundaries. MapLibre demo basemap is for development only; use an approved provider before production.

## Run locally
Install Docker Desktop with Compose. Copy .env.example to .env (PowerShell: Copy-Item .env.example .env), then run:
    
    docker compose up --build

Visit http://localhost:3000 and API docs at http://localhost:8000/docs. The map requires internet access to load demo tiles. Clicking the map queries the spatial database. Tilt is a camera angle, not actual terrain. Database initialization occurs on a new volume.

## Tests
From services/api, install requirements.txt, then run python -m unittest discover -s tests -v. Tests mock the database; real PostGIS verification requires Compose. Frontend: npm install, npm run build in apps/web. CI runs API tests and the frontend build on pushes.

## API
- GET /healthz
- GET /readyz — checks PostGIS
- GET /v1/areas — returns spatial geometry
- GET /v1/inspect?lat=18.52&lon=73.85 — parameterized point query
- GET /v1/layers — empty until real data ingested

- GET /v1/scenes?start=2025-01-01&end=2025-01-31 — real Copernicus Sentinel-2 catalogue metadata (internet required; no raster download)

## Next milestone
Ingest a genuine Sentinel-2 scene, record provenance and cloud masks, compute NDVI, add raster tiles, train and spatially evaluate a land-cover baseline. See the [Notion blueprint](https://app.notion.com/p/42d4b37a0a8c814b83bed448cadacd7a).

## GitHub Codespaces
Create a Codespace using the repository's Code → Codespaces menu only if your account has available included usage. Keep forwarded ports private. In the terminal run `docker compose up --build`; open forwarded port 3000. Stop the Codespace when finished. No paid resources are required for local Docker development.


## Analysis lab (research prototype)
The app now accepts a QA-screened CSV (max 2,000 rows / 500 KB) with required
`lat,lon,valid` columns and optional `red,nir,swir,lst_dn,vv_before_db,vv_after_db,label`.
Coordinates must be inside the Pune pilot. Valid is 1 for approved samples, 0 for masked
samples. Reflectance is scaled 0–1, not raw DN; thermal DN is Landsat Collection 2
ST_B10, SAR is comparable VV dB, labels are vegetation/built/water/other.
Enter actual dataset/scene identifiers and acquisition or composite-start date.
The included `scripts/earth_engine_export.js` exports Sentinel-2/WorldCover samples
using an eligible Earth Engine research account; it has not been executed here.
No data is fabricated or downloaded automatically. For temperature, supply QA-masked
Landsat ST_B10 (USGS scale 0.00341802 +149 K); for SAR, supply co-registered
before/after VV observations from comparable acquisitions. The heuristic flags
a drop of at least 3 dB and after-event VV <= -17 dB; not validated flood extent.
It does not remove permanent water, radar shadows or other confounders.
The UI maps sample points (not continuous raster tiles), computes NDVI and LST,
optionally trains a small CPU Random Forest with spatial-block holdout, displays
metrics and exports JSON with source and results. The assistant is a deterministic
evidence summary, not a generative LLM. Models are in-memory research runs;
no independent Pune evaluation, artifact registry, or production accuracy claim.
3D uses public Mapzen/AWS Terrarium elevation tiles; internet required.
See the [AWS terrain registry](https://registry.opendata.aws/terrain-tiles/) and
[USGS scaling guide](https://www.usgs.gov/faqs/how-do-i-use-scale-factor-landsat-level-2-science-products).
