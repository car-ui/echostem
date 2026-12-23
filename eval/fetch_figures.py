"""Download official NCERT Class 10 chapter PDFs and crop audited eval figures.

Keeps copyrighted NCERT textbook images out of git while making eval/run.py
100% reproducible on any machine.
"""
from __future__ import annotations

import json
import os
import ssl
import tempfile
import urllib.request
from pathlib import Path

import pymupdf as fitz


BASE_URL = "https://ncert.nic.in/textbook/pdf/"
EVAL_DIR = Path(__file__).resolve().parent
MANIFEST = EVAL_DIR / "manifest.json"
FIGURES_DIR = EVAL_DIR / "figures"


def _download_with_verified_tls(url: str, dest: Path) -> None:
    """Download with full TLS verification, supporting certifi or a custom CA bundle via SSL_CERT_FILE."""
    ca_file = os.environ.get("SSL_CERT_FILE")
    if not ca_file:
        try:
            import certifi
            ca_file = certifi.where()
        except ImportError:
            ca_file = None
    ctx = ssl.create_default_context(cafile=ca_file)
    try:
        with urllib.request.urlopen(url, context=ctx, timeout=45) as resp:
            dest.write_bytes(resp.read())
    except ssl.SSLCertVerificationError as exc:
        raise RuntimeError(
            f"TLS verification failed for {url}: {exc}. "
            "On Linux, ncert.nic.in may omit an intermediate CA certificate; "
            "install the intermediate PEM and set SSL_CERT_FILE=/path/to/bundle.pem before retrying."
        ) from exc


def fetch_and_crop(cache_dir: Path | None = None) -> None:
    FIGURES_DIR.mkdir(parents=True, exist_ok=True)
    items = json.loads(MANIFEST.read_text(encoding="utf-8"))
    pdfs = sorted({item["pdf"] for item in items})

    work_dir = cache_dir or Path(tempfile.gettempdir()) / "echostem_ncert_pdfs"
    work_dir.mkdir(parents=True, exist_ok=True)

    for pdf_name in pdfs:
        dest = work_dir / pdf_name
        if not dest.exists():
            print(f"Downloading {BASE_URL}{pdf_name}...")
            _download_with_verified_tls(f"{BASE_URL}{pdf_name}", dest)

    for item in items:
        doc = fitz.open(work_dir / item["pdf"])
        page = doc[item["page"] - 1]
        pr = page.rect
        clip = fitz.Rect(
            pr.x0 + pr.width * item["x0"],
            pr.y0 + pr.height * item["y0"],
            pr.x0 + pr.width * item["x1"],
            pr.y0 + pr.height * item["y1"],
        )
        # Automated positive-crop sanity check: ensure diagrams/plots actually contain vector drawings or images
        if not item["name"].startswith("neg_"):
            drawings_in_clip = [d for d in page.get_drawings() if d["rect"].intersects(clip) and d["rect"].width < pr.width * 0.95]
            images_in_clip = [page.get_image_bbox(im) for im in page.get_images(full=True) if page.get_image_bbox(im).intersects(clip) and page.get_image_bbox(im).width < pr.width * 0.95]
            if item["name"].startswith("fig_") and len(drawings_in_clip) < 5 and len(images_in_clip) == 0:
                raise RuntimeError(f"Crop sanity check failed for {item['name']}: no vector drawings or embedded figure found inside clip {clip}")
        pix = page.get_pixmap(matrix=fitz.Matrix(2.0, 2.0), clip=clip)
        out_path = FIGURES_DIR / item["name"]
        pix.save(str(out_path))
        doc.close()
        print(f"Cropped {item['name']} ({pix.width}x{pix.height})")


if __name__ == "__main__":
    fetch_and_crop()
