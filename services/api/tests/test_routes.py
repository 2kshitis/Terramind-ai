from fastapi.testclient import TestClient
from main import app
from routing import graph, search

client = TestClient(app)
sample = {"start": "2870389530", "end": "769093226"}


def test_network_and_detour():
    assert client.get("/v1/routes/graph").json() == graph
    initial = client.post("/v1/routes", json=sample).json()
    assert round(initial["metres"]) == 1259
    assert len(initial["visited"]) < len(initial["dijkstra"])
    assert 467 in initial["segments"]
    detour = client.post("/v1/routes", json={**sample, "closed": [467]}).json()
    assert detour["metres"] > initial["metres"]
    assert 467 not in detour["segments"]
    assert client.post("/v1/routes", json=sample).json() == initial


def test_invalid_and_disconnected():
    for bad in (
        {"start": "missing"},
        {"closed": [-1]},
        {"closed": [True]},
        {"closed": [0] * 33},
        {"closed": [len(graph["edges"])]},
    ):
        assert client.post("/v1/routes", json={**sample, **bad}).status_code == 422
    assert (
        client.post("/v1/routes", json={**sample, "start": "678442766"}).status_code
        == 404
    )


def test_same_point_and_algorithms():
    a, b = sample.values()
    assert search(a, a, set(), True)["metres"] == 0
    for start, end in [(a, b), (b, a)]:
        for closed in (set(), {467}):
            assert (
                search(start, end, closed, True)["metres"]
                == search(start, end, closed, False)["metres"]
            )
