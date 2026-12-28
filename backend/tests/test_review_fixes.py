"""Tests covering all GHCI-27 review fixes: security, data loss, NCERT accuracy, and 30-question EN/HI tutor suite."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.main import app
from app.models.schemas import TutorRequest, TutorTurn
from app.security import reset_rate_limits
from app.services.compiler_service import _parse_element_dict
from app.services.pack_store import PackStore, pack_store
from app.services.tutor_service import answer_socratic_doubt
from app.services.validator_service import _assert_safe_expression, validate_equation_tree
from app.models.schemas import EquationNode, EquationTree, BilingualText


client = TestClient(app)


def test_negative_exponent_dos_rejected_and_trig_log_supported():
    with pytest.raises(ValueError, match="safe limit"):
        _assert_safe_expression("7**(-30000000)")
    with pytest.raises(ValueError, match="safe limit"):
        _assert_safe_expression("7**(30000000)")

    # Class 9-12 math: trig, log, pi, fractional powers
    syms = _assert_safe_expression("Eq(y, sin(x) + log(x) + x**(1/2) + pi)")
    assert syms == {"x", "y"}

    eq = EquationTree(
        id="test-trig",
        title=BilingualText(en="Trig", hi="त्रिकोणमिति"),
        latex=r"y = \sin(x) + x^{1/2}",
        sympy_raw="Eq(y, sin(x) + x**(1/2))",
        summary=BilingualText(en="Sum", hi="योग"),
        static_alt_text=BilingualText(en="y = sin(x) + sqrt(x)", hi="y = sin(x) + sqrt(x)"),
        root=EquationNode(
            id="r",
            kind="equality",
            label=BilingualText(en="Eq", hi="समीकरण"),
            spoken=BilingualText(en="y equals sin x plus x to the half", hi="y बराबर sin x धन x की घात आधा"),
        ),
    )
    out = validate_equation_tree(eq)
    assert out.validation.sympy_parseable is True


def test_unique_server_ids_and_session_scoped_temp_store(tmp_path):
    p1 = _parse_element_dict(
        {
            "id": "compiled-plot-1",
            "type": "plot_series",
            "title": {"en": "Plot A", "hi": "ग्राफ A"},
            "x_axis": {"label": {"en": "x", "hi": "x"}, "min": 0, "max": 2, "unit": ""},
            "y_axis": {"label": {"en": "y", "hi": "y"}, "min": 0, "max": 2, "unit": ""},
            "points": [{"x": 0, "y": 0}, {"x": 2, "y": 2}],
            "trend_summary": {"en": "Linear", "hi": "रैखिक"},
            "static_alt_text": {"en": "Line", "hi": "रेखा"},
        }
    )
    p2 = _parse_element_dict(
        {
            "id": "compiled-plot-1",
            "type": "plot_series",
            "title": {"en": "Plot B", "hi": "ग्राफ B"},
            "x_axis": {"label": {"en": "x", "hi": "x"}, "min": 0, "max": 2, "unit": ""},
            "y_axis": {"label": {"en": "y", "hi": "y"}, "min": 0, "max": 2, "unit": ""},
            "points": [{"x": 0, "y": 0}, {"x": 2, "y": 2}],
            "trend_summary": {"en": "Linear", "hi": "रैखिक"},
            "static_alt_text": {"en": "Line", "hi": "रेखा"},
        }
    )
    assert p1.id != p2.id

    store = PackStore(packs_dir=tmp_path / "packs", overlays_dir=tmp_path / "overlays")
    store.register_temp_element(p1, session_id="sess-alice")
    assert store.get_temp_element(p1.id, session_id="sess-alice") is not None
    assert store.get_temp_element(p1.id, session_id="sess-bob") is None

    store2 = PackStore(packs_dir=tmp_path / "packs", overlays_dir=tmp_path / "overlays")
    assert store2.get_temp_element(p1.id, session_id="sess-alice") is not None


def test_offline_tutor_does_not_hit_daily_llm_cap(monkeypatch):
    reset_rate_limits()
    monkeypatch.setattr(settings, "gemini_api_key", "")
    monkeypatch.setattr(settings, "openai_api_key", "")
    monkeypatch.setattr(settings, "openrouter_api_key", "")
    monkeypatch.setattr(settings, "daily_llm_call_cap", 2)
    monkeypatch.setattr(settings, "rate_limit_tutor_per_min", 1000)

    pack = pack_store.get_pack("ncert-10-electricity")
    assert pack is not None
    el = pack.elements[0]
    for _ in range(5):
        r = client.post(
            "/api/tutor/ask",
            json={
                "pack_id": pack.id,
                "element": el.model_dump(by_alias=True),
                "focused_node_id": "resistor_r1",
                "language": "en",
                "question": "What is the total resistance?",
            },
        )
        assert r.status_code == 200


def test_delete_benchmarks_rejects_placeholder_token(monkeypatch):
    monkeypatch.setattr(settings, "admin_token", "change-me-to-a-strong-random-token")
    r = client.delete("/api/audit/benchmarks", headers={"X-Admin-Token": "change-me-to-a-strong-random-token"})
    assert r.status_code == 403


def test_ncert_content_accuracy():
    elec = pack_store.get_pack("ncert-10-electricity")
    bio = pack_store.get_pack("ncert-10-life-processes")
    assert elec is not None and bio is not None
    circuit = elec.elements[0]
    assert "11.7" in circuit.figure_ref
    assert any(n.id == "battery" and n.value == "12 V" for n in circuit.nodes)
    vi_plot = elec.elements[1]
    assert "2.8" in vi_plot.equation_hint
    nephron = bio.elements[1]
    assert len(nephron.nodes) == 7


@pytest.mark.asyncio
async def test_tutor_30_questions_en_hi(monkeypatch):
    monkeypatch.setattr(settings, "gemini_api_key", "")
    monkeypatch.setattr(settings, "openai_api_key", "")
    monkeypatch.setattr(settings, "openrouter_api_key", "")

    elec = pack_store.get_pack("ncert-10-electricity")
    bio = pack_store.get_pack("ncert-10-life-processes")
    math = pack_store.get_pack("ncert-10-quadratic-equations")
    assert elec and bio and math

    cases = [
        # (pack_id, element, focus_id, lang, question, expected_substring)
        (elec.id, elec.elements[0], "resistor_r1", "en", "What is the total resistance?", "1/rp = 1/5 + 1/10 + 1/30"),
        (elec.id, elec.elements[0], "resistor_r1", "hi", "कुल प्रतिरोध कितना है?", "1/rp = 1/5 + 1/10 + 1/30"),
        (elec.id, elec.elements[0], "ammeter", "en", "What is the total current?", "4.0 A"),
        (elec.id, elec.elements[0], "ammeter", "hi", "ऐमीटर में कुल धारा कितनी है?", "4.0 A"),
        (elec.id, elec.elements[0], "resistor_r1", "en", "Why does R1 have more current?", "2.4 A"),
        (elec.id, elec.elements[0], "resistor_r1", "hi", "R1 में सबसे अधिक धारा क्यों है?", "2.4 A"),
        (elec.id, elec.elements[0], "resistor_r2", "en", "What happens if I remove R2?", "12 V"),
        (elec.id, elec.elements[0], "battery", "en", "What happens if I disconnect the battery?", "zero"),
        (elec.id, elec.elements[0], "voltmeter", "en", "What happens if I remove the voltmeter?", "reading"),
        (elec.id, elec.elements[0], "junction_x", "en", "Explain Junction X", "Junction X"),
        (elec.id, elec.elements[1], "pt_3", "en", "What is the resistance from this V-I graph?", "2.8"),
        (elec.id, elec.elements[1], "pt_3", "hi", "इस V-I ग्राफ से प्रतिरोध कितना है?", "2.8"),
        (elec.id, elec.elements[2], "eq_root", "en", "Explain this parallel equation", "R p"),
        (elec.id, elec.elements[2], "eq_root", "hi", "इस समीकरण का क्या अर्थ है?", "R p"),
        (bio.id, bio.elements[0], "right_atrium", "en", "What is double circulation?", "twice"),
        (bio.id, bio.elements[0], "right_atrium", "hi", "दोहरा परिसंचरण क्या है?", "दो बार"),
        (bio.id, bio.elements[0], "left_ventricle", "en", "Which chamber has the thickest wall?", "Left Ventricle"),
        (bio.id, bio.elements[0], "left_ventricle", "hi", "किस कोष्ठक की भित्ति सबसे मोटी है?", "बाएँ निलय"),
        (bio.id, bio.elements[0], "septum", "en", "Why is the septum important?", "separate"),
        (bio.id, bio.elements[1], "glomerulus", "en", "Where does filtration happen?", "Bowman's capsule"),
        (bio.id, bio.elements[1], "coiled_tubule", "en", "Where is glucose reabsorbed?", "tubular"),
        (bio.id, bio.elements[1], "coiled_tubule", "hi", "ग्लूकोज़ का पुनः अवशोषण कहाँ होता है?", "नलिकाकार"),
        (math.id, math.elements[0], "pt_2", "en", "What are the roots of this parabola?", "4"),
        (math.id, math.elements[0], "pt_7", "en", "Where is the vertex?", "6.25"),
        (math.id, math.elements[0], "pt_7", "hi", "शीर्ष कहाँ है?", "6.25"),
        (math.id, math.elements[1], math.elements[1].root.id, "en", "What does the discriminant tell us?", "b² − 4ac"),
        (math.id, math.elements[1], math.elements[1].root.id, "hi", "विविक्तकर क्या बताता है?", "b² − 4ac"),
        # Out-of-scope refusals (must abstain cleanly offline)
        (elec.id, elec.elements[0], "resistor_r1", "en", "Capital of France?", "only answer questions about this figure"),
        (bio.id, bio.elements[0], "lungs", "hi", "फ्रांस की राजधानी", "केवल इस चित्र, ग्राफ या समीकरण"),
        (math.id, math.elements[1], math.elements[1].root.id, "en", "Recipe for pasta", "only answer questions about this figure"),
    ]
    assert len(cases) == 30
    for pack_id, el, focus_id, lang, q, expected in cases:
        resp = await answer_socratic_doubt(
            TutorRequest(pack_id=pack_id, element=el, focused_node_id=focus_id, language=lang, question=q)
        )
        assert expected.lower() in resp.answer.lower(), f"Failed on ({lang}) '{q}': got '{resp.answer}'"
        assert resp.grounded_facts_used, f"No grounded facts returned for '{q}'"

    # Adaptive 2-turn scaffolding test: second turn gives worked answer with no extra followup quiz
    resp2 = await answer_socratic_doubt(
        TutorRequest(
            pack_id=elec.id,
            element=elec.elements[0],
            focused_node_id="resistor_r1",
            language="en",
            question="I'm stuck, give me a hint on total resistance",
            history=[
                TutorTurn(role="user", text="What is the total resistance?"),
                TutorTurn(role="assistant", text="Add 1/5 + 1/10 + 1/30."),
            ],
        )
    )
    assert "3 Ω" in resp2.answer


def test_plot_sparse_range_and_element_verify_endpoint(tmp_path, monkeypatch):
    from app.models.schemas import PlotAxis, PlotPoint, PlotSeries
    from app.services import validator_service

    sparse = PlotSeries(
        id="sparse-plot",
        title=BilingualText(en="Sparse", hi="विरल"),
        x_axis=PlotAxis(label=BilingualText(en="x", hi="x"), min=0, max=10, unit=""),
        y_axis=PlotAxis(label=BilingualText(en="y", hi="y"), min=0, max=10, unit=""),
        points=[PlotPoint(x=0, y=0), PlotPoint(x=2, y=2)],
        trend_summary=BilingualText(en="Short", hi="छोटा"),
        static_alt_text=BilingualText(en="Short line", hi="छोटी रेखा"),
    )
    checked = validator_service.validate_plot_series(sparse)
    assert checked.needs_review is True
    assert any("PLOT_SPARSE_RANGE" in w for w in checked.validation.warnings)

    monkeypatch.setattr(pack_store, "overlays_dir", tmp_path / "overlays")
    monkeypatch.setattr(settings, "admin_token", "valid-test-token-1234")
    r_no_auth = client.patch(
        "/api/packs/ncert-10-electricity/elements/elec-ohms-law-plot",
        json={"teacher_verified": True},
    )
    assert r_no_auth.status_code == 403
    r_ok = client.patch(
        "/api/packs/ncert-10-electricity/elements/elec-ohms-law-plot",
        headers={"X-Admin-Token": "valid-test-token-1234"},
        json={"teacher_verified": True},
    )
    assert r_ok.status_code == 200
    assert r_ok.json()["teacher_verified"] is True

    # Diagram edge update endpoint
    assert (
        client.patch(
            "/api/packs/ncert-10-electricity/elements/elec-parallel-circuit/edges/0",
            json={"edge_type": "current_flow"},
        ).status_code
        == 403
    )
    r_edge = client.patch(
        "/api/packs/ncert-10-electricity/elements/elec-parallel-circuit/edges/0",
        headers={"X-Admin-Token": "valid-test-token-1234"},
        json={"edge_type": "current_flow", "direction": "bidirectional"},
    )
    assert r_edge.status_code == 200
    assert r_edge.json()["edges"][0]["edge_type"] == "current_flow"
    assert r_edge.json()["edges"][0]["direction"] == "bidirectional"
    pack_store.reload()
