"""Automated PDF Access Auditor & Controlled Before-vs-After Comprehension Benchmark routes."""
from __future__ import annotations

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import PlainTextResponse

from app.config import settings
from app.models.schemas import (
    BenchmarkAggregate,
    BenchmarkRunCreate,
    BenchmarkRunRecord,
    PdfAuditReport,
)
from app.services.benchmark_service import (
    export_benchmarks_csv,
    get_benchmark_aggregate,
    record_benchmark_run,
    reset_benchmarks,
)
from app.services.pdf_auditor import audit_pdf_accessibility


router = APIRouter(prefix="/api/audit", tags=["Accessibility Audit & Benchmarks"])


@router.post("/pdf", response_model=PdfAuditReport)
async def audit_pdf(file: UploadFile = File(...)) -> PdfAuditReport:
    filename = file.filename or "chapter.pdf"
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="PDF audit requires a .pdf file.")

    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded PDF is empty.")
    if len(raw_bytes) > settings.max_upload_mb * 1024 * 1024:
        raise HTTPException(status_code=413, detail=f"PDF exceeds {settings.max_upload_mb} MB limit.")

    try:
        return audit_pdf_accessibility(raw_bytes, filename)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Unable to parse PDF: {exc}") from exc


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
async def clear_benchmarks() -> dict[str, str]:
    reset_benchmarks()
    return {"status": "cleared"}
