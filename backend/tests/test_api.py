"""End-to-end API tests covering packs, live compiler, bilingual tutor, PDF auditor, and benchmarks."""
from __future__ import annotations

import io
import pymupdf as fitz
from fastapi.testclient import TestClient
from PIL import Image

from app.main import app


client = TestClient(app)


def _make_sample_untagged_ncert_pdf() -> bytes:
    """Create a real in-memory untagged PDF containing text + an embedded diagram image."""
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 72), "NCERT Class 10 Science — Figure 11.6 Resistors in Parallel")
    # Create an embedded PNG image to simulate an untagged textbook figure
    img = Image.new("RGB", (200, 120), color=(240, 245, 255))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    page.insert_image(fitz.Rect(72, 100, 272, 220), stream=buf.getvalue())
    pdf_bytes = doc.tobytes()
    doc.close()
    return pdf_bytes


def test_health_and_packs_endpoints():
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"

    packs_resp = client.get("/api/packs")
    assert packs_resp.status_code == 200
    packs = packs_resp.json()
    assert len(packs) == 3
    ids = {p["id"] for p in packs}
    assert {"ncert-10-electricity", "ncert-10-life-processes", "ncert-10-quadratic-equations"} == ids


def test_pdf_accessibility_auditor():
    pdf_bytes = _make_sample_untagged_ncert_pdf()
    resp = client.post(
        "/api/audit/pdf",
        files={"file": ("ncert_ch11_sample.pdf", pdf_bytes, "application/pdf")},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["total_pages"] == 1
    assert body["total_images_detected"] >= 1
    assert body["before_visual_access_pct"] == 0.0
    assert body["projected_echostem_access_pct"] > 0


def test_live_compiler_upload_pdf():
    pdf_bytes = _make_sample_untagged_ncert_pdf()
    resp = client.post(
        "/api/compile",
        files={"file": ("ncert_circuit.pdf", pdf_bytes, "application/pdf")},
        data={"page_number": "1", "target_type": "diagram_graph"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["element"]["type"] == "diagram_graph"
    assert data["audit_before_pct"] == 0.0
    if data["is_demo_sample"]:
        assert "DEMO SAMPLE" in data["element"]["title"]["en"]
        assert data["audit_after_pct"] == 0.0
    else:
        assert 0.0 <= data["audit_after_pct"] <= 100.0
    assert data["preview_image_base64"].startswith("data:image/png;base64,")


def test_bilingual_socratic_tutor_hindi_and_english():
    pack = client.get("/api/packs/ncert-10-electricity").json()
    circuit = pack["elements"][0]

    for lang, q in [("en", "What happens if R2 is disconnected?"), ("hi", "अगर R2 हटा दें तो क्या होगा?")]:
        resp = client.post(
            "/api/tutor/ask",
            json={
                "pack_id": pack["id"],
                "element": circuit,
                "focused_node_id": "resistor_r2",
                "language": lang,
                "question": q,
                "history": [],
            },
        )
        assert resp.status_code == 200
        body = resp.json()
        assert len(body["answer"]) > 15
        assert len(body["socratic_followup"]) > 10
        assert len(body["grounded_facts_used"]) >= 3


def test_benchmark_recording_and_csv_export():
    client.delete("/api/audit/benchmarks")

    r1 = client.post(
        "/api/audit/benchmarks",
        json={
            "participant_code": "T-01",
            "pack_id": "ncert-10-electricity",
            "mode": "control_static_alt",
            "language": "hi",
            "total_questions": 3,
            "correct_answers": 1,
            "total_time_sec": 95.0,
            "cognitive_load_rating": 5,
        },
    )
    assert r1.status_code == 200

    r2 = client.post(
        "/api/audit/benchmarks",
        json={
            "participant_code": "T-01",
            "pack_id": "ncert-10-electricity",
            "mode": "echostem_spatial",
            "language": "hi",
            "total_questions": 3,
            "correct_answers": 3,
            "total_time_sec": 48.0,
            "cognitive_load_rating": 2,
        },
    )
    assert r2.status_code == 200

    agg = client.get("/api/audit/benchmarks").json()
    assert agg["control_runs"] == 1
    assert agg["echostem_runs"] == 1
    assert agg["accuracy_gain_pct"] > 50.0
    assert agg["time_reduction_pct"] > 40.0

    csv_resp = client.get("/api/audit/benchmarks/export.csv")
    assert csv_resp.status_code == 200
    assert "control_static_alt" in csv_resp.text
    assert "echostem_spatial" in csv_resp.text

    # Clean up test data
    client.delete("/api/audit/benchmarks")
