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


def test_dec30_r1_off_largest_current_tie_zero_branches_and_all_states():
    pack = client.get("/api/packs/ncert-10-electricity").json()
    circuit = next(e for e in pack["elements"] if e["id"] == "elec-parallel-circuit")

    # Reproduced judge bug: R1 off -> total = 1.6 A, largest current MUST be R2 (1.2 A), NOT R1 (2.4 A)
    cs_r1_off = {"switch_closed": True, "r1_on": False, "r2_on": True, "r3_on": True, "v": 12, "r1": 5, "r2": 10, "r3": 30}
    r_max = client.post(
        "/api/tutor/ask",
        json={
            "pack_id": pack["id"],
            "element": circuit,
            "focused_node_id": "resistor_r2",
            "language": "en",
            "question": "Which branch carries the largest current?",
            "mode": "direct",
            "circuit_state": cs_r1_off,
        },
    )
    assert r_max.status_code == 200
    txt = r_max.json()["spoken_text"]
    assert "R2" in txt and ("1.2 A" in txt or "1.2 amp" in txt.lower())
    assert "2.4 A" not in txt and "2.4 amp" not in txt.lower()

    # Same check in Hindi (accept both digit/Latin and natural spoken Devanagari Hindi)
    r_max_hi = client.post(
        "/api/tutor/ask",
        json={
            "pack_id": pack["id"],
            "element": circuit,
            "focused_node_id": "resistor_r2",
            "language": "hi",
            "question": "सबसे अधिक धारा किस शाखा में बहती है?",
            "mode": "direct",
            "circuit_state": cs_r1_off,
        },
    )
    assert r_max_hi.status_code == 200
    txt_hi = r_max_hi.json()["spoken_text"]
    assert ("R2" in txt_hi or "मध्य" in txt_hi or "दस ओम" in txt_hi) and ("1.2" in txt_hi or "एक दशमलव दो" in txt_hi)

    # Equal resistors tie: R1=R2=10Ω, R3 off
    r_tie = client.post(
        "/api/tutor/ask",
        json={
            "pack_id": pack["id"],
            "element": circuit,
            "focused_node_id": "resistor_r1",
            "language": "en",
            "question": "Which branch carries the largest current?",
            "mode": "direct",
            "circuit_state": {"switch_closed": True, "r1_on": True, "r2_on": True, "r3_on": False, "v": 12, "r1": 10, "r2": 10, "r3": 30},
        },
    )
    assert r_tie.status_code == 200
    tie_txt = r_tie.json()["spoken_text"].lower()
    assert "r1" in tie_txt and "r2" in tie_txt and ("tied" in tie_txt or "equal" in tie_txt or "both" in tie_txt or "same" in tie_txt)

    # Zero active branches
    r_zero = client.post(
        "/api/tutor/ask",
        json={
            "pack_id": pack["id"],
            "element": circuit,
            "focused_node_id": "ammeter",
            "language": "en",
            "question": "What is the total current?",
            "mode": "direct",
            "circuit_state": {"switch_closed": True, "r1_on": False, "r2_on": False, "r3_on": False, "v": 12, "r1": 5, "r2": 10, "r3": 30},
        },
    )
    assert r_zero.status_code == 200
    zero_txt = r_zero.json()["spoken_text"].lower()
    assert "0.0" in zero_txt or "zero" in zero_txt or "0 amp" in zero_txt

    # All 8 branch combinations × switch open/closed (16 total states) via deterministic fallback
    from app.models.schemas import CircuitState, TutorRequest
    from app.services import tutor_service
    from app.services.tutor_service import _demo_socratic_reply, _extract_focus_context
    from app.services.pack_store import pack_store

    canon_pack = pack_store.get_pack("ncert-10-electricity")
    assert canon_pack is not None
    canon_el = next(e for e in canon_pack.elements if e.id == "elec-parallel-circuit")

    for sw in (True, False):
        for r1_on in (True, False):
            for r2_on in (True, False):
                for r3_on in (True, False):
                    expected = 0.0 if not sw else (
                        (12.0 / 5.0 if r1_on else 0.0)
                        + (12.0 / 10.0 if r2_on else 0.0)
                        + (12.0 / 30.0 if r3_on else 0.0)
                    )
                    exp_str = f"{expected:.1f}" if abs(expected - round(expected, 1)) < 1e-6 else f"{expected:.2f}"
                    cs = CircuitState(switch_closed=sw, r1_on=r1_on, r2_on=r2_on, r3_on=r3_on, v=12, r1=5, r2=10, r3=30)
                    focus_label, facts = _extract_focus_context(canon_el, "ammeter", "en", cs)
                    req = TutorRequest(
                        pack_id="ncert-10-electricity",
                        element=canon_el,
                        focused_node_id="ammeter",
                        language="en",
                        question="What is the total current?",
                        mode="direct",
                        circuit_state=cs,
                    )
                    resp = _demo_socratic_reply(req, focus_label, facts)
                    assert f"{exp_str} A" in resp.spoken_text


@pytest.mark.asyncio
async def test_dec30_live_model_prompt_changes_with_circuit_state(monkeypatch):
    from app.models.schemas import CircuitState, TutorRequest
    from app.services import tutor_service

    captured: list[str] = []

    async def fake_generate(system_prompt: str, user_prompt: str):
        captured.append(user_prompt)
        return (
            {
                "answer": "For this circuit state, I read the computed active circuit facts.",
                "socratic_followup": "",
                "cited_fact_indices": [0],
            },
            "gemini-mock",
        )

    monkeypatch.setattr(tutor_service.llm_provider, "active_provider_name", lambda: "gemini")
    monkeypatch.setattr(tutor_service.llm_provider, "generate_json_from_text", fake_generate)

    pack = client.get("/api/packs/ncert-10-electricity").json()
    circuit = next(e for e in pack["elements"] if e["id"] == "elec-parallel-circuit")

    req_on = TutorRequest(
        pack_id=pack["id"],
        element=circuit,
        focused_node_id="ammeter",
        language="en",
        question="What is the total current?",
        mode="direct",
        circuit_state=CircuitState(switch_closed=True, r1_on=True, r2_on=True, r3_on=True, v=12, r1=5, r2=10, r3=30),
    )
    req_off = TutorRequest(
        pack_id=pack["id"],
        element=circuit,
        focused_node_id="ammeter",
        language="en",
        question="What is the total current?",
        mode="direct",
        circuit_state=CircuitState(switch_closed=True, r1_on=False, r2_on=True, r3_on=True, v=12, r1=5, r2=10, r3=30),
    )

    await tutor_service.answer_socratic_doubt(req_on)
    await tutor_service.answer_socratic_doubt(req_off)
    assert len(captured) == 2
    assert captured[0] != captured[1]
    assert "I_total = 4.0 A" in captured[0]
    assert "I_total = 1.6 A" in captured[1]
    assert "Largest current branch(es): R2 (10.0 Ω)" in captured[1]


def test_dec30_benchmark_paired_summary(monkeypatch, tmp_path: Path):
    from app.models.schemas import BenchmarkRunCreate
    from app.services import benchmark_service

    monkeypatch.setattr(benchmark_service, "BENCHMARKS_DIR", tmp_path)
    monkeypatch.setattr(benchmark_service, "RUNS_FILE", tmp_path / "runs.json")

    benchmark_service.record_benchmark_run(
        BenchmarkRunCreate(participant_code="L-0101", pack_id="ncert-10-electricity", mode="control_static_alt", language="hi", total_questions=4, correct_answers=2, total_time_sec=120, cognitive_load_rating=4)
    )
    benchmark_service.record_benchmark_run(
        BenchmarkRunCreate(participant_code="L-0101", pack_id="ncert-10-electricity", mode="echostem_spatial", language="hi", total_questions=4, correct_answers=4, total_time_sec=80, cognitive_load_rating=2)
    )
    # Incomplete participant (only one condition)
    benchmark_service.record_benchmark_run(
        BenchmarkRunCreate(participant_code="L-0202", pack_id="ncert-10-electricity", mode="echostem_spatial", language="hi", total_questions=4, correct_answers=3, total_time_sec=90, cognitive_load_rating=2)
    )

    agg = benchmark_service.get_benchmark_aggregate()
    ps = agg.paired_summary
    assert ps["complete_pairs"] == 1
    assert ps["incomplete_participants"] == 1
    assert ps["median_accuracy_diff_pct"] == 50.0
    assert ps["median_time_diff_sec"] == -40.0
