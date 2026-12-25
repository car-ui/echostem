"""Live NCERT PDF Page / Textbook Photo Compilation endpoint."""
from __future__ import annotations

import io
import logging
from fastapi import APIRouter, File, Form, Header, HTTPException, Request, UploadFile
from PIL import Image, UnidentifiedImageError

from app.config import settings
from app.models.schemas import CompileResponse
from app.security import check_rate_limit
from app.services.compiler_service import CompilerTargetType, compile_stem_upload

# Guard against decompression-bomb images (e.g. tiny PNG expanding to gigabytes)
Image.MAX_IMAGE_PIXELS = 25_000_000


logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/compile", tags=["Visual Compiler"])

ALLOWED_EXTENSIONS = (".pdf", ".png", ".jpg", ".jpeg", ".webp")


async def _read_bounded(upload: UploadFile, max_bytes: int) -> bytes:
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = await upload.read(65536)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise HTTPException(
                status_code=413,
                detail=f"File exceeds maximum size of {settings.max_upload_mb} MB.",
            )
        chunks.append(chunk)
    return b"".join(chunks)


def _has_valid_magic_bytes(data: bytes, filename: str) -> bool:
    lower = filename.lower()
    if lower.endswith(".pdf"):
        return data.startswith(b"%PDF-")
    if lower.endswith(".png"):
        return data.startswith(b"\x89PNG\r\n\x1a\n")
    if lower.endswith((".jpg", ".jpeg")):
        return data.startswith(b"\xff\xd8\xff")
    if lower.endswith(".webp"):
        return len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP"
    return False


@router.post("", response_model=CompileResponse)
async def compile_upload(
    request: Request,
    file: UploadFile = File(...),
    page_number: int = Form(default=1, ge=1),
    target_type: CompilerTargetType = Form(default="auto"),
    enable_critique: bool = Form(default=False),
    x_session_id: str = Header(default="default"),
) -> CompileResponse:
    check_rate_limit(request, "compile", settings.rate_limit_compile_per_min)
    filename = file.filename or "upload.png"
    if not filename.lower().endswith(ALLOWED_EXTENSIONS):
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type. Allowed: {', '.join(ALLOWED_EXTENSIONS)}",
        )

    max_bytes = settings.max_upload_mb * 1024 * 1024
    raw_bytes = await _read_bounded(file, max_bytes)
    if len(raw_bytes) == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if not _has_valid_magic_bytes(raw_bytes, filename):
        raise HTTPException(status_code=400, detail="File contents do not match its file extension.")

    if not filename.lower().endswith(".pdf"):
        try:
            with Image.open(io.BytesIO(raw_bytes)) as img:
                w, h = img.size
                if w > 8000 or h > 8000:
                    raise HTTPException(status_code=400, detail="Image dimensions exceed 8000x8000 limit.")
        except Image.DecompressionBombError:
            raise HTTPException(status_code=400, detail="Image exceeds safe pixel limit.")
        except (UnidentifiedImageError, OSError):
            raise HTTPException(status_code=400, detail="Uploaded image is corrupted or unreadable.")

    try:
        return await compile_stem_upload(
            file_bytes=raw_bytes,
            filename=filename,
            page_number=page_number,
            target_type=target_type,
            session_id=x_session_id,
            enable_critique=enable_critique,
        )
    except HTTPException:
        raise
    except TimeoutError as exc:
        raise HTTPException(status_code=504, detail=f"{exc} Please try again.") from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception:
        logger.exception("Unexpected compilation error for %s", filename)
        raise HTTPException(status_code=500, detail="Compilation failed due to an upstream or internal error.")
