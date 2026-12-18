"""Automated PDF Visual Triage & Prototype Evaluation Benchmark routes."""
from __future__ import annotations

import asyncio
import logging
from fastapi import APIRouter, File, Header, HTTPException, UploadFile
from fastapi.responses import PlainTextResponse

from app.config import settings
from app.models.schemas import (
    BenchmarkAggregate,
    BenchmarkRunCreate,
    BenchmarkRunRecord,
    PdfAuditReport,
)
from app.routers.compile import _read_bounded
from app.services.benchmark_service import (
    export_benchmarks_csv,
    get_benchmark_aggregate,
    record_benchmark_run,
    reset_benchmarks,
)
from app.services.pdf_auditor import audit_pdf_accessibility


logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/audit", tags=["Accessibility Triage & Benchmarks"])


@router.post("/pdf", response_model=PdfAuditReport)
async def audit_pdf(file: UploadFile = File(...)) -> PdfAuditReport:
    filename = file.filename or "chapter.pdf"
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="PDF triage requires a .pdf file.")

    raw_bytes = await _read_bounded(file, settings.max_upload_mb * 1024 * 1024)
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded PDF is empty.")
    if not raw_bytes.startswith(b"%PDF-"):
        raise HTTPException(status_code=400, detail="Uploaded file is not a valid PDF.")

    try:
        return await asyncio.to_thread(audit_pdf_accessibility, raw_bytes, filename)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception:
        logger.exception("PDF triage failed for %s", filename)
        raise HTTPException(status_code=422, detail="Unable to parse PDF file.")


@router.get("/benchmarks", response_model=BenchmarkAggregate)
async def list_benchmarks() -> BenchmarkAggregate:
    return get_benchmark_aggregate()


@router.post("/benchmarks", response_model=BenchmarkRunRecord)
async def create_benchmark(payload: BenchmarkRunCreate) -> BenchmarkRunRecord:
    return record_benchmark_run(payload)


@router.get("/benchmarks/export.csv")
async def download_benchmarks_csv() -> PlainTextResponse:
    csv_body = export_benchmarks_csv()
    return PlainTextResponse(
        content=csv_body,
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="echostem_benchmarks.csv"'},
    )


@router.delete("/benchmarks")
async def clear_benchmarks(x_admin_token: str | None = Header(default=None)) -> dict[str, str]:
    if settings.admin_token:
        if x_admin_token != settings.admin_token:
            raise HTTPException(status_code=403, detail="Admin token required to clear benchmarks.")
    elif settings.app_env.lower() == "production":
        raise HTTPException(status_code=403, detail="Benchmark reset is disabled in production.")
    reset_benchmarks()
    return {"status": "cleared"}
