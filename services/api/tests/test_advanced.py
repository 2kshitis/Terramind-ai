import unittest
from unittest.mock import patch
from pathlib import Path
from tempfile import TemporaryDirectory
from fastapi.testclient import TestClient
from main import app
class AdvancedTests(unittest.TestCase):
    def test_empty_products(self):
        with TemporaryDirectory() as d,patch("advanced.DATA",Path(d)):
            self.assertFalse(TestClient(app).get("/v1/products").json()["available"])
            self.assertEqual(TestClient(app).get("/v1/products/ndvi.png").status_code,404)
    def test_unconfigured_llm(self):
        with patch.dict("os.environ",{"OLLAMA_URL":""}):
            self.assertEqual(TestClient(app).post("/v1/assistant",json={"question":"What is NDVI?"}).status_code,503)
