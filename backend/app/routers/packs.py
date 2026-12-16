"""Chapter Pack CRUD & Teacher Confidence Verification routes."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException

from app.models.schemas import ChapterPack, DiagramGraph, NodeUpdateRequest
from app.services.pack_store import pack_store


router = APIRouter(prefix="/api/packs", tags=["Chapter Packs"])


@router.get("", response_model=list[ChapterPack])
async def list_packs() -> list[ChapterPack]:
    return pack_store.list_packs()


@router.get("/{pack_id}", response_model=ChapterPack)
async def get_pack(pack_id: str) -> ChapterPack:
    pack = pack_store.get_pack(pack_id)
    if not pack:
        raise HTTPException(status_code=404, detail=f"Chapter pack '{pack_id}' not found.")
    return pack


@router.patch("/{pack_id}/elements/{element_id}/nodes/{node_id}", response_model=DiagramGraph)
async def verify_node(
    pack_id: str,
    element_id: str,
    node_id: str,
    payload: NodeUpdateRequest,
) -> DiagramGraph:
    updated = pack_store.verify_diagram_node(pack_id, element_id, node_id, payload)
    if not updated:
        raise HTTPException(status_code=404, detail="Diagram element or node not found.")
    return updated
