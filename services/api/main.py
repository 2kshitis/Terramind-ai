from datetime import date
import httpx
import os
import json
from fastapi import FastAPI, HTTPException, Query

app = FastAPI(title="TerraMind API", version="0.1.0")
from analytics import router
app.include_router(router)
from advanced import router as advanced_router
from advanced import atlas, LAYERS
app.include_router(advanced_router)
from routing import router as routing_router
app.include_router(routing_router)
BBOX = [73.7, 18.4, 74.0, 18.7]

def connect():
    import psycopg
    return psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3)

@app.get("/healthz")
def health():
    return {"status": "ok"}

@app.get("/readyz")
def ready():
    if os.getenv("VERCEL"):
        if not atlas()["available"]:
            raise HTTPException(503, "Atlas unavailable")
        return {"status":"ready","mode":"bundled"}
    try:
        with connect() as conn:
            conn.execute("SELECT PostGIS_Version()").fetchone()
        return {"status": "ready"}
    except Exception:
        raise HTTPException(503, "Spatial database unavailable")

@app.get("/v1/areas")
def areas():
    if os.getenv("VERCEL"):
        w,s,e,n=BBOX
        return [{"id":"pune","name":"Pune pilot","geometry":{"type":"Polygon","coordinates":[[[w,s],[w,n],[e,n],[e,s],[w,s]]]}}]
    try:
        with connect() as conn:
            rows = conn.execute("SELECT id,name,ST_AsGeoJSON(geom) FROM areas ORDER BY id").fetchall()
        return [{"id": r[0], "name": r[1], "geometry": json.loads(r[2])} for r in rows]
    except Exception:
        raise HTTPException(503, "Spatial database unavailable")

@app.get("/v1/inspect")
def inspect(lat: float = Query(ge=-90, le=90), lon: float = Query(ge=-180, le=180)):
    if os.getenv("VERCEL"):
        inside = BBOX[0]<=lon<=BBOX[2] and BBOX[1]<=lat<=BBOX[3]
        return {"latitude":lat,"longitude":lon,"area_id":"pune" if inside else None,"observations":[]}
    try:
        with connect() as conn:
            row = conn.execute("SELECT id FROM areas WHERE ST_Covers(geom,ST_SetSRID(ST_MakePoint(%s,%s),4326)) LIMIT 1",(lon,lat)).fetchone()
        return {"latitude":lat,"longitude":lon,"area_id":row[0] if row else None,"observations":[]}
    except Exception:
        raise HTTPException(503, "Spatial database unavailable")

@app.get("/v1/layers")
def layers():
    metadata = atlas()
    return {"layers": LAYERS if metadata["available"] else [], "version": metadata.get("version")}


@app.get("/v1/scenes")
def scenes(start: date, end: date, limit: int = Query(default=10, ge=1, le=30)):
    if end < start or (end-start).days > 366:
        raise HTTPException(422, "Choose an ordered date range of at most 366 days")
    try:
        response = httpx.get("https://stac.dataspace.copernicus.eu/v1/search", params={
            "collections": "sentinel-2-l2a", "bbox": ",".join(map(str,BBOX)),
            "datetime": f"{start}T00:00:00Z/{end}T23:59:59Z", "limit": limit
        }, timeout=15)
        response.raise_for_status()
        items = response.json()["features"]
        return {"source":"Copernicus Data Space STAC", "collection":"sentinel-2-l2a",
                "scenes":[{"id": item["id"], "datetime":item["properties"].get("datetime"),
                           "cloud_cover":item["properties"].get("eo:cloud_cover")}
                          for item in items[:limit]]}
    except (httpx.HTTPError, ValueError, KeyError, TypeError):
        raise HTTPException(502, "Satellite catalogue temporarily unavailable")
