"""Chapter Pack loader, atomic persistence, thread-safe reads, and educator verification."""
from __future__ import annotations

import json
import os
import tempfile
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from app.config import NCERT_PACKS_DIR, PACK_OVERLAYS_DIR
from app.models.schemas import (
    BilingualText,
    ChapterPack,
    DiagramEdge,
    DiagramGraph,
    EdgeCreateRequest,
    EdgeUpdateRequest,
    ElementUpdateRequest,
    EquationTree,
    NodeUpdateRequest,
    PlotSeries,
    RawAccessibilityBaseline,
    StemElement,
)
from app.services.validator_service import validate_chapter_pack, validate_stem_element


class RevisionConflictError(Exception):
    """Raised when an edit's expected_revision does not match the current graph revision (HTTP 409)."""


def _ensure_edge_ids(pack: ChapterPack) -> None:
    """Deterministically populate stable edge IDs when loading legacy packs."""
    for el in pack.elements:
        if isinstance(el, DiagramGraph):
            existing = {e.id for e in el.edges if e.id}
            seq = 1
            for e in el.edges:
                if not e.id:
                    while f"e-{el.id}-{seq}" in existing:
                        seq += 1
                    e.id = f"e-{el.id}-{seq}"
                    existing.add(e.id)
                    seq += 1


class PackStore:
    def __init__(self, packs_dir: Path = NCERT_PACKS_DIR, overlays_dir: Path | None = None) -> None:
        self.packs_dir = packs_dir
        self.overlays_dir = overlays_dir if overlays_dir is not None else (PACK_OVERLAYS_DIR if packs_dir == NCERT_PACKS_DIR else packs_dir)
        self._lock = threading.Lock()
        self._cache: dict[str, ChapterPack] = {}
        self._temp_elements: dict[tuple[str, str], StemElement] = {}
        self.reload()

    def _temp_store_path(self) -> Path:
        return self.overlays_dir / "_temp_elements.json"

    def _save_temp_store_unlocked(self) -> None:
        self.overlays_dir.mkdir(parents=True, exist_ok=True)
        data = [
            {"session_id": sid, "element": el.model_dump(mode="json", by_alias=True)}
            for (sid, _), el in self._temp_elements.items()
        ]
        target = self._temp_store_path()
        fd, tmp_name = tempfile.mkstemp(dir=str(self.overlays_dir), suffix=".tmp")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                fh.write(json.dumps(data, indent=2))
            os.replace(tmp_name, target)
        except Exception:
            if os.path.exists(tmp_name):
                os.unlink(tmp_name)
            raise

    def _load_temp_store_unlocked(self) -> None:
        p = self._temp_store_path()
        if not p.exists():
            return
        try:
            from pydantic import TypeAdapter
            adapter = TypeAdapter(StemElement)
            raw = json.loads(p.read_text(encoding="utf-8"))
            loaded: dict[tuple[str, str], StemElement] = {}
            for item in raw:
                sid = str(item.get("session_id") or "default")
                el = validate_stem_element(adapter.validate_python(item["element"]))
                loaded[(sid, el.id)] = el
            self._temp_elements = loaded
        except Exception as exc:
            import logging
            logger = logging.getLogger(__name__)
            backup = p.with_suffix(".json.bak")
            try:
                os.replace(p, backup)
                logger.warning("Corrupt temp store %s backed up to %s (%s)", p.name, backup.name, type(exc).__name__)
            except OSError:
                logger.warning("Corrupt temp store %s could not be backed up (%s)", p.name, type(exc).__name__)
            self._temp_elements = {}

    def register_temp_element(self, element: StemElement, session_id: str = "default") -> None:
        """Store a session-scoped compiled element (max 10/session, 200 global, persisted) for canonical tutor lookup."""
        sid = (session_id or "default").strip()[:64] or "default"
        with self._lock:
            # Per-session cap prevents one busy session from evicting another learner's elements
            session_keys = [k for k in self._temp_elements if k[0] == sid]
            while len(session_keys) >= 10:
                oldest_sid_key = session_keys.pop(0)
                del self._temp_elements[oldest_sid_key]
            if len(self._temp_elements) >= 200:
                oldest = next(iter(self._temp_elements))
                del self._temp_elements[oldest]
            self._temp_elements[(sid, element.id)] = validate_stem_element(element.model_copy(deep=True))
            self._save_temp_store_unlocked()

    def get_temp_element(self, element_id: str, session_id: str = "default") -> Optional[StemElement]:
        sid = (session_id or "default").strip()[:64] or "default"
        with self._lock:
            el = self._temp_elements.get((sid, element_id))
            return el.model_copy(deep=True) if el else None

    def reload(self) -> None:
        with self._lock:
            loaded: dict[str, ChapterPack] = {}
            dirs = [self.packs_dir] if self.overlays_dir == self.packs_dir else [self.packs_dir, self.overlays_dir]
            for d in dirs:
                if not d.exists():
                    continue
                for path in sorted(d.glob("*.json")):
                    if path.name.startswith("_"):
                        continue
                    try:
                        raw = json.loads(path.read_text(encoding="utf-8"))
                        pack = validate_chapter_pack(ChapterPack.model_validate(raw))
                        _ensure_edge_ids(pack)
                        loaded[pack.id] = pack
                    except Exception:
                        import logging

                        logging.getLogger(__name__).warning("Skipping invalid chapter pack file: %s", path.name)
            self._cache = loaded
            self._load_temp_store_unlocked()

    def list_packs(self) -> list[ChapterPack]:
        with self._lock:
            if not self._cache:
                for path in sorted(self.packs_dir.glob("*.json")):
                    raw = json.loads(path.read_text(encoding="utf-8"))
                    pack = validate_chapter_pack(ChapterPack.model_validate(raw))
                    self._cache[pack.id] = pack
            return [p.model_copy(deep=True) for p in self._cache.values()]

    def get_pack(self, pack_id: str) -> Optional[ChapterPack]:
        with self._lock:
            p = self._cache.get(pack_id)
            return p.model_copy(deep=True) if p else None

    def _safe_pack_path(self, pack_id: str) -> Path:
        import re

        safe_name = re.sub(r"[^a-zA-Z0-9_-]", "_", pack_id).strip("_") or "pack"
        target = (self.overlays_dir / f"{safe_name}.json").resolve()
        if self.overlays_dir.resolve() not in target.parents:
            raise ValueError("Invalid pack ID path traversal attempt.")
        return target

    def _write_pack_unlocked(self, pack: ChapterPack) -> ChapterPack:
        validated = validate_chapter_pack(pack.model_copy(deep=True))
        target = self._safe_pack_path(validated.id)
        payload = validated.model_dump_json(indent=2, by_alias=True)
        self.overlays_dir.mkdir(parents=True, exist_ok=True)
        fd, tmp_name = tempfile.mkstemp(dir=str(self.overlays_dir), suffix=".tmp")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                fh.write(payload)
            os.replace(tmp_name, target)
        except Exception:
            if os.path.exists(tmp_name):
                os.unlink(tmp_name)
            raise
        self._cache[validated.id] = validated
        return validated.model_copy(deep=True)

    def save_pack(self, pack: ChapterPack) -> ChapterPack:
        with self._lock:
            return self._write_pack_unlocked(pack)

    def verify_diagram_node(
        self,
        pack_id: str,
        element_id: str,
        node_id: str,
        update: NodeUpdateRequest,
    ) -> Optional[DiagramGraph]:
        with self._lock:
            raw_pack = self._cache.get(pack_id)
            if not raw_pack:
                return None
            pack = raw_pack.model_copy(deep=True)
            for idx, el in enumerate(pack.elements):
                if isinstance(el, DiagramGraph) and el.id == element_id:
                    if update.expected_revision is not None and el.revision != update.expected_revision:
                        raise RevisionConflictError(
                            f"Stale revision: expected v{update.expected_revision}, current is v{el.revision}. Reload and retry."
                        )
                    for node in el.nodes:
                        if node.id == node_id:
                            if update.label_en:
                                node.label.en = update.label_en
                            if update.label_hi:
                                node.label.hi = update.label_hi
                            if update.description_en:
                                node.description.en = update.description_en
                            if update.description_hi:
                                node.description.hi = update.description_hi
                            if update.role:
                                node.role = update.role
                            if update.value is not None:
                                node.value = update.value
                            node.teacher_verified = update.teacher_verified
                            if update.teacher_verified:
                                # Preserve original model confidence; record educator approval separately
                                node.needs_review = False
                                node.verified_at = datetime.now(timezone.utc).isoformat()
                            el.revision += 1
                            saved = self._write_pack_unlocked(pack)
                            updated_el = saved.elements[idx]
                            return updated_el if isinstance(updated_el, DiagramGraph) else None
            return None

    def verify_stem_element(
        self,
        pack_id: str,
        element_id: str,
        update: ElementUpdateRequest,
    ) -> Optional[StemElement]:
        """Record educator review/edits on a PlotSeries or EquationTree."""
        with self._lock:
            raw_pack = self._cache.get(pack_id)
            if not raw_pack:
                return None
            pack = raw_pack.model_copy(deep=True)
            for idx, el in enumerate(pack.elements):
                if el.id != element_id:
                    continue
                if isinstance(el, PlotSeries):
                    if update.summary_en:
                        el.trend_summary.en = update.summary_en
                    if update.summary_hi:
                        el.trend_summary.hi = update.summary_hi
                    if update.equation_hint is not None:
                        el.equation_hint = update.equation_hint
                    el.teacher_verified = update.teacher_verified
                    if update.teacher_verified:
                        el.needs_review = False
                        el.verified_at = datetime.now(timezone.utc).isoformat()
                elif isinstance(el, EquationTree):
                    if update.summary_en:
                        el.summary.en = update.summary_en
                    if update.summary_hi:
                        el.summary.hi = update.summary_hi
                    if update.latex:
                        el.latex = update.latex
                    el.teacher_verified = update.teacher_verified
                    if update.teacher_verified:
                        el.needs_review = False
                        el.verified_at = datetime.now(timezone.utc).isoformat()
                else:
                    return None
                saved = self._write_pack_unlocked(pack)
                return saved.elements[idx]
            return None

    def _apply_edge_update_unlocked(
        self, el: DiagramGraph, edge: DiagramEdge, update: EdgeUpdateRequest
    ) -> None:
        if update.expected_revision is not None and el.revision != update.expected_revision:
            raise RevisionConflictError(
                f"Stale revision: expected v{update.expected_revision}, current is v{el.revision}. Reload and retry."
            )
        node_ids = {n.id for n in el.nodes}
        if update.source is not None:
            if update.source not in node_ids:
                raise ValueError(f"Unknown source node '{update.source}'.")
            edge.source = update.source
        if update.target is not None:
            if update.target not in node_ids:
                raise ValueError(f"Unknown target node '{update.target}'.")
            edge.target = update.target
        if update.edge_type is not None:
            edge.edge_type = update.edge_type
        if update.direction is not None:
            edge.direction = update.direction
        if update.relation_en:
            edge.relation.en = update.relation_en
        if update.relation_hi:
            edge.relation.hi = update.relation_hi
        if update.review_state is not None:
            edge.review_state = update.review_state
            edge.verified_at = (
                datetime.now(timezone.utc).isoformat() if update.review_state == "checked" else None
            )
        # On partial edits where review_state is omitted, preserve existing review_state (never auto-approve unresolved!)
        el.revision += 1

    def update_diagram_edge(
        self,
        pack_id: str,
        element_id: str,
        edge_index: int,
        update: EdgeUpdateRequest,
    ) -> Optional[DiagramGraph]:
        """Update an existing diagram edge by legacy array index with endpoint & revision checks."""
        with self._lock:
            raw_pack = self._cache.get(pack_id)
            if not raw_pack:
                return None
            pack = raw_pack.model_copy(deep=True)
            _ensure_edge_ids(pack)
            for idx, el in enumerate(pack.elements):
                if isinstance(el, DiagramGraph) and el.id == element_id:
                    if edge_index < 0 or edge_index >= len(el.edges):
                        return None
                    self._apply_edge_update_unlocked(el, el.edges[edge_index], update)
                    saved = self._write_pack_unlocked(pack)
                    updated_el = saved.elements[idx]
                    return updated_el if isinstance(updated_el, DiagramGraph) else None
            return None

    def update_diagram_edge_by_id(
        self,
        pack_id: str,
        element_id: str,
        edge_id: str,
        update: EdgeUpdateRequest,
    ) -> Optional[DiagramGraph]:
        """Update an existing diagram edge by stable edge ID with endpoint & revision checks."""
        with self._lock:
            raw_pack = self._cache.get(pack_id)
            if not raw_pack:
                return None
            pack = raw_pack.model_copy(deep=True)
            _ensure_edge_ids(pack)
            for idx, el in enumerate(pack.elements):
                if isinstance(el, DiagramGraph) and el.id == element_id:
                    edge = next((e for e in el.edges if e.id == edge_id), None)
                    if not edge:
                        return None
                    self._apply_edge_update_unlocked(el, edge, update)
                    saved = self._write_pack_unlocked(pack)
                    updated_el = saved.elements[idx]
                    return updated_el if isinstance(updated_el, DiagramGraph) else None
            return None

    def add_diagram_edge(
        self,
        pack_id: str,
        element_id: str,
        create: EdgeCreateRequest,
    ) -> Optional[DiagramGraph]:
        """Add a new connection with validated endpoints and atomic revision increment."""
        import uuid

        with self._lock:
            raw_pack = self._cache.get(pack_id)
            if not raw_pack:
                return None
            pack = raw_pack.model_copy(deep=True)
            _ensure_edge_ids(pack)
            for idx, el in enumerate(pack.elements):
                if isinstance(el, DiagramGraph) and el.id == element_id:
                    if create.expected_revision is not None and el.revision != create.expected_revision:
                        raise RevisionConflictError(
                            f"Stale revision: expected v{create.expected_revision}, current is v{el.revision}. Reload and retry."
                        )
                    node_ids = {n.id for n in el.nodes}
                    if create.source == create.target:
                        raise ValueError("Self-loop connections (source == target) are not allowed.")
                    if create.source not in node_ids or create.target not in node_ids:
                        raise ValueError("Source and target nodes must exist in this diagram.")
                    if any(
                        e.source == create.source and e.target == create.target and e.edge_type == create.edge_type
                        for e in el.edges
                    ):
                        raise ValueError("Duplicate physical connection already exists between those endpoints.")
                    new_edge = DiagramEdge(
                        id=f"e-{el.id}-{uuid.uuid4().hex[:8]}",
                        source=create.source,
                        target=create.target,
                        edge_type=create.edge_type,
                        relation=BilingualText(en=create.relation_en, hi=create.relation_hi),
                        direction=create.direction,
                        review_state=create.review_state,
                        verified_at=datetime.now(timezone.utc).isoformat() if create.review_state == "checked" else None,
                    )
                    el.edges.append(new_edge)
                    el.revision += 1
                    saved = self._write_pack_unlocked(pack)
                    updated_el = saved.elements[idx]
                    return updated_el if isinstance(updated_el, DiagramGraph) else None
            return None

    def delete_diagram_edge_by_id(
        self,
        pack_id: str,
        element_id: str,
        edge_id: str,
        expected_revision: Optional[int] = None,
    ) -> Optional[DiagramGraph]:
        """Remove a wrong connection by stable edge ID with atomic revision increment."""
        with self._lock:
            raw_pack = self._cache.get(pack_id)
            if not raw_pack:
                return None
            pack = raw_pack.model_copy(deep=True)
            _ensure_edge_ids(pack)
            for idx, el in enumerate(pack.elements):
                if isinstance(el, DiagramGraph) and el.id == element_id:
                    if expected_revision is not None and el.revision != expected_revision:
                        raise RevisionConflictError(
                            f"Stale revision: expected v{expected_revision}, current is v{el.revision}. Reload and retry."
                        )
                    before = len(el.edges)
                    el.edges = [e for e in el.edges if e.id != edge_id]
                    if len(el.edges) == before:
                        return None
                    el.revision += 1
                    saved = self._write_pack_unlocked(pack)
                    updated_el = saved.elements[idx]
                    return updated_el if isinstance(updated_el, DiagramGraph) else None
            return None

    def reverse_diagram_edge_by_id(
        self,
        pack_id: str,
        element_id: str,
        edge_id: str,
        expected_revision: Optional[int] = None,
    ) -> Optional[DiagramGraph]:
        """Swap source/target of an edge by stable ID with atomic revision increment."""
        with self._lock:
            raw_pack = self._cache.get(pack_id)
            if not raw_pack:
                return None
            pack = raw_pack.model_copy(deep=True)
            _ensure_edge_ids(pack)
            for idx, el in enumerate(pack.elements):
                if isinstance(el, DiagramGraph) and el.id == element_id:
                    if expected_revision is not None and el.revision != expected_revision:
                        raise RevisionConflictError(
                            f"Stale revision: expected v{expected_revision}, current is v{el.revision}. Reload and retry."
                        )
                    edge = next((e for e in el.edges if e.id == edge_id), None)
                    if not edge:
                        return None
                    edge.source, edge.target = edge.target, edge.source
                    # Reversing endpoints requires explicit re-review of directional wording
                    edge.review_state = "unchecked"
                    edge.verified_at = None
                    el.revision += 1
                    saved = self._write_pack_unlocked(pack)
                    updated_el = saved.elements[idx]
                    return updated_el if isinstance(updated_el, DiagramGraph) else None
            return None

    def add_compiled_element(self, element: StemElement) -> ChapterPack:
        """Persist a newly compiled STEM element into the 'Custom Compiled Library' pack."""
        validated_el = validate_stem_element(element.model_copy(deep=True))
        custom_id = "custom-compiled-library"
        with self._lock:
            raw_pack = self._cache.get(custom_id)
            if not raw_pack:
                pack = ChapterPack(
                    id=custom_id,
                    subject="General STEM",
                    grade="Uploaded Material",
                    chapter_number="Custom",
                    title=BilingualText(
                        en="Saved Compiled Diagrams & Equations",
                        hi="सहेजे गए संकलित आरेख और समीकरण",
                    ),
                    description=BilingualText(
                        en="Textbook pages and diagrams compiled live and saved to your library.",
                        hi="लाइव संकलित और आपकी लाइब्रेरी में सहेजे गए पाठ्यपुस्तक पृष्ठ व आरेख।",
                    ),
                    source_citation="User-uploaded NCERT/STEM pages",
                    baseline=RawAccessibilityBaseline(
                        screen_reader_output="[Uploaded visual — not audited against a screen reader]",
                        total_visual_elements=1,
                        accessible_before=0,
                        accessible_after=0,
                        before_coverage_pct=0.0,
                        after_coverage_pct=0.0,
                    ),
                    elements=[validated_el],
                    quiz_questions=[],
                )
            else:
                pack = raw_pack.model_copy(deep=True)
                existing_idx = next((i for i, e in enumerate(pack.elements) if e.id == validated_el.id), None)
                if existing_idx is not None:
                    pack.elements[existing_idx] = validated_el
                else:
                    pack.elements.append(validated_el)

            # Count ONLY educator-checked items (never unchecked AI output)
            total = len(pack.elements)
            verified_count = sum(
                1
                for e in pack.elements
                if (
                    isinstance(e, DiagramGraph)
                    and len(e.nodes) > 0
                    and all(n.teacher_verified for n in e.nodes)
                    and all(ed.review_state == "checked" for ed in e.edges)
                )
                or (not isinstance(e, DiagramGraph) and e.teacher_verified)
            )
            pack.baseline.total_visual_elements = total
            pack.baseline.accessible_after = verified_count
            pack.baseline.after_coverage_pct = round((verified_count / max(1, total)) * 100.0, 1)
            return self._write_pack_unlocked(pack)


pack_store = PackStore()
