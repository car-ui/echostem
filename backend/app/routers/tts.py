"""Neural Bilingual Text-to-Speech (hi-IN / en-IN) endpoint."""
from __future__ import annotations

from fastapi import APIRouter

from app.models.schemas import TTSRequest, TTSResponse
from app.services.tts_service import synthesize_speech


router = APIRouter(prefix="/api/tts", tags=["Neural Bilingual TTS"])


@router.post("", response_model=TTSResponse)
async def create_tts(payload: TTSRequest) -> TTSResponse:
    return await synthesize_speech(
        text=payload.text,
        language=payload.language,
        rate=payload.rate,
    )
