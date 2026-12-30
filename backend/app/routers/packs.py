"""Chapter Pack CRUD & Teacher Confidence Verification routes."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query

from app.models.schemas import (
    ChapterPack,
    DiagramGraph,
    EdgeCreateRequest,
    EdgeUpdateRequest,
    ElementUpdateRequest,
    NodeUpdateRequest,
    StemElement,
)
from app.security import require_admin_token
from app.services.pack_store import RevisionConflictError, pack_store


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


@router.patch(
    "/{pack_id}/elements/{element_id}/nodes/{node_id}",
    response_model=DiagramGraph,
    dependencies=[Depends(require_admin_token)],
)
async def verify_node(
    pack_id: str,
    element_id: str,
    node_id: str,
    payload: NodeUpdateRequest,
) -> DiagramGraph:
    try:
        updated = pack_store.verify_diagram_node(pack_id, element_id, node_id, payload)
    except RevisionConflictError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    if not updated:
        raise HTTPException(status_code=404, detail="Diagram element or node not found.")
    return updated


@router.patch(
    "/{pack_id}/elements/{element_id}/edges/by-id/{edge_id}",
    response_model=DiagramGraph,
    dependencies=[Depends(require_admin_token)],
)
async def update_edge_by_id(
    pack_id: str,
    element_id: str,
    edge_id: str,
    payload: EdgeUpdateRequest,
) -> DiagramGraph:
    try:
        updated = pack_store.update_diagram_edge_by_id(pack_id, element_id, edge_id, payload)
    except RevisionConflictError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not updated:
        raise HTTPException(status_code=404, detail="Diagram element or edge ID not found.")
    return updated


@router.post(
    "/{pack_id}/elements/{element_id}/edges",
    response_model=DiagramGraph,
    dependencies=[Depends(require_admin_token)],
)
async def create_edge(
    pack_id: str,
    element_id: str,
    payload: EdgeCreateRequest,
) -> DiagramGraph:
    try:
        updated = pack_store.add_diagram_edge(pack_id, element_id, payload)
    except RevisionConflictError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not updated:
        raise HTTPException(status_code=404, detail="Diagram element not found.")
    return updated


@router.delete(
    "/{pack_id}/elements/{element_id}/edges/by-id/{edge_id}",
    response_model=DiagramGraph,
    dependencies=[Depends(require_admin_token)],
)
async def delete_edge_by_id(
    pack_id: str,
    element_id: str,
    edge_id: str,
    expected_revision: int | None = Query(default=None),
) -> DiagramGraph:
    try:
        updated = pack_store.delete_diagram_edge_by_id(pack_id, element_id, edge_id, expected_revision)
    except RevisionConflictError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    if not updated:
        raise HTTPException(status_code=404, detail="Diagram element or edge ID not found.")
    return updated


@router.post(
    "/{pack_id}/elements/{element_id}/edges/by-id/{edge_id}/reverse",
    response_model=DiagramGraph,
    dependencies=[Depends(require_admin_token)],
)
async def reverse_edge_by_id(
    pack_id: str,
    element_id: str,
    edge_id: str,
    expected_revision: int | None = Query(default=None),
) -> DiagramGraph:
    try:
        updated = pack_store.reverse_diagram_edge_by_id(pack_id, element_id, edge_id, expected_revision)
    except RevisionConflictError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    if not updated:
        raise HTTPException(status_code=404, detail="Diagram element or edge ID not found.")
    return updated


@router.patch(
    "/{pack_id}/elements/{element_id}/edges/{edge_index}",
    response_model=DiagramGraph,
    dependencies=[Depends(require_admin_token)],
)
async def update_edge(
    pack_id: str,
    element_id: str,
    edge_index: int,
    payload: EdgeUpdateRequest,
) -> DiagramGraph:
    try:
        updated = pack_store.update_diagram_edge(pack_id, element_id, edge_index, payload)
    except RevisionConflictError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if not updated:
        raise HTTPException(status_code=404, detail="Diagram element or edge not found.")
    return updated


@router.patch(
    "/{pack_id}/elements/{element_id}",
    response_model=StemElement,
    dependencies=[Depends(require_admin_token)],
)
async def verify_element(
    pack_id: str,
    element_id: str,
    payload: ElementUpdateRequest,
) -> StemElement:
    updated = pack_store.verify_stem_element(pack_id, element_id, payload)
    if not updated:
        raise HTTPException(status_code=404, detail="Element not found.")
    return updated


@router.post(
    "/compiled",
    response_model=ChapterPack,
    dependencies=[Depends(require_admin_token)],
)
async def save_compiled_element(element: StemElement) -> ChapterPack:
    """Save a compiled STEM element into the persistent Custom Compiled Library pack."""
    return pack_store.add_compiled_element(element)
