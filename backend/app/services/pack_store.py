"""Chapter Pack loader, persistence, and inline teacher verification updates."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Optional

from app.config import NCERT_PACKS_DIR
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
    def __init__(self, packs_dir: Path = NCERT_PACKS_DIR) -> None:
        self.packs_dir = packs_dir
        self._cache: dict[str, ChapterPack] = {}
        self.reload()

    def reload(self) -> None:
        self._cache.clear()
        for path in sorted(self.packs_dir.glob("*.json")):
            raw = json.loads(path.read_text(encoding="utf-8"))
            pack = validate_chapter_pack(ChapterPack.model_validate(raw))
            self._cache[pack.id] = pack

    def list_packs(self) -> list[ChapterPack]:
        if not self._cache:
            self.reload()
        return list(self._cache.values())

    def get_pack(self, pack_id: str) -> Optional[ChapterPack]:
        if not self._cache:
            self.reload()
        return self._cache.get(pack_id)

    def save_pack(self, pack: ChapterPack) -> ChapterPack:
        validated = validate_chapter_pack(pack)
        self._cache[validated.id] = validated
        target = self.packs_dir / f"{validated.id.replace('-', '_')}.json"
        target.write_text(
            validated.model_dump_json(indent=2, by_alias=True),
            encoding="utf-8",
        )
        return validated

    def verify_diagram_node(
        self,
        pack_id: str,
        element_id: str,
        node_id: str,
        update: NodeUpdateRequest,
    ) -> Optional[DiagramGraph]:
        pack = self.get_pack(pack_id)
        if not pack:
            return None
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
                            node.needs_review = False
                            node.confidence = max(node.confidence, 0.99)
                        pack = self.save_pack(pack)
                        updated_el = pack.elements[idx]
                        return updated_el if isinstance(updated_el, DiagramGraph) else None
        return None

    def add_compiled_element(self, element: StemElement) -> ChapterPack:
        """Persist a newly compiled STEM element into the 'Custom Compiled Library' pack."""
        validated_el = validate_stem_element(element)
        custom_id = "custom-compiled-library"
        pack = self.get_pack(custom_id)
        if not pack:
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
                    screen_reader_output="[Image — no semantic nodes or MathML]",
                    total_visual_elements=1,
                    accessible_before=0,
                    accessible_after=1,
                    before_coverage_pct=0.0,
                    after_coverage_pct=100.0,
                ),
                elements=[validated_el],
                quiz_questions=[],
            )
        else:
            existing_idx = next((i for i, e in enumerate(pack.elements) if e.id == validated_el.id), None)
            if existing_idx is not None:
                pack.elements[existing_idx] = validated_el
            else:
                pack.elements.append(validated_el)
            pack.baseline.total_visual_elements = len(pack.elements)
            pack.baseline.accessible_after = len(pack.elements)
        return self.save_pack(pack)


pack_store = PackStore()
