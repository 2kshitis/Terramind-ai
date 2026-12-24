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
    assert 1027 in initial["segments"]
    detour = client.post("/v1/routes", json={**sample, "closed": [1027]}).json()
    assert detour["metres"] > initial["metres"]
    assert 1027 not in detour["segments"]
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
        client.post("/v1/routes", json={**sample, "start": "247636998"}).status_code
        == 404
    )


def test_same_point_and_algorithms():
    a, b = sample.values()
    assert search(a, a, set(), True)["metres"] == 0
    for start, end in [(a, b), (b, a)]:
        for closed in (set(), {1027}):
            assert (
                search(start, end, closed, True)["metres"]
                == search(start, end, closed, False)["metres"]
            )


def test_alternative_respects_closures_and_real_distance():
    from routing import metres

    for closed in ([], [1027]):
        result = client.post("/v1/routes", json={**sample, "closed": closed}).json()
        other = result["alternative"]
        assert other["segments"] != result["segments"]
        assert set(closed).isdisjoint(other["segments"])
        assert other["metres"] >= result["metres"]
        path = other["path"]
        assert path[0] == sample["start"] and path[-1] == sample["end"]
        assert other["metres"] == sum(metres(a, b) for a, b in zip(path, path[1:]))
    same = {**sample, "end": sample["start"]}
    assert client.post("/v1/routes", json=same).json()["alternative"] is None


def test_wider_network_reconnects_previous_boundary_trip():
    response = client.post("/v1/routes", json={**sample, "start": "678442766"})
    assert response.status_code == 200
    assert response.json()["path"][0] == "678442766"
