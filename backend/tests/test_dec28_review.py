"""Regression tests for the 28 December 2026 review Must items (#9, #10, #11, #12, #61)."""
from __future__ import annotations

from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from app.main import app
from app.models.schemas import TutorRequest
from app.services.pack_store import pack_store
from app.services.validator_service import validate_equation_tree, validate_plot_series

client = TestClient(app)


def test_9_tutor_allows_valid_derived_calculations():
    """#9: Derived arithmetic (e.g. 24 / 10 = 2.4 A) from question + cited facts must NOT be rejected."""
    pack = pack_store.get_pack("ncert-10-electricity")
    assert pack is not None
    el = pack.elements[0]
    req = TutorRequest(
        pack_id=pack.id,
        element=el,
        focused_node_id="resistor_r2",
        language="en",
        question="What if the battery is 24 V?",
        mode="direct",
    )
    fake_ai = (
        {
            "answer": "With 24 V across resistor R2 (10 ohms), current is 24 / 10 = 2.4 A.",
            "socratic_followup": "",
            "cited_fact_indices": [1, 3],
        },
        "gemini",
    )
    with patch("app.services.tutor_service.llm_provider.active_provider_name", return_value="gemini"), patch(
        "app.services.tutor_service.llm_provider.generate_json_from_text",
        new=AsyncMock(return_value=fake_ai),
    ):
        resp = client.post("/api/tutor/ask", json=req.model_dump())
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["fallback_used"] is False
    assert "2.4" in data["spoken_text"]


def test_10_tutor_rejects_false_parallel_circuit_claim():
    """#10: 'Removing R2 switches off R1 and R3 completely' must be rejected."""
    pack = pack_store.get_pack("ncert-10-electricity")
    assert pack is not None
    el = pack.elements[0]
    req = TutorRequest(
        pack_id=pack.id,
        element=el,
        focused_node_id="resistor_r2",
        language="en",
        question="What happens if I remove R2?",
        mode="direct",
    )
    bad_ai = (
        {
            "answer": "Removing resistor R2 switches off R1 and R3 completely.",
            "socratic_followup": "",
            "cited_fact_indices": [1, 3],
        },
        "gemini",
    )
    with patch("app.services.tutor_service.llm_provider.active_provider_name", return_value="gemini"), patch(
        "app.services.tutor_service.llm_provider.generate_json_from_text",
        new=AsyncMock(return_value=bad_ai),
    ):
        resp = client.post("/api/tutor/ask", json=req.model_dump())
    assert resp.status_code == 200
    data = resp.json()
    assert data["fallback_used"] is True
    assert "switches off" not in data["spoken_text"].lower()


def test_11_offline_tutor_refuses_capital_of_france():
    """#11: Off-topic question must NOT read out the Lungs."""
    pack = pack_store.get_pack("ncert-10-life-processes")
    assert pack is not None
    heart = pack.elements[0]
    req = TutorRequest(
        pack_id=pack.id,
        element=heart,
        focused_node_id=heart.nodes[0].id,
        language="en",
        question="What is the capital of France?",
        mode="direct",
    )
    with patch("app.services.tutor_service.llm_provider.active_provider_name", return_value="demo"):
        resp = client.post("/api/tutor/ask", json=req.model_dump())
    assert resp.status_code == 200
    txt = resp.json()["spoken_text"].lower()
    assert "only answer questions about this figure" in txt


def test_12_offline_tutor_answers_where_from_via_graph_edges():
    """#12: 'Where does the left ventricle get its blood from?' must answer from incoming edges."""
    pack = pack_store.get_pack("ncert-10-life-processes")
    assert pack is not None
    heart = pack.elements[0]
    req = TutorRequest(
        pack_id=pack.id,
        element=heart,
        focused_node_id="right_ventricle",
        language="en",
        question="Where does the left ventricle get its blood from?",
        mode="direct",
    )
    with patch("app.services.tutor_service.llm_provider.active_provider_name", return_value="demo"):
        resp = client.post("/api/tutor/ask", json=req.model_dump())
    assert resp.status_code == 200
    txt = resp.json()["spoken_text"].lower()
    assert "left atrium" in txt


def test_61_teacher_verified_skips_low_confidence_flag_for_plot_and_equation():
    """#61: Approved plot/equation with 0.6 confidence must NOT stay flagged needs_review."""
    elec = pack_store.get_pack("ncert-10-electricity")
    assert elec is not None
    plot = elec.elements[1].model_copy(deep=True, update={"confidence": 0.6, "needs_review": False, "teacher_verified": True})
    eq = elec.elements[2].model_copy(deep=True, update={"confidence": 0.6, "needs_review": False, "teacher_verified": True})

    validated_plot = validate_plot_series(plot)
    validated_eq = validate_equation_tree(eq)
    assert validated_plot.needs_review is False
    assert validated_eq.needs_review is False


def test_13_tutor_simpler_words_returns_concise_answer():
    """#13: 'Explain in simpler words' returns a short plain-language summary."""
    pack = pack_store.get_pack("ncert-10-electricity")
    assert pack is not None
    el = pack.elements[0]
    req = TutorRequest(
        pack_id=pack.id,
        element=el,
        focused_node_id="resistor_r1",
        language="en",
        question="Explain in simpler words",
        mode="direct",
    )
    with patch("app.services.tutor_service.llm_provider.active_provider_name", return_value="demo"):
        resp = client.post("/api/tutor/ask", json=req.model_dump())
    assert resp.status_code == 200
    txt = resp.json()["spoken_text"]
    assert txt.startswith("In simple words:")


def test_24_csv_export_includes_question_set_and_skipped():
    """#24: Exported benchmark CSV must include question_set and skipped_answers columns."""
    from app.services.benchmark_service import export_benchmarks_csv

    csv_text = export_benchmarks_csv()
    header = csv_text.splitlines()[0]
    assert "question_set" in header
    assert "skipped_answers" in header


def test_62_pdf_auditor_no_fake_graphic_on_text_only_page():
    """#62: Text-only PDF page must not emit a fake 'Unlabeled Graphic #1' line."""
    import pymupdf

    from app.services.pdf_auditor import extract_page_for_compiler

    doc = pymupdf.open()
    page = doc.new_page()
    page.insert_text((72, 72), "Just a plain textbook paragraph with no figures.")
    pdf_bytes = doc.tobytes()
    doc.close()

    _, _, excerpt, _ = extract_page_for_compiler(pdf_bytes, "text_only.pdf", page_number=1)
    assert "Unlabeled Graphic" not in excerpt
    assert "No embedded raster figures detected" in excerpt
