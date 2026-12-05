import unittest
from unittest.mock import patch, MagicMock
from fastapi.testclient import TestClient
from main import app

class ApiTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
    def test_health(self):
        self.assertEqual(self.client.get("/healthz").json(), {"status":"ok"})
    def test_invalid_latitude(self):
        self.assertEqual(self.client.get("/v1/inspect?lat=91&lon=73").status_code,422)
    def test_unavailable_database(self):
        with patch("main.connect", side_effect=RuntimeError):
            self.assertEqual(self.client.get("/readyz").status_code,503)
    def test_inspect(self):
        with patch("main.connect") as connect:
            conn = connect.return_value.__enter__.return_value
            conn.execute.return_value.fetchone.return_value = ("pune",)
            self.assertEqual(self.client.get("/v1/inspect?lat=18.52&lon=73.85").json()["area_id"],"pune")
            self.assertEqual(conn.execute.call_args.args[1],(73.85,18.52))
    def test_no_fake_layers(self):
        self.assertEqual(self.client.get("/v1/layers").json()["layers"],[])

    def test_scene_dates(self):
        self.assertEqual(self.client.get("/v1/scenes?start=2025-02-01&end=2025-01-01").status_code,422)
    def test_scene_catalogue(self):
        with patch("main.httpx.get") as get:
            get.return_value.json.return_value = {"features":[{"id":"test-scene","properties":{"datetime":"2025-01-01T00:00:00Z","eo:cloud_cover":12}}]}
            r = self.client.get("/v1/scenes?start=2025-01-01&end=2025-01-31")
            self.assertEqual(r.status_code,200)
            self.assertEqual(r.json()["scenes"][0]["cloud_cover"],12)
            self.assertEqual(get.call_args.kwargs["params"]["bbox"],"73.7,18.4,74.0,18.7")
    def test_scene_network_failure(self):
        import httpx
        with patch("main.httpx.get", side_effect=httpx.ReadTimeout("timeout")):
            self.assertEqual(self.client.get("/v1/scenes?start=2025-01-01&end=2025-01-31").status_code,502)
