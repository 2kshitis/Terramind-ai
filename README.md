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
