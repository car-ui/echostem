"""Neural Bilingual Text-to-Speech (hi-IN / en-IN) endpoint."""
from __future__ import annotations

from fastapi import APIRouter, Request

from app.config import settings
from app.models.schemas import TTSRequest, TTSResponse
from app.security import check_rate_limit
from app.services.tts_service import synthesize_speech


router = APIRouter(prefix="/api/tts", tags=["Neural Bilingual TTS"])


@router.post("", response_model=TTSResponse)
async def create_tts(request: Request, payload: TTSRequest) -> TTSResponse:
    check_rate_limit(request, "tts", settings.rate_limit_tts_per_min)
    return await synthesize_speech(
        text=payload.text,
        language=payload.language,
        rate=payload.rate,
    )
