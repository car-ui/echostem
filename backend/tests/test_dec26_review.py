"""Regression tests for the 26 December 2026 audit findings (C3, C4)."""
from __future__ import annotations

from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import app
from app.services.pack_store import PackStore, pack_store

client = TestClient(app)


def test_c3_health_checks_overlays_dir_writability():
    """C3: /api/health must expose overlays_writable and degrade when overlays/ is unwritable."""
    resp = client.get("/api/health")
    assert resp.status_code == 200
    data = resp.json()
    assert "overlays_writable" in data
    assert data["overlays_writable"] is True

    with patch("app.main._is_dir_writable", side_effect=[True, True, False]):
        degraded = client.get("/api/health").json()
    assert degraded["status"] == "degraded"
    assert degraded["overlays_writable"] is False


def test_c4_per_session_temp_cap_does_not_evict_other_session(tmp_path: Path):
    """C4: One busy session adding >10 temp elements must not evict another learner's element."""
    base_pack = pack_store.get_pack("ncert-10-electricity")
    assert base_pack is not None
    template = base_pack.elements[0]

    store = PackStore(packs_dir=pack_store.packs_dir, overlays_dir=tmp_path)
    other_el = template.model_copy(deep=True, update={"id": "learner-b-fig"})
    store.register_temp_element(other_el, session_id="session-B")

    for i in range(15):
        el = template.model_copy(deep=True, update={"id": f"spam-a-{i}"})
        store.register_temp_element(el, session_id="session-A")

    # Learner B's diagram is still present; session A is capped at 10
    assert store.get_temp_element("learner-b-fig", session_id="session-B") is not None
    a_keys = [k for k in store._temp_elements if k[0] == "session-A"]
    assert len(a_keys) == 10


def test_c4_corrupt_temp_store_is_backed_up_not_silently_dropped(tmp_path: Path):
    """C4: Corrupt _temp_elements.json must be renamed to .json.bak instead of silently swallowed."""
    corrupt_file = tmp_path / "_temp_elements.json"
    corrupt_file.write_text("{not valid json!!!", encoding="utf-8")

    store = PackStore(packs_dir=pack_store.packs_dir, overlays_dir=tmp_path)
    assert store.get_temp_element("anything", session_id="default") is None
    assert (tmp_path / "_temp_elements.json.bak").exists()
