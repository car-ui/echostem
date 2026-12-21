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
    DiagramGraph,
    NodeUpdateRequest,
    RawAccessibilityBaseline,
    StemElement,
)
from app.services.validator_service import validate_chapter_pack, validate_stem_element


class PackStore:
    def __init__(self, packs_dir: Path = NCERT_PACKS_DIR, overlays_dir: Path | None = None) -> None:
        self.packs_dir = packs_dir
        self.overlays_dir = overlays_dir if overlays_dir is not None else (PACK_OVERLAYS_DIR if packs_dir == NCERT_PACKS_DIR else packs_dir)
        self._lock = threading.Lock()
        self._cache: dict[str, ChapterPack] = {}
        self._temp_elements: dict[str, StemElement] = {}
        self.reload()

    def register_temp_element(self, element: StemElement) -> None:
        """Store a server-compiled temporary element (bounded FIFO) for canonical tutor lookup."""
        with self._lock:
            if len(self._temp_elements) >= 100:
                oldest = next(iter(self._temp_elements))
                del self._temp_elements[oldest]
            self._temp_elements[element.id] = validate_stem_element(element.model_copy(deep=True))

    def get_temp_element(self, element_id: str) -> Optional[StemElement]:
        with self._lock:
            el = self._temp_elements.get(element_id)
            return el.model_copy(deep=True) if el else None

    def reload(self) -> None:
        with self._lock:
            loaded: dict[str, ChapterPack] = {}
            dirs = [self.packs_dir] if self.overlays_dir == self.packs_dir else [self.packs_dir, self.overlays_dir]
            for d in dirs:
                if not d.exists():
                    continue
                for path in sorted(d.glob("*.json")):
                    try:
                        raw = json.loads(path.read_text(encoding="utf-8"))
                        pack = validate_chapter_pack(ChapterPack.model_validate(raw))
                        loaded[pack.id] = pack
                    except Exception:
                        import logging

                        logging.getLogger(__name__).warning("Skipping invalid chapter pack file: %s", path.name)
            self._cache = loaded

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
                            node.teacher_verified = update.teacher_verified
                            if update.teacher_verified:
                                # Preserve original model confidence; record educator approval separately
                                node.needs_review = False
                                node.verified_at = datetime.now(timezone.utc).isoformat()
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

            # Compute factual educator-verified counts instead of assuming 100%
            total = len(pack.elements)
            verified_count = sum(
                1
                for e in pack.elements
                if (
                    isinstance(e, DiagramGraph)
                    and all(not (n.needs_review and not n.teacher_verified) for n in e.nodes)
                )
                or (not isinstance(e, DiagramGraph) and not e.needs_review)
            )
            pack.baseline.total_visual_elements = total
            pack.baseline.accessible_after = verified_count
            pack.baseline.after_coverage_pct = round((verified_count / max(1, total)) * 100.0, 1)
            return self._write_pack_unlocked(pack)


pack_store = PackStore()
