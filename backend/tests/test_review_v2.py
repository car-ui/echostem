"""Regression tests for Review_v2 (29 Dec 2026) fixes: N1, N2, N3, N14, N15, N16, N17, and #15."""
from __future__ import annotations

from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from app.main import app
from app.models.schemas import TutorRequest
from app.services.pack_store import pack_store

client = TestClient(app)


def test_n1_tutor_blocks_wrong_sums_wrong_rankings_and_bad_heart_physics():
    elec = pack_store.get_pack("ncert-10-electricity")
    bio = pack_store.get_pack("ncert-10-life-processes")
    assert elec and bio
    circuit = elec.elements[0]
    heart = bio.elements[0]

    bad_replies = [
        (elec.id, circuit, "resistor_r2", "What if the battery is 24 V?", "With 24 V across R2 (10 ohms), current is 24 x 10 = 240 A."),
        (elec.id, circuit, "resistor_r2", "How much current flows in R2?", "R2 draws 120 A in this parallel circuit."),
        (elec.id, circuit, "resistor_r3", "Which resistor draws the most current?", "R3 draws the most current in the parallel circuit."),
        (elec.id, circuit, "resistor_r2", "What happens if I remove R2?", "If R2 is removed, R1 and R3 will have no current."),
        (bio.id, heart, "left_ventricle", "What does the left ventricle pump?", "The left ventricle pumps deoxygenated blood to the lungs."),
    ]
    for pack_id, el, focus_id, q, bad_ans in bad_replies:
        req = TutorRequest(pack_id=pack_id, element=el, focused_node_id=focus_id, language="en", question=q, mode="direct")
        with patch("app.services.tutor_service.llm_provider.active_provider_name", return_value="gemini"), patch(
            "app.services.tutor_service.llm_provider.generate_json_from_text",
            new=AsyncMock(return_value=({"answer": bad_ans, "socratic_followup": "", "cited_fact_indices": [0, 1, 2]}, "gemini")),
        ):
            r = client.post("/api/tutor/ask", json=req.model_dump())
        assert r.status_code == 200
        assert r.json()["fallback_used"] is True, f"Should reject bad AI reply: {bad_ans}"


def test_n1_and_15_tutor_allows_joule_heat_and_strips_hallucinated_followup():
    elec = pack_store.get_pack("ncert-10-electricity")
    assert elec
    circuit = elec.elements[0]
    req = TutorRequest(
        pack_id=elec.id,
        element=circuit,
        focused_node_id="resistor_r2",
        language="en",
        question="How much heat is produced in R2 in 60 seconds?",
        mode="socratic",
    )
    good_ans_bad_followup = {
        "answer": "In resistor R2 (10 ohms, 1.2 A) at 12 V, heat over 60 seconds is 864 J.",
        "socratic_followup": "What if R2 carries 99 amperes and explodes?",
        "cited_fact_indices": [1, 3],
    }
    with patch("app.services.tutor_service.llm_provider.active_provider_name", return_value="gemini"), patch(
        "app.services.tutor_service.llm_provider.generate_json_from_text",
        new=AsyncMock(return_value=(good_ans_bad_followup, "gemini")),
    ):
        r = client.post("/api/tutor/ask", json=req.model_dump())
    assert r.status_code == 200
    data = r.json()
    assert data["fallback_used"] is False
    assert "864" in data["answer"]
    assert data["socratic_followup"] == ""


def test_n2_simpler_words_preserves_decimals_in_en_and_hi():
    elec = pack_store.get_pack("ncert-10-electricity")
    assert elec
    circuit = elec.elements[0]
    for nid, lang, expected in [
        ("resistor_r1", "en", "2.4 A"),
        ("resistor_r2", "hi", "1.2 A"),
        ("resistor_r3", "en", "0.4 A"),
    ]:
        req = TutorRequest(pack_id=elec.id, element=circuit, focused_node_id=nid, language=lang, question="Explain in simpler words", mode="direct")
        with patch("app.services.tutor_service.llm_provider.active_provider_name", return_value="demo"):
            r = client.post("/api/tutor/ask", json=req.model_dump())
        assert r.status_code == 200
        assert expected in r.json()["spoken_text"], f"Broken decimal for {nid} ({lang}): {r.json()['spoken_text']}"


def test_n3_where_from_uses_flow_edges_only():
    elec = pack_store.get_pack("ncert-10-electricity")
    bio = pack_store.get_pack("ncert-10-life-processes")
    assert elec and bio
    # Left ventricle must NOT list Septum as flow source
    r_heart = client.post(
        "/api/tutor/ask",
        json=TutorRequest(
            pack_id=bio.id, element=bio.elements[0], focused_node_id="left_ventricle",
            language="en", question="Where does the left ventricle get its blood from?", mode="direct",
        ).model_dump(),
    )
    assert r_heart.status_code == 200
    heart_txt = r_heart.json()["spoken_text"].lower()
    assert "left atrium" in heart_txt
    assert "septum" not in heart_txt
    # Junction X must NOT list Voltmeter as flow source
    r_jx = client.post(
        "/api/tutor/ask",
        json=TutorRequest(
            pack_id=elec.id, element=elec.elements[0], focused_node_id="junction_x",
            language="en", question="Where does Junction X get its current from?", mode="direct",
        ).model_dump(),
    )
    assert r_jx.status_code == 200
    jx_txt = r_jx.json()["spoken_text"].lower()
    assert "battery" in jx_txt
    assert "voltmeter" not in jx_txt


def test_n14_tutor_refuses_joke_and_planet_questions():
    bio = pack_store.get_pack("ncert-10-life-processes")
    assert bio
    for q in ("Tell me a joke", "What is the largest planet?"):
        with patch("app.services.tutor_service.llm_provider.active_provider_name", return_value="demo"):
            r = client.post(
                "/api/tutor/ask",
                json=TutorRequest(
                    pack_id=bio.id, element=bio.elements[0], focused_node_id="lungs",
                    language="en", question=q, mode="direct",
                ).model_dump(),
            )
        assert r.status_code == 200
        assert "only answer questions about this figure" in r.json()["spoken_text"].lower()


def test_n15_tutor_uses_named_part_in_question():
    elec = pack_store.get_pack("ncert-10-electricity")
    assert elec
    with patch("app.services.tutor_service.llm_provider.active_provider_name", return_value="demo"):
        r = client.post(
            "/api/tutor/ask",
            json=TutorRequest(
                pack_id=elec.id, element=elec.elements[0], focused_node_id="battery",
                language="en", question="What happens if I remove R2?", mode="direct",
            ).model_dump(),
        )
    assert r.status_code == 200
    txt = r.json()["spoken_text"].lower()
    assert "r2" in txt
    assert "without stopping the other" in txt


def test_n16_benchmark_rejects_impossible_counts():
    import pytest
    from pydantic import ValidationError
    from app.models.schemas import BenchmarkRunCreate

    bad = {
        "participant_code": "T-99",
        "pack_id": "ncert-10-electricity",
        "mode": "echostem_spatial",
        "language": "en",
        "total_questions": 3,
        "correct_answers": 3,
        "skipped_answers": 3,
        "question_set": "A",
        "total_time_sec": 30.0,
        "cognitive_load_rating": 2,
    }
    with pytest.raises(ValidationError):
        BenchmarkRunCreate.model_validate(bad)
    bad_skip_only = {**bad, "correct_answers": 0, "skipped_answers": 4}
    with pytest.raises(ValidationError):
        BenchmarkRunCreate.model_validate(bad_skip_only)


def test_n17_missed_concepts_length_limit():
    elec = pack_store.get_pack("ncert-10-electricity")
    assert elec
    payload = TutorRequest(
        pack_id=elec.id, element=elec.elements[0], focused_node_id="resistor_r1",
        language="en", question="Explain R1", mode="direct",
    ).model_dump()
    payload["missed_concepts"] = ["a" * 200]
    r = client.post("/api/tutor/ask", json=payload)
    assert r.status_code == 422
