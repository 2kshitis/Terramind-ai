import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from fastapi.testclient import TestClient
from advanced import CELL
from main import app


class AtlasTests(unittest.TestCase):
    def setUp(self):
        root = TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.path = Path(root.name)
        self.enterContext(patch("advanced.DATA", self.path))
        self.client = TestClient(app)
        self.version = "0123456789abcdef"

    def publish(self):
        observations = []
        for i in range(2):
            folder = self.path / self.version / str(i)
            folder.mkdir(parents=True)
            (folder / "cells.bin").write_bytes(
                CELL.pack(0.5, -0.2, 0, 0.8, 32 + i)
                + CELL.pack(*([float("nan")] * 5)) * 3
            )
            observations.append(
                dict(
                    date=str(i),
                    heat_date=str(i),
                    metrics={"worldcover": {"classes": ["vegetation"]}},
                )
            )
        (self.path / "atlas.json").write_text(
            json.dumps(
                dict(
                    size=2,
                    version=self.version,
                    bbox=[73.7, 18.4, 74, 18.7],
                    observations=observations,
                )
            )
        )

    def test_no_data(self):
        self.assertFalse(self.client.get("/v1/atlas").json()["available"])
        self.assertEqual(
            self.client.get("/v1/atlas/point?lat=18.5&lon=73.8").status_code, 404
        )

    def test_point_and_mask(self):
        self.publish()
        url = "/v1/atlas/point"
        nw = self.client.get(url + "?lat=18.7&lon=73.7").json()["observations"]
        self.assertEqual(nw[0]["cover"], "vegetation")
        self.assertEqual(nw[1]["heat"], 33)
        se = self.client.get(url + "?lat=18.4&lon=74").json()["observations"][0]
        self.assertIsNone(se["ndvi"])
        self.assertEqual(se["grid_ndvi"], 0.5)
        self.assertEqual(se["ndvi_count"], 1)
        self.assertEqual(self.client.get(url + "?lat=19&lon=74").status_code, 422)

    def test_asset_limits(self):
        for version, index, name in [
            ("../x", 0, "ndvi"),
            (self.version, 4, "rgb"),
            (self.version, 1, "cells.bin"),
        ]:
            self.assertEqual(
                self.client.get(
                    "/v1/atlas/file",
                    params=dict(version=version, index=index, name=name),
                ).status_code,
                422,
            )

    def test_december_is_optional_and_has_no_heat_or_predictions(self):
        self.publish()
        version = "d23ba20703081de2"
        dates = ["2026-12-19","2026-12-21"]
        for index in (2,3):
            folder = self.path / version / str(index)
            folder.mkdir(parents=True)
            (folder/"cells.bin").write_bytes(CELL.pack(.25,*([float("nan")]*4))*4)
        (self.path/"december.json").write_text(json.dumps({
            "version":version, "observations":[{"date":day,"optical":True} for day in dates]
        }))
        result = self.client.get("/v1/atlas/point?lat=18.5&lon=73.8").json()
        self.assertEqual(len(result["observations"]),4)
        for row in result["observations"][2:]:
            self.assertEqual(row["ndvi"],.25)
            self.assertIsNone(row["heat"])
            self.assertIsNone(row["cover"])
