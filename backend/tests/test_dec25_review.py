"""Regression tests for the 25 December 2026 review findings (B1, B4, B8, B11, B20, E2, E6)."""
from __future__ import annotations

import json
import sys
from pathlib import Path
from unittest.mock import AsyncMock, patch

import fitz
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.main import app
from app.models.schemas import TutorRequest, TutorTurn
from app.services.pack_store import pack_store
from app.services.pdf_auditor import extract_page_for_compiler

client = TestClient(app)


def test_b1_live_tutor_reply_does_not_name_error():
    """B1: live AI tutor path must return a valid TutorResponse using req.language."""
    pack = pack_store.get_pack("ncert-10-electricity")
    assert pack is not None
    element = pack.elements[0]
    req = TutorRequest(
        pack_id=pack.id,
        element=element,
        focused_node_id=element.nodes[0].id,
        language="en",
        question="What does this part do?",
        mode="socratic",
    )
    fake_ai = (
        {
            "answer": f"This component is the {element.nodes[0].label.en} connected in the circuit.",
            "socratic_followup": "Check its connections.",
            "cited_fact_indices": [0, 1],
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
    assert data["language"] == "en"
    assert element.nodes[0].label.en.lower() in data["spoken_text"].lower()


def test_b4_citation_check_rejects_hallucinated_numbers_and_unrelated_text():
    """B4: citing index 0 must not allow inventing 'Paris' or '500 ohms'."""
    pack = pack_store.get_pack("ncert-10-electricity")
    assert pack is not None
    element = pack.elements[0]
    req = TutorRequest(
        pack_id=pack.id,
        element=element,
        focused_node_id=element.nodes[0].id,
        language="en",
        question="Tell me about resistance.",
        mode="direct",
    )
    hallucinated = (
        {
            "answer": "Paris has a resistance of 500 ohms.",
            "socratic_followup": "",
            "cited_fact_indices": [0],
        },
        "gemini",
    )
    with patch("app.services.tutor_service.llm_provider.active_provider_name", return_value="gemini"), patch(
        "app.services.tutor_service.llm_provider.generate_json_from_text",
        new=AsyncMock(return_value=hallucinated),
    ):
        resp = client.post("/api/tutor/ask", json=req.model_dump())
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["fallback_used"] is True
    assert "paris" not in data["spoken_text"].lower()
    assert "500" not in data["spoken_text"]


def test_b8_tiny_pdf_huge_page_is_clamped_safely():
    """B8: PDF with extreme page dimensions must clamp rendered raster <= 2000px and <= 4M px."""
    doc = fitz.open()
    page = doc.new_page(width=20000, height=20000)
    page.insert_text((100, 100), "Huge page test")
    pdf_bytes = doc.tobytes()
    doc.close()

    png_bytes, mime, _excerpt, _before = extract_page_for_compiler(pdf_bytes, "huge.pdf", page_number=1)
    assert mime == "image/png"
    assert len(png_bytes) > 0
    pix = fitz.Pixmap(png_bytes)
    assert max(pix.width, pix.height) <= 2000
    assert pix.width * pix.height <= 4_000_000


def test_b11_compile_preserves_429_instead_of_500():
    """B11: HTTPException(429) from compile pipeline must propagate as 429, not 500."""
    png_bytes = (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0"
        b"\x00\x00\x03\x01\x01\x00\x18\xdd\x8d\xb0\x00\x00\x00\x00IEND\xaeB`\x82"
    )
    with patch(
        "app.routers.compile.compile_stem_upload",
        new=AsyncMock(side_effect=HTTPException(status_code=429, detail="Daily cap reached")),
    ):
        resp = client.post(
            "/api/compile",
            files={"file": ("test.png", png_bytes, "image/png")},
        )
    assert resp.status_code == 429


def test_b20_oversized_tutor_history_rejected():
    """B20: history entries > 1000 chars or total history > 6000 chars must return 422."""
    pack = pack_store.get_pack("ncert-10-electricity")
    assert pack is not None
    element = pack.elements[0]
    with pytest.raises(Exception):
        TutorTurn(role="user", text="x" * 1001)
    with pytest.raises(Exception):
        TutorRequest(
            pack_id=pack.id,
            element=element,
            focused_node_id=element.nodes[0].id,
            language="en",
            question="Explain this.",
            history=[TutorTurn(role="user", text="a" * 950) for _ in range(7)],
        )


def test_e2_parallel_circuit_edge_currents_match_12v_branches():
    """E2: main circuit branch edges from junction_x must carry 2.4 A, 1.2 A, 0.4 A."""
    pack_path = Path(__file__).resolve().parents[1] / "app" / "data" / "ncert_packs" / "ncert_10_electricity.json"
    data = json.loads(pack_path.read_text(encoding="utf-8"))
    circ = next(el for el in data["elements"] if el["id"] == "elec-parallel-circuit")
    edges = {(e["from"], e["to"]): e for e in circ["edges"]}

    assert "2.4 A" in edges[("junction_x", "resistor_r1")]["relation"]["en"]
    assert "2.4 A" in edges[("junction_x", "resistor_r1")]["relation"]["hi"]
    assert "1.2 A" in edges[("junction_x", "resistor_r2")]["relation"]["en"]
    assert "1.2 A" in edges[("junction_x", "resistor_r2")]["relation"]["hi"]
    assert "0.4 A" in edges[("junction_x", "resistor_r3")]["relation"]["en"]
    assert "0.4 A" in edges[("junction_x", "resistor_r3")]["relation"]["hi"]


def test_e6_eval_scorer_rejects_semantic_label_conflicts():
    """E6: scorer must reject swapped left/right, artery/vein, ammeter/voltmeter, and R1/R7."""
    eval_dir = Path(__file__).resolve().parents[2] / "eval"
    if str(eval_dir) not in sys.path:
        sys.path.insert(0, str(eval_dir))
    import run as eval_run  # type: ignore

    assert eval_run._has_semantic_label_conflict("Left ventricle", "Right ventricle") is True
    assert eval_run._has_semantic_label_conflict("Pulmonary artery", "Pulmonary vein") is True
    assert eval_run._has_semantic_label_conflict("Ammeter", "Voltmeter") is True
    assert eval_run._has_semantic_label_conflict("Resistor R1", "Resistor R7") is True
    assert eval_run._has_semantic_label_conflict("Left atrium", "Left atrium (receiving)") is False
