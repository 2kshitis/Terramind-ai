import os
import json
from fastapi import FastAPI, HTTPException, Query

app = FastAPI(title="TerraMind API", version="0.1.0")
BBOX = [73.7, 18.4, 74.0, 18.7]

def connect():
    import psycopg
    return psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3)

@app.get("/healthz")
def health():
    return {"status": "ok"}

@app.get("/readyz")
def ready():
    try:
        with connect() as conn:
            conn.execute("SELECT PostGIS_Version()").fetchone()
        return {"status": "ready"}
    except Exception:
        raise HTTPException(503, "Spatial database unavailable")

@app.get("/v1/areas")
def areas():
    try:
        with connect() as conn:
            rows = conn.execute("SELECT id,name,ST_AsGeoJSON(geom) FROM areas ORDER BY id").fetchall()
        return [{"id": r[0], "name": r[1], "geometry": json.loads(r[2])} for r in rows]
    except Exception:
        raise HTTPException(503, "Spatial database unavailable")

@app.get("/v1/inspect")
def inspect(lat: float = Query(ge=-90, le=90), lon: float = Query(ge=-180, le=180)):
    try:
        with connect() as conn:
            row = conn.execute("SELECT id FROM areas WHERE ST_Covers(geom,ST_SetSRID(ST_MakePoint(%s,%s),4326)) LIMIT 1",(lon,lat)).fetchone()
        return {"latitude":lat,"longitude":lon,"area_id":row[0] if row else None,"observations":[]}
    except Exception:
        raise HTTPException(503, "Spatial database unavailable")

@app.get("/v1/layers")
def layers():
    return {"layers": [], "status": "Satellite and ML layers not yet ingested"}
