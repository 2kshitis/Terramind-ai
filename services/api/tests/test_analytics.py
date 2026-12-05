import unittest
from fastapi.testclient import TestClient
from main import app

class AnalysisTests(unittest.TestCase):
    def test_physics_and_qa(self):
        r=TestClient(app).post("/v1/analyze",json={"csv_text":"lat,lon,valid,red,nir,swir,lst_dn,vv_before_db,vv_after_db\n18.5,73.8,1,0.2,0.6,0.3,45000,-10,-18\n18.5,73.8,0,0.2,0.6,0.3,45000,-10,-18","provenance":"unit test fixture","date":"2025-01-01"})
        self.assertEqual(r.status_code,200)
        d=r.json()
        self.assertAlmostEqual(d["summary"]["ndvi"]["mean"],.5)
        self.assertEqual(d["summary"]["flood_candidates"],1)
        self.assertEqual(len(d["geojson"]["features"]),1)
    def test_outside(self):
        r=TestClient(app).post("/v1/analyze",json={"csv_text":"lat,lon,valid\n0,0,1","provenance":"unit test fixture","date":"2025-01-01"})
        self.assertEqual(r.status_code,422)
    def test_model(self):
        rows=["lat,lon,valid,red,nir,swir,label"]
        for i in range(8):
            for j in range(6):
                rows.append(f"{18.405+i*.025},{73.705+j*.001},1,"+("0.2,0.7,0.25,vegetation" if j%2 else "0.5,0.2,0.7,built"))
        r=TestClient(app).post("/v1/analyze",json={"csv_text":"\n".join(rows),"provenance":"synthetic unit test only","date":"2025-01-01","train":True})
        self.assertEqual(r.status_code,200)
        self.assertGreater(r.json()["metrics"]["test_count"],0)
