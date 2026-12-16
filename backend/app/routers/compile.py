"""Live NCERT PDF Page / Textbook Photo Compilation endpoint."""
from __future__ import annotations

from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from app.config import settings
from app.models.schemas import CompileResponse
from app.services.compiler_service import CompilerTargetType, compile_stem_upload


router = APIRouter(prefix="/api/compile", tags=["Visual Compiler"])

ALLOWED_EXTENSIONS = (".pdf", ".png", ".jpg", ".jpeg", ".webp")


@router.post("", response_model=CompileResponse)
async def compile_upload(
    file: UploadFile = File(...),
    page_number: int = Form(default=1, ge=1),
    target_type: CompilerTargetType = Form(default="auto"),
) -> CompileResponse:
    filename = file.filename or "upload.png"
    if not filename.lower().endswith(ALLOWED_EXTENSIONS):
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type. Allowed: {', '.join(ALLOWED_EXTENSIONS)}",
        )

    raw_bytes = await file.read()
    max_bytes = settings.max_upload_mb * 1024 * 1024
    if len(raw_bytes) == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(raw_bytes) > max_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"File exceeds maximum size of {settings.max_upload_mb} MB.",
        )

    try:
        return await compile_stem_upload(
            file_bytes=raw_bytes,
            filename=filename,
            page_number=page_number,
            target_type=target_type,
        )
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Compilation failed: {exc}") from exc
