"""Acceptance tests for the 30 December 2026 Engineering Review."""
from __future__ import annotations

from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.models.schemas import (
    BilingualText,
    CircuitState,
    DiagramEdge,
    DiagramGraph,
    DiagramNode,
    EdgeCreateRequest,
    EdgeUpdateRequest,
    NodeUpdateRequest,
    TutorRequest,
)
from app.services.pack_store import PackStore, RevisionConflictError, pack_store

client = TestClient(app)


def _store(tmp_path: Path) -> PackStore:
    src = Path(__file__).resolve().parents[1] / "app" / "data" / "ncert_packs"
    return PackStore(packs_dir=src, overlays_dir=tmp_path)


def test_dec30_circuit_state_r2_off_switch_open_and_r1_10_ohms():
    elec = pack_store.get_pack("ncert-10-electricity")
    assert elec
    circuit = elec.elements[0]

    # 1. All branches on -> 4.0 A
    with patch("app.services.tutor_service.llm_provider.active_provider_name", return_value="demo"):
        r1 = client.post(
            "/api/tutor/ask",
            json=TutorRequest(
                pack_id=elec.id, element=circuit, focused_node_id="ammeter",
                language="en", question="What is the total current?", mode="direct",
                circuit_state=CircuitState(switch_closed=True, r1_on=True, r2_on=True, r3_on=True),
            ).model_dump(),
        )
    assert r1.status_code == 200
    assert "4.0 A" in r1.json()["spoken_text"]

    # 2. Hypothetical "if R2 is disconnected" (EN & HI) -> 2.8 A (NEVER 4.0 A!)
    for lang in ("en", "hi"):
        q = "यदि R2 को हटा दें तो कुल धारा कितनी होगी?" if lang == "hi" else "What is the total current if R2 is disconnected?"
        with patch("app.services.tutor_service.llm_provider.active_provider_name", return_value="demo"):
            r2 = client.post(
                "/api/tutor/ask",
                json=TutorRequest(
                    pack_id=elec.id, element=circuit, focused_node_id="ammeter",
                    language=lang, question=q, mode="direct",
                ).model_dump(),
            )
        assert r2.status_code == 200
        assert "2.8 A" in r2.json()["spoken_text"], f"Expected 2.8 A ({lang}), got: {r2.json()['spoken_text']}"
        assert "4.0 A" not in r2.json()["spoken_text"]

    # 3. Main switch open -> 0.0 A from source, Rp across X-Y remains 3 Ω!
    with patch("app.services.tutor_service.llm_provider.active_provider_name", return_value="demo"):
        r3 = client.post(
            "/api/tutor/ask",
            json=TutorRequest(
                pack_id=elec.id, element=circuit, focused_node_id="ammeter",
                language="en", question="What is the total current?", mode="direct",
                circuit_state=CircuitState(switch_closed=False, r1_on=True, r2_on=True, r3_on=True),
            ).model_dump(),
        )
    assert r3.status_code == 200
    txt3 = r3.json()["spoken_text"]
    assert "0.0 A" in txt3
    assert "3 Ω" in txt3

    # 4. R1 changed to 10 Ω with all branches on -> 12/10 + 12/10 + 12/30 = 2.8 A!
    with patch("app.services.tutor_service.llm_provider.active_provider_name", return_value="demo"):
        r4 = client.post(
            "/api/tutor/ask",
            json=TutorRequest(
                pack_id=elec.id, element=circuit, focused_node_id="ammeter",
                language="en", question="What is the total current?", mode="direct",
                circuit_state=CircuitState(switch_closed=True, r1_on=True, r2_on=True, r3_on=True, r1=10.0),
            ).model_dump(),
        )
    assert r4.status_code == 200
    assert "2.8 A" in r4.json()["spoken_text"]


def test_dec30_partial_edit_preserves_unresolved_and_reverse_resets_to_unchecked(tmp_path: Path):
    store = _store(tmp_path)
    pack = store.get_pack("ncert-10-electricity")
    assert pack
    circuit = next(e for e in pack.elements if isinstance(e, DiagramGraph) and e.id == "elec-parallel-circuit")
    eid = circuit.edges[0].id
    assert eid

    # Mark unresolved
    g1 = store.update_diagram_edge_by_id(
        pack.id, circuit.id, eid, EdgeUpdateRequest(review_state="unresolved", expected_revision=circuit.revision)
    )
    assert g1 is not None
    # Partial wording edit WITHOUT review_state MUST preserve "unresolved"
    g2 = store.update_diagram_edge_by_id(
        pack.id, circuit.id, eid, EdgeUpdateRequest(relation_en="updated wording", expected_revision=g1.revision)
    )
    assert g2 is not None
    e_after = next(e for e in g2.edges if e.id == eid)
    assert e_after.review_state == "unresolved"

    # Reversing endpoints MUST reset to "unchecked" (requires explicit re-approval)
    g3 = store.reverse_diagram_edge_by_id(pack.id, circuit.id, eid, expected_revision=g2.revision)
    assert g3 is not None
    e_rev = next(e for e in g3.edges if e.id == eid)
    assert e_rev.review_state == "unchecked"
    assert e_rev.verified_at is None


def test_dec30_rejects_self_loop_and_duplicate_edge_and_stale_node_edit(tmp_path: Path):
    store = _store(tmp_path)
    pack = store.get_pack("ncert-10-electricity")
    assert pack
    circuit = next(e for e in pack.elements if isinstance(e, DiagramGraph) and e.id == "elec-parallel-circuit")

    # Self-loop rejected
    with pytest.raises(ValueError, match="Self-loop"):
        store.add_diagram_edge(
            pack.id, circuit.id,
            EdgeCreateRequest(source="battery", target="battery", edge_type="electrical_connection", relation_en="loop", relation_hi="लूप"),
        )
    # Duplicate edge rejected (battery -> junction_x electrical_connection already exists)
    with pytest.raises(ValueError, match="Duplicate"):
        store.add_diagram_edge(
            pack.id, circuit.id,
            EdgeCreateRequest(source="battery", target="junction_x", edge_type="electrical_connection", relation_en="dup", relation_hi="दोहराव"),
        )
    # Stale node edit rejected with RevisionConflictError
    with pytest.raises(RevisionConflictError):
        store.verify_diagram_node(
            pack.id, circuit.id, "battery",
            NodeUpdateRequest(label_en="Battery X", expected_revision=9999),
        )


def test_dec30_add_compiled_element_not_verified_with_unresolved_edge(tmp_path: Path):
    store = _store(tmp_path)
    n1 = DiagramNode(id="a", label=BilingualText(en="A", hi="A"), description=BilingualText(en="A", hi="A"), x=0.2, y=0.5, teacher_verified=True)
    n2 = DiagramNode(id="b", label=BilingualText(en="B", hi="B"), description=BilingualText(en="B", hi="B"), x=0.8, y=0.5, teacher_verified=True)
    e1 = DiagramEdge(id="e1", source="a", target="b", edge_type="electrical_connection", relation=BilingualText(en="wire", hi="तार"), direction="forward", review_state="unresolved")
    g = DiagramGraph(
        id="g-unres-test",
        title=BilingualText(en="Test", hi="परीक्षण"),
        summary=BilingualText(en="Test", hi="परीक्षण"),
        static_alt_text=BilingualText(en="Alt", hi="ऑल्ट"),
        nodes=[n1, n2],
        edges=[e1],
    )
    saved_pack = store.add_compiled_element(g)
    assert saved_pack.baseline.accessible_after == 0
    assert saved_pack.baseline.after_coverage_pct == 0.0
