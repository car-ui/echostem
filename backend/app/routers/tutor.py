"""Context-Locked Bilingual Socratic Voice Tutor endpoint."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException

from app.models.schemas import TutorRequest, TutorResponse
from app.services.tutor_service import answer_socratic_doubt


router = APIRouter(prefix="/api/tutor", tags=["Socratic Tutor"])


@router.post("/ask", response_model=TutorResponse)
async def ask_tutor(payload: TutorRequest) -> TutorResponse:
    try:
        return await answer_socratic_doubt(payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
