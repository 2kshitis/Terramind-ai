"""Optional reproducible cross-check. Install networkx in the test environment."""

from math import isclose
from random import Random
import networkx as nx
from routing import graph, metres, search


def check():
    rng = Random(2027)
    roads = nx.MultiDiGraph()
    for i, (a, b, both, _) in enumerate(graph["edges"]):
        roads.add_edge(a, b, key=i, weight=metres(a, b))
        if both:
            roads.add_edge(b, a, key=i, weight=metres(a, b))
    nodes = sorted(roads)
    largest = max(nx.strongly_connected_components(roads), key=len)
    print(f"Mutually reachable core: {len(largest)}/{len(nodes)} nodes")
    reached = 0
    for trial in range(1000):
        a, b = rng.sample(nodes, 2)
        closed = set(rng.sample(range(len(graph["edges"])), trial % 5))
        view = nx.subgraph_view(roads, filter_edge=lambda u, v, k: k not in closed)
        expected = nx.single_source_dijkstra_path_length(view, a).get(b)
        reached += expected is not None
        for astar in (True, False):
            result = search(a, b, closed, astar)
            if expected is None:
                assert result is None
            else:
                assert isclose(result["metres"], expected, abs_tol=1e-6)
                assert closed.isdisjoint(result["segments"])
    print(
        f"1000 pairs matched NetworkX: {reached} reachable, {1000-reached} unreachable"
    )


if __name__ == "__main__":
    check()
