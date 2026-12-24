"""Compare FastAPI on port 8000 to Next.js on port 3000 with BUNDLED_ROUTES=1."""

import httpx, random, math

r = random.Random(24)
with httpx.Client(trust_env=False) as client:
    a = "http://127.0.0.1:8000/v1/routes"
    b = "http://127.0.0.1:3000/api/routes"
    g = client.get(a + "/graph").json()
    assert g == client.get(b).json()
    for i in range(100):
        x, y = r.sample(list(g["points"]), 2)
        body = dict(start=x, end=y, closed=r.sample(range(len(g["edges"])), i % 10))
        p, q = [client.post(url, json=body) for url in (a, b)]
        assert p.status_code == q.status_code and p.status_code in (200, 404)
        if p.status_code == 200:
            assert math.isclose(p.json()["metres"], q.json()["metres"], abs_tol=1e-6)
            assert not set(q.json()["segments"]).intersection(body["closed"])
    for val in [True, -1, len(g["edges"]), "1"]:
        assert (
            client.post(b, json=dict(start=x, end=y, closed=[val])).status_code == 422
        )
    print("100 route comparisons and 4 invalid cases passed")
