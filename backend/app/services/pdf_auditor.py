"""PyMuPDF Raw Screen-Reader Extraction & Automated PDF Accessibility Auditor."""
from __future__ import annotations

import re
import pymupdf as fitz  # PyMuPDF

from app.models.schemas import PageAuditDetail, PdfAuditReport


# Garbled math indicators common in untagged NCERT / LaTeX-exported PDFs
_MATH_ANOMALY_PATTERN = re.compile(
    r"(\uFFFD|[\u2200-\u22FF]{2,}|(?:\b[a-zA-Z]\s*[/=+\-±√]\s*[a-zA-Z0-9]\b.*\n){2,}|[0-9]\s+[A-Z]\s+[a-z]\s*=)"
)


def extract_page_for_compiler(
    file_bytes: bytes,
    filename: str,
    page_number: int = 1,
) -> tuple[bytes, str, str, float]:
    """
    Returns (image_png_bytes, mime_type, raw_screen_reader_text, before_access_pct).
    Handles both PDF documents and direct diagram images (PNG/JPG/WebP).
    """
    lower = filename.lower()
    if lower.endswith(".pdf"):
        doc = fitz.open(stream=file_bytes, filetype="pdf")
        try:
            idx = max(0, min(page_number - 1, len(doc) - 1))
            page = doc[idx]
            raw_text = page.get_text("text").strip()
            images = page.get_images(full=True)
            img_count = len(images)

            # Render crisp 2x raster image for VLM & preview
            pix = page.get_pixmap(matrix=fitz.Matrix(2.0, 2.0))
            png_bytes = pix.tobytes("png")

            # Simulate what NVDA / TalkBack outputs on untagged STEM PDF visuals
            visual_markers = "\n".join(
                f"[Screen Reader: Unlabeled Graphic #{i + 1} — 'Image']"
                for i in range(max(1, img_count))
            )
            before_excerpt = (
                f"Page {idx + 1} Raw PDF Extraction ({img_count} embedded graphic(s)):\n"
                f"{visual_markers}\n\n"
                f"{raw_text[:600] if raw_text else '[No accessible text layer detected]'}"
            )
            before_pct = 0.0 if img_count > 0 else 25.0
            return png_bytes, "image/png", before_excerpt, before_pct
        finally:
            doc.close()

    # Direct image upload (photo of textbook page or screenshot)
    mime = "image/png"
    if lower.endswith(".jpg") or lower.endswith(".jpeg"):
        mime = "image/jpeg"
    elif lower.endswith(".webp"):
        mime = "image/webp"

    before_excerpt = (
        f"Direct Image File ({filename}):\n"
        "[Screen Reader Output: 'Image — no alt text, no spatial nodes, no MathML tree']"
    )
    return file_bytes, mime, before_excerpt, 0.0


def audit_pdf_accessibility(file_bytes: bytes, filename: str) -> PdfAuditReport:
    """
    Audits a real NCERT / DIKSHA PDF chapter to quantify Before-vs-After STEM visual accessibility.
    Counts embedded images, vector drawings/figures, math symbol anomalies, and checks PDF StructTreeRoot tags.
    """
    doc = fitz.open(stream=file_bytes, filetype="pdf")
    try:
        total_pages = len(doc)
        total_images = 0
        total_math_anomalies = 0
        pages_detail: list[PageAuditDetail] = []

        # Check if PDF has an accessible StructTreeRoot / Alt entries in xref catalog
        tagged_alt_count = 0
        try:
            catalog_xref = doc.pdf_catalog()
            catalog_str = doc.xref_object(catalog_xref)
            if "/StructTreeRoot" in catalog_str:
                for xref in range(1, min(doc.xref_length(), 2000)):
                    obj = doc.xref_object(xref)
                    if "/Alt (" in obj or "/Alt<" in obj:
                        tagged_alt_count += 1
        except Exception:
            tagged_alt_count = 0

        for idx in range(total_pages):
            page = doc[idx]
            raw_text = page.get_text("text") or ""
            images = page.get_images(full=True)
            # Also count large vector drawing clusters (common in NCERT circuit/geometry PDFs)
            drawings = page.get_drawings()
            vector_figure_est = 1 if (len(drawings) >= 25 and len(images) == 0) else 0
            img_count = len(images) + vector_figure_est

            math_hits = len(_MATH_ANOMALY_PATTERN.findall(raw_text))
            total_images += img_count
            total_math_anomalies += math_hits

            excerpt = re.sub(r"\s+", " ", raw_text).strip()[:220]
            if img_count > 0:
                excerpt = f"[{img_count} Untagged STEM Visual(s) -> Screen Reader: 'Image'] " + excerpt

            pages_detail.append(
                PageAuditDetail(
                    page=idx + 1,
                    char_count=len(raw_text),
                    image_count=img_count,
                    math_symbol_anomalies=math_hits,
                    raw_excerpt=excerpt or "[Scanned page — zero selectable text]",
                    inaccessible_visuals=img_count + math_hits,
                )
            )

        total_stem_visuals = max(1, total_images + total_math_anomalies)
        accessible_before = min(tagged_alt_count, total_stem_visuals)
        before_pct = round((accessible_before / total_stem_visuals) * 100.0, 1)
        # NOTE: this is a TARGET estimate, not a measurement. Real "after" coverage is
        # measured per figure when each one is compiled in the Compiler Studio.
        projected_after = 90.0 if (total_images + total_math_anomalies) > 0 else 100.0

        summary = (
            f"Audited {total_pages} page(s) of '{filename}': detected {total_images} embedded STEM "
            f"figure(s) and {total_math_anomalies} raw math-reading anomaly region(s), with only "
            f"{tagged_alt_count} tagged Alt description(s). Measured screen-reader visual coverage is "
            f"{before_pct}%. EchoSTEM target coverage after compiling each figure: ~{projected_after}% "
            f"(estimate; verify per figure in the Compiler Studio)."
        )

        return PdfAuditReport(
            filename=filename,
            total_pages=total_pages,
            total_images_detected=total_images,
            total_math_anomalies=total_math_anomalies,
            tagged_alt_text_count=tagged_alt_count,
            before_visual_access_pct=before_pct,
            projected_echostem_access_pct=projected_after,
            pages=pages_detail,
            summary=summary,
        )
    finally:
        doc.close()
