"""EchoSTEM FastAPI Application Entrypoint."""
from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.config import AUDIO_CACHE_DIR, settings
from app.routers import audit, compile as compile_router, packs, tts, tutor
from app.services.llm_provider import llm_provider


app = FastAPI(
    title="EchoSTEM API",
    description="Spatial-Audio & Semantic Graph Accessibility Engine for Blind and Low-Vision STEM Learners",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list(),
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount cached neural MP3 files
app.mount("/audio", StaticFiles(directory=str(AUDIO_CACHE_DIR)), name="audio")

app.include_router(packs.router)
app.include_router(compile_router.router)
app.include_router(tutor.router)
app.include_router(tts.router)
app.include_router(audit.router)


@app.get("/api/health")
async def health_check() -> dict[str, object]:
    from app.services.pack_store import pack_store

    packs = pack_store.list_packs()
    return {
        "status": "ok",
        "service": "EchoSTEM",
        "version": "1.0.0",
        "llm_provider": llm_provider.active_provider_name(),
        "packs_loaded": len(packs),
        "storage_ok": AUDIO_CACHE_DIR.exists(),
        "confidence_threshold": settings.confidence_review_threshold,
    }
