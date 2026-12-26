"""EchoSTEM FastAPI Application Entrypoint."""
from __future__ import annotations

import logging
import os
import tempfile
import uuid
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.config import AUDIO_CACHE_DIR, BENCHMARKS_DIR, PACK_OVERLAYS_DIR, settings
from app.routers import audit, compile as compile_router, packs, tts, tutor
from app.services.llm_provider import llm_provider


logger = logging.getLogger("echostem.api")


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


@app.middleware("http")
async def add_request_id_header(request: Request, call_next):
    req_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex[:12]
    response = await call_next(request)
    response.headers["X-Request-ID"] = req_id
    logger.info("request_id=%s method=%s path=%s status=%s", req_id, request.method, request.url.path, response.status_code)
    return response


def _is_dir_writable(path) -> bool:
    try:
        path.mkdir(parents=True, exist_ok=True)
        fd, tmp = tempfile.mkstemp(dir=str(path), suffix=".probe")
        os.close(fd)
        os.unlink(tmp)
        return True
    except OSError:
        return False


app.include_router(packs.router)
app.include_router(compile_router.router)
app.include_router(tutor.router)
app.include_router(tts.router)
app.include_router(audit.router)


@app.get("/api/health")
async def health_check() -> dict[str, object]:
    from app.services.pack_store import pack_store

    packs_list = pack_store.list_packs()
    audio_ok = _is_dir_writable(AUDIO_CACHE_DIR)
    bench_ok = _is_dir_writable(BENCHMARKS_DIR)
    overlays_ok = _is_dir_writable(PACK_OVERLAYS_DIR)
    all_ok = audio_ok and bench_ok and overlays_ok
    return {
        "status": "ok" if all_ok else "degraded",
        "service": "EchoSTEM",
        "version": "1.0.0",
        "llm_provider": llm_provider.active_provider_name(),
        "packs_loaded": len(packs_list),
        "storage_ok": all_ok,
        "audio_cache_writable": audio_ok,
        "benchmarks_writable": bench_ok,
        "overlays_writable": overlays_ok,
        "confidence_threshold": settings.confidence_review_threshold,
    }
