"""Neural Bilingual TTS (edge-tts: Indian English & Hindi) with Disk Cache + Graceful Fallback."""
from __future__ import annotations

import hashlib
import edge_tts

from app.config import AUDIO_CACHE_DIR
from app.models.schemas import LanguageCode, TTSResponse


VOICE_MAP: dict[LanguageCode, str] = {
    "en": "en-IN-NeerjaNeural",
    "hi": "hi-IN-SwaraNeural",
}


async def synthesize_speech(text: str, language: LanguageCode = "en", rate: str = "+0%") -> TTSResponse:
    voice = VOICE_MAP.get(language, "en-IN-NeerjaNeural")
    digest = hashlib.sha256(f"{voice}|{rate}|{text}".encode("utf-8")).hexdigest()[:24]
    filename = f"{language}_{digest}.mp3"
    filepath = AUDIO_CACHE_DIR / filename

    if filepath.exists() and filepath.stat().st_size > 256:
        return TTSResponse(
            audio_url=f"/audio/{filename}",
            cached=True,
            engine="edge-tts",
            voice=voice,
        )

    try:
        communicate = edge_tts.Communicate(text=text, voice=voice, rate=rate)
        await communicate.save(str(filepath))
        if filepath.exists() and filepath.stat().st_size > 256:
            return TTSResponse(
                audio_url=f"/audio/{filename}",
                cached=False,
                engine="edge-tts",
                voice=voice,
            )
    except Exception:
        # Offline or network-blocked environment -> gracefully instruct frontend to use browser Web Speech API
        if filepath.exists():
            filepath.unlink(missing_ok=True)

    return TTSResponse(
        audio_url=None,
        cached=False,
        engine="browser-fallback",
        voice=voice,
    )
