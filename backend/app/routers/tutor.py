"""Context-Locked Bilingual Socratic Voice Tutor endpoint."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request

from app.config import settings
from app.models.schemas import TutorRequest, TutorResponse
from app.security import check_daily_llm_cap, check_rate_limit
from app.services.tutor_service import answer_socratic_doubt


router = APIRouter(prefix="/api/tutor", tags=["Socratic Tutor"])


@router.post("/ask", response_model=TutorResponse)
async def ask_tutor(request: Request, payload: TutorRequest) -> TutorResponse:
    check_rate_limit(request, "tutor", settings.rate_limit_tutor_per_min)
    check_daily_llm_cap()
    try:
        return await answer_socratic_doubt(payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
