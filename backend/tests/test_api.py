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
    ids = {p["id"] for p in packs}
    assert {"ncert-10-electricity", "ncert-10-life-processes", "ncert-10-quadratic-equations"}.issubset(ids)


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
    assert body["projected_echostem_access_pct"] == 0.0  # triage never fabricates post-compile coverage


def test_live_compiler_upload_pdf(monkeypatch):
    from app.config import settings
    from app.services import llm_provider as lp

    # Without an API key, arbitrary uploads must fail honestly instead of returning canned output
    monkeypatch.setattr(settings, "llm_provider", "demo")
    pdf_bytes = _make_sample_untagged_ncert_pdf()
    no_key_resp = client.post(
        "/api/compile",
        files={"file": ("ncert_circuit.pdf", pdf_bytes, "application/pdf")},
        data={"page_number": "1", "target_type": "diagram_graph"},
    )
    assert no_key_resp.status_code == 422
    assert "API" in no_key_resp.json()["detail"]

    # With a valid provider response, compilation returns verified output
    sample_el = client.get("/api/packs/ncert-10-electricity").json()["elements"][0]

    async def fake_vision(*args, **kwargs):
        return sample_el, "mock-vision:test"

    monkeypatch.setattr(settings, "llm_provider", "gemini")
    monkeypatch.setattr(settings, "gemini_api_key", "test-key")
    monkeypatch.setattr(lp.llm_provider, "generate_json_from_image", fake_vision)

    resp = client.post(
        "/api/compile",
        files={"file": ("ncert_circuit.pdf", pdf_bytes, "application/pdf")},
        data={"page_number": "1", "target_type": "diagram_graph"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["element"]["type"] == "diagram_graph"
    assert data["audit_before_pct"] == 0.0
    assert data["is_demo_sample"] is False
    assert data["audit_after_pct"] > 0.0
    assert data["preview_image_base64"].startswith("data:image/png;base64,")


def test_bilingual_socratic_tutor_hindi_and_english(monkeypatch):
    from app.config import settings

    monkeypatch.setattr(settings, "llm_provider", "demo")
    pack = client.get("/api/packs/ncert-10-electricity").json()
    circuit = pack["elements"][0]

    resp_en = client.post(
        "/api/tutor/ask",
        json={
            "pack_id": pack["id"],
            "element": circuit,
            "focused_node_id": "resistor_r2",
            "language": "en",
            "question": "What happens if R2 is disconnected?",
            "history": [],
        },
    )
    assert resp_en.status_code == 200
    body_en = resp_en.json()
    assert "without stopping the other parallel branches" in body_en["answer"].lower()
    assert len(body_en["socratic_followup"]) > 10
    assert len(body_en["grounded_facts_used"]) >= 3

    resp_hi = client.post(
        "/api/tutor/ask",
        json={
            "pack_id": pack["id"],
            "element": circuit,
            "focused_node_id": "resistor_r2",
            "language": "hi",
            "question": "अगर R2 हटा दें तो क्या होगा?",
            "history": [],
        },
    )
    assert resp_hi.status_code == 200
    body_hi = resp_hi.json()
    assert "बाकी समांतर शाखाएँ" in body_hi["answer"]
    assert len(body_hi["grounded_facts_used"]) >= 3


def test_tutor_does_not_leak_circuit_advice_to_heart_diagram(monkeypatch):
    from app.config import settings

    monkeypatch.setattr(settings, "llm_provider", "demo")
    heart_pack = client.get("/api/packs/ncert-10-life-processes").json()
    heart = heart_pack["elements"][0]

    resp = client.post(
        "/api/tutor/ask",
        json={
            "pack_id": heart_pack["id"],
            "element": heart,
            "focused_node_id": "left_ventricle",
            "language": "en",
            "question": "What happens if this part is removed?",
            "history": [],
        },
    )
    assert resp.status_code == 200
    ans = resp.json()["answer"].lower()
    assert "6 volts" not in ans
    assert "parallel branch" not in ans
    assert "left ventricle" in ans


def test_upload_magic_bytes_out_of_range_page_and_tts_rate_validation():
    # Fake PDF magic bytes rejected
    bad_pdf = client.post(
        "/api/compile",
        files={"file": ("fake.pdf", b"not a real pdf", "application/pdf")},
        data={"page_number": "1", "target_type": "diagram_graph"},
    )
    assert bad_pdf.status_code == 400

    # Invalid TTS rate rejected
    bad_tts = client.post("/api/tts", json={"text": "Hello", "language": "en", "rate": "+999%"})
    assert bad_tts.status_code == 422

    # Invalid tutor focus ID rejected with 400 (never silently falls back to node 0)
    elec = client.get("/api/packs/ncert-10-electricity").json()
    bad_focus = client.post(
        "/api/tutor/ask",
        json={
            "pack_id": elec["id"],
            "element": elec["elements"][0],
            "focused_node_id": "nonexistent_node",
            "language": "en",
            "question": "What is this?",
            "history": [],
        },
    )
    assert bad_focus.status_code == 400

    # Invalid equation focus ID also rejected with 400 (never silently falls back to root)
    math_pack = client.get("/api/packs/ncert-10-quadratic-equations").json()
    eq_el = next(e for e in math_pack["elements"] if e["type"] == "equation_tree")
    bad_eq_focus = client.post(
        "/api/tutor/ask",
        json={
            "pack_id": math_pack["id"],
            "element": eq_el,
            "focused_node_id": "nonexistent_term",
            "language": "en",
            "question": "What is this?",
            "history": [],
        },
    )
    assert bad_eq_focus.status_code == 400

    # Spoofed element with real pack_id must be rejected with 400 (never trusts client element)
    forged = dict(elec["elements"][0], id="forged_circuit_id")
    forged_resp = client.post(
        "/api/tutor/ask",
        json={
            "pack_id": elec["id"],
            "element": forged,
            "focused_node_id": "battery",
            "language": "en",
            "question": "What is this?",
            "history": [],
        },
    )
    assert forged_resp.status_code == 400

    # Missing pack_id must also be rejected with 400 (no unauthenticated client-element bypass)
    no_pack_resp = client.post(
        "/api/tutor/ask",
        json={
            "element": elec["elements"][0],
            "focused_node_id": "battery",
            "language": "en",
            "question": "What is this?",
            "history": [],
        },
    )
    assert no_pack_resp.status_code == 400

    # Temporary compiled element registered server-side works via pack_id='__temp__'
    from app.models.schemas import DiagramGraph
    from app.services.pack_store import pack_store

    temp_el = DiagramGraph.model_validate(dict(elec["elements"][0], id="temp_compiled_01"))
    pack_store.register_temp_element(temp_el)
    temp_resp = client.post(
        "/api/tutor/ask",
        json={
            "pack_id": "__temp__",
            "element": temp_el.model_dump(by_alias=True),
            "focused_node_id": "battery",
            "language": "en",
            "question": "What is this?",
            "history": [],
        },
    )
    assert temp_resp.status_code == 200


def test_tutor_distinguishes_battery_resistor_and_voltmeter_removal(monkeypatch):
    from app.config import settings

    monkeypatch.setattr(settings, "llm_provider", "demo")
    elec = client.get("/api/packs/ncert-10-electricity").json()
    circuit = elec["elements"][0]

    def ask(node_id: str) -> str:
        r = client.post(
            "/api/tutor/ask",
            json={
                "pack_id": elec["id"],
                "element": circuit,
                "focused_node_id": node_id,
                "language": "en",
                "question": "What happens if this is disconnected?",
                "history": [],
            },
        )
        assert r.status_code == 200
        return r.json()["answer"].lower()

    bat_ans = ask("battery")
    assert "breaks the entire circuit" in bat_ans and "zero" in bat_ans

    res_ans = ask("resistor_r2")
    assert "without stopping the other parallel branches" in res_ans

    vm_ans = ask("voltmeter")
    assert "does not break the circuit" in vm_ans and "voltage reading" in vm_ans


def test_benchmark_recording_and_csv_export(tmp_path, monkeypatch):
    from app.config import settings
    from app.services import benchmark_service

    monkeypatch.setattr(benchmark_service, "RUNS_FILE", tmp_path / "runs.json")
    monkeypatch.setattr(settings, "admin_token", "test-secret")

    # Unauthenticated POST and DELETE must both be rejected
    assert client.delete("/api/audit/benchmarks").status_code == 403
    assert (
        client.post(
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
        ).status_code
        == 403
    )

    auth = {"X-Admin-Token": "test-secret"}
    r1 = client.post(
        "/api/audit/benchmarks",
        headers=auth,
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
        headers=auth,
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

    # Authenticated DELETE succeeds in isolated tmp_path
    assert client.delete("/api/audit/benchmarks", headers={"X-Admin-Token": "test-secret"}).status_code == 200


def test_educator_inline_edit_and_save_compiled_library(tmp_path, monkeypatch):
    import shutil
    from app.config import NCERT_PACKS_DIR, settings
    from app.services.pack_store import PackStore
    from app.routers import packs as packs_router

    monkeypatch.setattr(settings, "admin_token", "test-admin")
    shutil.copy(NCERT_PACKS_DIR / "ncert_10_electricity.json", tmp_path / "ncert_10_electricity.json")
    isolated_store = PackStore(packs_dir=tmp_path)
    orig_store = packs_router.pack_store
    packs_router.pack_store = isolated_store
    try:
        orig = client.get("/api/packs/ncert-10-electricity").json()
        r3_before = next(n for n in orig["elements"][0]["nodes"] if n["id"] == "resistor_r3")

        # Unauthenticated PATCH and POST /compiled must return 403
        unauth_patch = client.patch(
            "/api/packs/ncert-10-electricity/elements/elec-parallel-circuit/nodes/resistor_r3",
            json={"label_en": r3_before["label"]["en"], "teacher_verified": True},
        )
        assert unauth_patch.status_code == 403

        # Placeholder ADMIN_TOKEN must also be rejected with 403
        orig_tok = settings.admin_token
        monkeypatch.setattr(settings, "admin_token", "change-me-to-a-strong-random-token")
        assert client.patch(
            "/api/packs/ncert-10-electricity/elements/elec-parallel-circuit/nodes/resistor_r3",
            headers={"X-Admin-Token": "change-me-to-a-strong-random-token"},
            json={"label_en": r3_before["label"]["en"], "teacher_verified": True},
        ).status_code == 403
        monkeypatch.setattr(settings, "admin_token", orig_tok)

        circuit = orig["elements"][0]
        assert client.post("/api/packs/compiled", json=circuit).status_code == 403

        headers = {"X-Admin-Token": "test-admin"}
        patch_resp = client.patch(
            "/api/packs/ncert-10-electricity/elements/elec-parallel-circuit/nodes/resistor_r3",
            headers=headers,
            json={
                "label_en": r3_before["label"]["en"],
                "label_hi": r3_before["label"]["hi"],
                "teacher_verified": True,
            },
        )
        assert patch_resp.status_code == 200
        r3_after = next(n for n in patch_resp.json()["nodes"] if n["id"] == "resistor_r3")
        assert r3_after["teacher_verified"] is True
        assert r3_after["needs_review"] is False
        assert r3_after["confidence"] == r3_before["confidence"]  # model confidence preserved
        assert r3_after["verified_at"] is not None

        save_resp = client.post("/api/packs/compiled", headers=headers, json=circuit)
        assert save_resp.status_code == 200
        saved = save_resp.json()
        assert saved["id"] == "custom-compiled-library"
        assert saved["elements"][0]["id"] == circuit["id"]
    finally:
        packs_router.pack_store = orig_store


def test_rate_limit_and_tutor_history_cap(monkeypatch):
    from app.config import settings
    from app.security import reset_rate_limits

    reset_rate_limits()
    monkeypatch.setattr(settings, "rate_limit_tts_per_min", 2)
    r1 = client.post("/api/tts", json={"text": "Hello", "language": "en", "rate": "+0%"})
    r2 = client.post("/api/tts", json={"text": "Hello again", "language": "en", "rate": "+0%"})
    r3 = client.post("/api/tts", json={"text": "Too many", "language": "en", "rate": "+0%"})
    assert r1.status_code == 200 and r2.status_code == 200
    assert r3.status_code == 429
    reset_rate_limits()

    # Oversized tutor history (> 10 turns) rejected with 422
    elec = client.get("/api/packs/ncert-10-electricity").json()
    too_long_history = [{"role": "user", "text": f"msg {i}"} for i in range(11)]
    bad_hist = client.post(
        "/api/tutor/ask",
        json={
            "pack_id": elec["id"],
            "element": elec["elements"][0],
            "focused_node_id": "battery",
            "language": "en",
            "question": "What is this?",
            "history": too_long_history,
        },
    )
    assert bad_hist.status_code == 422


def test_compiler_abstains_on_no_visual_and_rejects_type_mismatch(monkeypatch):
    from app.config import settings
    from app.services import llm_provider as lp

    pdf_bytes = _make_sample_untagged_ncert_pdf()
    monkeypatch.setattr(settings, "llm_provider", "gemini")
    monkeypatch.setattr(settings, "gemini_api_key", "test-key")

    async def fake_none(*args, **kwargs):
        return {"type": "none", "reason": "Prose only"}, "mock-vision:test"

    monkeypatch.setattr(lp.llm_provider, "generate_json_from_image", fake_none)
    abstain_resp = client.post(
        "/api/compile",
        files={"file": ("prose.pdf", pdf_bytes, "application/pdf")},
        data={"page_number": "1", "target_type": "auto"},
    )
    assert abstain_resp.status_code == 422
    assert "Abstained" in abstain_resp.json()["detail"]

    sample_diag = client.get("/api/packs/ncert-10-electricity").json()["elements"][0]

    async def fake_wrong_type(*args, **kwargs):
        return sample_diag, "mock-vision:test"

    monkeypatch.setattr(lp.llm_provider, "generate_json_from_image", fake_wrong_type)
    mismatch_resp = client.post(
        "/api/compile",
        files={"file": ("eq.pdf", pdf_bytes, "application/pdf")},
        data={"page_number": "1", "target_type": "equation_tree"},
    )
    assert mismatch_resp.status_code == 422
    assert "equation_tree" in mismatch_resp.json()["detail"]


def test_pack_store_overlay_persists_across_reload(tmp_path):
    import shutil
    from app.config import NCERT_PACKS_DIR
    from app.models.schemas import NodeUpdateRequest
    from app.services.pack_store import PackStore

    packs_dir = tmp_path / "packs"
    overlays_dir = tmp_path / "overlays"
    packs_dir.mkdir()
    shutil.copy(NCERT_PACKS_DIR / "ncert_10_electricity.json", packs_dir / "ncert_10_electricity.json")

    store = PackStore(packs_dir=packs_dir, overlays_dir=overlays_dir)
    updated = store.verify_diagram_node(
        "ncert-10-electricity",
        "elec-parallel-circuit",
        "resistor_r3",
        NodeUpdateRequest(label_en="Verified R3", teacher_verified=True),
    )
    assert updated is not None
    assert (overlays_dir / "ncert-10-electricity.json").exists()

    # Reload into a fresh store instance and verify bundled packs_dir wasn't overwritten while overlay persists
    store2 = PackStore(packs_dir=packs_dir, overlays_dir=overlays_dir)
    r3 = next(n for n in store2.get_pack("ncert-10-electricity").elements[0].nodes if n.id == "resistor_r3")
    assert r3.label.en == "Verified R3"
    assert r3.teacher_verified is True


def test_eval_scorer_gold_vs_gold(monkeypatch):
    import json
    import sys
    from pathlib import Path
    from app.config import settings

    eval_dir = Path(__file__).resolve().parents[2] / "eval"
    if str(eval_dir) not in sys.path:
        sys.path.insert(0, str(eval_dir))
    import run as eval_run  # type: ignore

    for gf in sorted((eval_dir / "gold").glob("*.json")):
        gold = json.loads(gf.read_text(encoding="utf-8"))
        gtype = gold.get("type")
        if gtype == "diagram_graph":
            m = eval_run.score_diagram(gold, gold)
            assert m["node_recall"] == 1.0 and m["matched_edge_f1"] == 1.0 and m["matched_typed_edge_f1"] == 1.0
        elif gtype == "plot_series":
            m = eval_run.score_plot(gold, gold)
            assert m["curve_rmse"] == 0.0 and m["curve_nrmse"] == 0.0 and m["landmark_recall"] == 1.0
        elif gtype == "equation_tree":
            m = eval_run.score_equation(gold, gold)
            assert m["sympy_equivalent"] == 1.0

    # Benchmark rejects email/PII in participant_code (when authenticated)
    monkeypatch.setattr(settings, "admin_token", "valid-test-token-1234")
    bad_bench = client.post(
        "/api/audit/benchmarks",
        headers={"X-Admin-Token": "valid-test-token-1234"},
        json={
            "participant_code": "student@example.com",
            "pack_id": "ncert-10-electricity",
            "mode": "echostem_spatial",
            "language": "en",
            "total_questions": 3,
            "correct_answers": 2,
            "total_time_sec": 30.0,
            "cognitive_load_rating": 2,
        },
    )
    assert bad_bench.status_code == 422

    # Algebraic equivalence check: Eq(I, V/R) == Eq(V, I*R)
    assert eval_run.score_equation(
        {"sympy_raw": "Eq(V, I*R)", "root": {"id": "r"}},
        {"sympy_raw": "Eq(I, V/R)", "root": {"id": "r"}},
    )["sympy_equivalent"] == 1.0
