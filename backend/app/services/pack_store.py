"""Chapter Pack loader, persistence, and inline teacher verification updates."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Optional

from app.config import NCERT_PACKS_DIR
from app.models.schemas import ChapterPack, DiagramGraph, NodeUpdateRequest
from app.services.validator_service import validate_chapter_pack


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


pack_store = PackStore()
