"""NetworkX-based circuit net & parallel-branch reasoner (Section 03 & Section 06).

Pure structural analysis on reviewed DiagramGraph objects:
- Distinguishes flow/wire edges from measurement (`measures_across`) and boundary (`structural_boundary`) edges.
- Explicitly separates `unresolved` edges so they are never asserted as confirmed parallel/series paths.
- Computes resistor groups sharing the same two distinct junction/net neighbors.
"""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field

import networkx as nx

from app.models.schemas import DiagramEdge, DiagramGraph


_WIRE_FLOW_TYPES = {"electrical_connection", "current_flow"}


@dataclass
class CircuitNetAnalysis:
    revision: int
    checked_edge_count: int
    unresolved_edge_ids: list[str] = field(default_factory=list)
    parallel_groups: list[list[str]] = field(default_factory=list)
    branch_neighbors: dict[str, list[str]] = field(default_factory=dict)


def analyze_circuit_nets(graph: DiagramGraph) -> CircuitNetAnalysis:
    """Analyze confirmed wire topology without inferring current direction from page position."""
    g = nx.Graph()
    for n in graph.nodes:
        g.add_node(n.id, role=n.role)

    unresolved_ids: list[str] = []
    checked_count = 0
    for e in graph.edges:
        if e.edge_type not in _WIRE_FLOW_TYPES:
            continue
        if e.review_state == "unresolved":
            unresolved_ids.append(e.id or f"{e.source}->{e.target}")
            continue
        g.add_edge(e.source, e.target, edge_id=e.id, edge_type=e.edge_type)
        if e.review_state == "checked":
            checked_count += 1

    # Group resistor nodes that share the exact same unordered pair of distinct non-resistor neighbors
    resistor_pairs: dict[tuple[str, str], list[str]] = defaultdict(list)
    branch_neighbors: dict[str, list[str]] = {}
    for n in graph.nodes:
        if n.role != "resistor":
            continue
        nbrs = sorted(g.neighbors(n.id))
        branch_neighbors[n.id] = nbrs
        if len(nbrs) == 2:
            resistor_pairs[(nbrs[0], nbrs[1])].append(n.id)

    parallel_groups = [sorted(group) for group in resistor_pairs.values() if len(group) >= 2]
    parallel_groups.sort()

    return CircuitNetAnalysis(
        revision=graph.revision,
        checked_edge_count=checked_count,
        unresolved_edge_ids=unresolved_ids,
        parallel_groups=parallel_groups,
        branch_neighbors=branch_neighbors,
    )


def find_parallel_peers(graph: DiagramGraph, node_id: str) -> list[str]:
    """Return other resistor node IDs sharing the exact same two distinct junctions as `node_id`."""
    analysis = analyze_circuit_nets(graph)
    for group in analysis.parallel_groups:
        if node_id in group:
            return [nid for nid in group if nid != node_id]
    return []
