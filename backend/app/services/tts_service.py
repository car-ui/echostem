"""Neural Bilingual TTS (edge-tts: Indian English & Hindi) with Atomic Disk Cache & Cap."""
from __future__ import annotations

import hashlib
import logging
import os
import tempfile
import edge_tts

from app.config import AUDIO_CACHE_DIR
from app.models.schemas import LanguageCode, TTSResponse


logger = logging.getLogger(__name__)


VOICE_MAP: dict[LanguageCode, str] = {
    "en": "en-IN-NeerjaNeural",
    "hi": "hi-IN-SwaraNeural",
}
MAX_CACHE_FILES = 200


def _prune_cache_if_needed() -> None:
    try:
        files = sorted(
            (p for p in AUDIO_CACHE_DIR.glob("*.mp3") if p.is_file()),
            key=lambda p: p.stat().st_mtime,
        )
        while len(files) > MAX_CACHE_FILES:
            oldest = files.pop(0)
            oldest.unlink(missing_ok=True)
    except OSError:
        pass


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

    tmp_path = None
    try:
        fd, tmp_path = tempfile.mkstemp(dir=str(AUDIO_CACHE_DIR), suffix=".mp3.tmp")
        os.close(fd)
        communicate = edge_tts.Communicate(text=text, voice=voice, rate=rate)
        await communicate.save(tmp_path)
        if os.path.exists(tmp_path) and os.path.getsize(tmp_path) > 256:
            os.replace(tmp_path, filepath)
            tmp_path = None
            _prune_cache_if_needed()
            return TTSResponse(
                audio_url=f"/audio/{filename}",
                cached=False,
                engine="edge-tts",
                voice=voice,
            )
    except Exception as exc:
        # Offline or network-blocked environment -> instruct frontend to use browser Web Speech API
        logger.warning("edge-tts synthesis unavailable (%s: %s); falling back to browser speech", language, type(exc).__name__)
    finally:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.unlink(tmp_path)
            except OSError:
                pass

    return TTSResponse(
        audio_url=None,
        cached=False,
        engine="browser-fallback",
        voice=voice,
    )
