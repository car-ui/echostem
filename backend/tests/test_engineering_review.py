"""Acceptance tests for the 29 December 2026 Engineering Review (Sections 01, 02, 03)."""
from __future__ import annotations

import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.main import app
from app.models.schemas import BilingualText, DiagramEdge, DiagramGraph, DiagramNode, EdgeCreateRequest, EdgeUpdateRequest, TutorRequest
from app.services.pack_store import PackStore, RevisionConflictError

client = TestClient(app)

EVAL_DIR = Path(__file__).resolve().parents[2] / "eval"
if str(EVAL_DIR) not in sys.path:
    sys.path.insert(0, str(EVAL_DIR))

from run import score_diagram  # noqa: E402


def _make_legacy_store(tmp_path: Path) -> PackStore:
    src = Path(__file__).resolve().parents[1] / "app" / "data" / "ncert_packs"
    store = PackStore(packs_dir=src, overlays_dir=tmp_path)
    return store


def test_legacy_pack_migration_populates_stable_edge_ids_and_revision(tmp_path: Path):
    store = _make_legacy_store(tmp_path)
    pack = store.get_pack("ncert-10-electricity")
    assert pack is not None
    circuit = next(e for e in pack.elements if isinstance(e, DiagramGraph) and e.id == "elec-parallel-circuit")
    assert circuit.revision >= 1
    assert len(circuit.edges) > 0
    assert all(e.id for e in circuit.edges)
    assert len({e.id for e in circuit.edges}) == len(circuit.edges)


def test_edge_repair_add_reconnect_reverse_delete_and_stale_conflict(tmp_path: Path):
    store = _make_legacy_store(tmp_path)
    pack = store.get_pack("ncert-10-electricity")
    assert pack is not None
    circuit = next(e for e in pack.elements if isinstance(e, DiagramGraph) and e.id == "elec-parallel-circuit")
    orig_rev = circuit.revision
    orig_count = len(circuit.edges)

    # 1. Add missing wire
    added = store.add_diagram_edge(
        pack.id,
        circuit.id,
        EdgeCreateRequest(
            source="battery",
            target="resistor_r1",
            edge_type="electrical_connection",
            relation_en="test wire",
            relation_hi="परीक्षण तार",
            direction="forward",
            review_state="checked",
            expected_revision=orig_rev,
        ),
    )
    assert added is not None
    assert added.revision == orig_rev + 1
    assert len(added.edges) == orig_count + 1
    new_edge_id = added.edges[-1].id
    assert new_edge_id is not None

    # 2. Stale edit with old expected_revision MUST raise RevisionConflictError (409)
    with pytest.raises(RevisionConflictError):
        store.update_diagram_edge_by_id(
            pack.id,
            circuit.id,
            new_edge_id,
            EdgeUpdateRequest(review_state="unresolved", expected_revision=orig_rev),
        )

    # 3. Reconnect endpoint & mark unresolved using current revision
    reconnected = store.update_diagram_edge_by_id(
        pack.id,
        circuit.id,
        new_edge_id,
        EdgeUpdateRequest(target="resistor_r2", review_state="unresolved", expected_revision=added.revision),
    )
    assert reconnected is not None
    assert reconnected.revision == orig_rev + 2
    target_edge = next(e for e in reconnected.edges if e.id == new_edge_id)
    assert target_edge.target == "resistor_r2"
    assert target_edge.review_state == "unresolved"

    # 4. Invalid endpoint rejected cleanly
    with pytest.raises(ValueError):
        store.update_diagram_edge_by_id(
            pack.id,
            circuit.id,
            new_edge_id,
            EdgeUpdateRequest(target="nonexistent_node", expected_revision=reconnected.revision),
        )

    # 5. Reverse direction
    reversed_el = store.reverse_diagram_edge_by_id(
        pack.id, circuit.id, new_edge_id, expected_revision=reconnected.revision
    )
    assert reversed_el is not None
    rev_edge = next(e for e in reversed_el.edges if e.id == new_edge_id)
    assert rev_edge.source == "resistor_r2"
    assert rev_edge.target == "battery"
    assert rev_edge.review_state == "unchecked"

    # 6. Delete edge
    deleted = store.delete_diagram_edge_by_id(
        pack.id, circuit.id, new_edge_id, expected_revision=reversed_el.revision
    )
    assert deleted is not None
    assert len(deleted.edges) == orig_count


def test_http_409_conflict_on_stale_edge_edit(monkeypatch, tmp_path: Path):
    monkeypatch.setattr(settings, "admin_token", "super-secret-valid-token-12345")
    headers = {"X-Admin-Token": "super-secret-valid-token-12345"}
    resp = client.patch(
        "/api/packs/ncert-10-electricity/elements/elec-parallel-circuit/edges/0",
        json={"review_state": "checked", "expected_revision": 9999},
        headers=headers,
    )
    assert resp.status_code == 409


def test_relation_aware_scorer_bidirectional_and_direction_flip():
    gold = {
        "nodes": [
            {"id": "a", "label": {"en": "Node A"}, "role": "junction", "bbox": [0, 0, 0.2, 0.2]},
            {"id": "b", "label": {"en": "Node B"}, "role": "resistor", "bbox": [0.4, 0, 0.6, 0.2]},
        ],
        "edges": [
            {"from": "a", "to": "b", "edge_type": "structural_boundary", "direction": "bidirectional"},
        ],
    }
    pred_swapped_bidir = {
        "nodes": gold["nodes"],
        "edges": [
            {"from": "b", "to": "a", "edge_type": "structural_boundary", "direction": "bidirectional"},
        ],
    }
    pred_flipped_dir = {
        "nodes": gold["nodes"],
        "edges": [
            {"from": "a", "to": "b", "edge_type": "structural_boundary", "direction": "forward"},
        ],
    }
    assert score_diagram(gold, pred_swapped_bidir)["relation_aware_edge_f1"] == 1.0
    assert score_diagram(gold, pred_flipped_dir)["relation_aware_edge_f1"] == 0.0


def test_tutor_discloses_unresolved_edge():
    from app.services.tutor_service import _demo_socratic_reply

    n1 = DiagramNode(id="a", label=BilingualText(en="Battery", hi="बैटरी"), description=BilingualText(en="Power source", hi="स्रोत"), x=0.1, y=0.5)
    n2 = DiagramNode(id="b", label=BilingualText(en="Junction X", hi="संधि X"), description=BilingualText(en="Split", hi="विभाजन"), x=0.5, y=0.5)
    e1 = DiagramEdge(id="e1", source="a", target="b", edge_type="electrical_connection", relation=BilingualText(en="feeds", hi="भेजती है"), direction="forward", review_state="unresolved")
    g = DiagramGraph(
        id="g-test",
        title=BilingualText(en="Test", hi="परीक्षण"),
        summary=BilingualText(en="Test graph", hi="परीक्षण आरेख"),
        static_alt_text=BilingualText(en="Alt", hi="ऑल्ट"),
        nodes=[n1, n2],
        edges=[e1],
        revision=3,
    )
    req = TutorRequest(pack_id="ncert-10-electricity", element=g, focused_node_id="b", language="en", question="Where does Junction X get its current from?", mode="direct")
    resp = _demo_socratic_reply(req, "Junction X", ["fact0", "fact1", "fact2"])
    assert "unresolved" in resp.spoken_text.lower()
    assert "v3" in resp.spoken_text


def test_net_reasoner_finds_parallel_resistors_and_skips_unresolved(tmp_path: Path):
    from app.services.net_reasoner import analyze_circuit_nets, find_parallel_peers

    store = _make_legacy_store(tmp_path)
    pack = store.get_pack("ncert-10-electricity")
    assert pack is not None
    circuit = next(e for e in pack.elements if isinstance(e, DiagramGraph) and e.id == "elec-parallel-circuit")

    analysis = analyze_circuit_nets(circuit)
    assert ["resistor_r1", "resistor_r2", "resistor_r3"] in analysis.parallel_groups
    assert find_parallel_peers(circuit, "resistor_r1") == ["resistor_r2", "resistor_r3"]

    # Mark edge feeding R3 as unresolved -> R3 must leave the confirmed parallel group
    mutated = circuit.model_copy(deep=True)
    for e in mutated.edges:
        if e.target == "resistor_r3" and e.source == "junction_x":
            e.review_state = "unresolved"
    a2 = analyze_circuit_nets(mutated)
    assert ["resistor_r1", "resistor_r2"] in a2.parallel_groups
    assert len(a2.unresolved_edge_ids) == 1
    assert find_parallel_peers(mutated, "resistor_r3") == []


def test_find_interpolated_roots_catches_sign_changes_and_deduplicates():
    from app.models.schemas import PlotPoint
    from app.services.validator_service import find_interpolated_roots

    pts = [
        PlotPoint(x=-2.0, y=6.0),
        PlotPoint(x=-1.0, y=0.0),
        PlotPoint(x=0.0, y=-4.0),
        PlotPoint(x=3.0, y=-4.0),
        PlotPoint(x=5.0, y=4.0),  # linear sign change crosses y=0 at x=4.0
    ]
    assert find_interpolated_roots(pts) == [-1.0, 4.0]
