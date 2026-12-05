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
