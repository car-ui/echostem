"""Multimodal Visual-to-Semantic-Graph & Equation-AST Compiler with 1-Shot Self-Repair."""
from __future__ import annotations

import base64
import json
import uuid
from datetime import datetime, timezone
from typing import Literal

from app.models.schemas import (
    CompileResponse,
    DiagramGraph,
    EquationTree,
    PlotSeries,
    SourceProvenance,
    StemElement,
)
from app.services.llm_provider import llm_provider
from app.services.pdf_auditor import extract_page_for_compiler
from app.services.validator_service import validate_stem_element


CompilerTargetType = Literal["auto", "diagram_graph", "plot_series", "equation_tree"]


_COMPILER_PROMPT_TEMPLATE = """You are EchoSTEM's Multimodal Accessibility Compiler for Indian Class 9-12 STEM textbooks (NCERT/DIKSHA).
Analyze the provided STEM textbook page or diagram image and compile its primary visual into ONE strictly valid JSON object.

Requested target type: {target_type} (if 'auto', choose the best fit among 'diagram_graph', 'plot_series', or 'equation_tree').

CRITICAL RULES:
1. If the image contains ONLY plain prose, exercise questions, or text with NO diagram, 2D plot, or mathematical equation, return {{"type": "none", "reason": "No STEM visual found in image."}}. NEVER fabricate a diagram from prose!
2. Provide BOTH natural Indian English ('en') AND natural Devanagari Hindi ('hi') for every bilingual field.
3. Never hallucinate components not visible in the image. For any faint/uncertain label, set 'confidence' below 0.78 and 'needs_review': true.
4. For 'diagram_graph': every node needs normalized x (0.0 left -> 1.0 right) and y (0.0 top -> 1.0 bottom) for stereo audio panning, plus bbox [x1,y1,x2,y2], and a specific role from: power_source (battery/cell), switch (plug key), meter (ammeter/voltmeter), resistor, bulb, junction, lens_mirror, vessel_in, vessel_out, filtration, reabsorption, exchange, output, heart_chamber_deox, heart_chamber_ox, oxygenation_site, systemic_capillaries, barrier. Edges must reference exact node IDs using keys "from", "to", and "edge_type" from: current_flow (directed electric current), electrical_connection (wire link), measures_across (voltmeter across two points), anatomical_flow (blood/filtrate flow), structural_boundary (septum/wall), optical_ray (light ray), contains (parent encloses child).
5. For 'plot_series': provide ordered (x, y) points covering the FULL visible axis range of the curve plus explicit landmarks (root, vertex_min, vertex_max, intercept, linear_point).
6. For 'equation_tree': provide 'latex', a valid Python/SymPy expression in 'sympy_raw' (e.g. "Eq(V, I*R)"; sin/cos/tan/log/exp/pi and fractional powers like x**(1/2) are supported), and a recursive 'root' tree breaking down LHS, fractions (numerator/denominator), roots, and powers with clear spoken text. If the equation contains '±' (e.g. the Quadratic Formula), 'sympy_raw' MUST use Tuple(Eq(..., ... + ...), Eq(..., ... - ...)) so both branches are preserved!

Return ONLY valid JSON matching the exact schema for the chosen type:

If type == "diagram_graph":
{{
  "id": "compiled-diagram-1",
  "type": "diagram_graph",
  "title": {{"en": "...", "hi": "..."}},
  "figure_ref": "...",
  "summary": {{"en": "...", "hi": "..."}},
  "static_alt_text": {{"en": "...", "hi": "..."}},
  "nodes": [
    {{
      "id": "node_1",
      "label": {{"en": "...", "hi": "..."}},
      "role": "component",
      "description": {{"en": "...", "hi": "..."}},
      "x": 0.2, "y": 0.5, "bbox": [0.1, 0.4, 0.3, 0.6],
      "value": "...", "confidence": 0.92, "needs_review": false
    }}
  ],
  "edges": [
    {{"from": "node_1", "to": "node_2", "edge_type": "electrical_connection", "relation": {{"en": "...", "hi": "..."}}, "direction": "forward"}}
  ]
}}

If type == "plot_series":
{{
  "id": "compiled-plot-1",
  "type": "plot_series",
  "title": {{"en": "...", "hi": "..."}},
  "figure_ref": "...",
  "equation_hint": "...",
  "x_axis": {{"label": {{"en": "...", "hi": "..."}}, "min": 0, "max": 10, "unit": ""}},
  "y_axis": {{"label": {{"en": "...", "hi": "..."}}, "min": 0, "max": 10, "unit": ""}},
  "points": [
    {{"x": 0, "y": 0, "landmark": {{"en": "...", "hi": "..."}}, "landmark_kind": "intercept"}}
  ],
  "trend_summary": {{"en": "...", "hi": "..."}},
  "static_alt_text": {{"en": "...", "hi": "..."}},
  "confidence": 0.94
}}

If type == "equation_tree":
{{
  "id": "compiled-eq-1",
  "type": "equation_tree",
  "title": {{"en": "...", "hi": "..."}},
  "figure_ref": "...",
  "latex": "V = I R",
  "sympy_raw": "Eq(V, I*R)",
  "summary": {{"en": "...", "hi": "..."}},
  "static_alt_text": {{"en": "...", "hi": "..."}},
  "confidence": 0.95,
  "root": {{
    "id": "root",
    "kind": "equality",
    "label": {{"en": "...", "hi": "..."}},
    "spoken": {{"en": "...", "hi": "..."}},
    "latex_fragment": "V = I R",
    "children": []
  }}
}}
"""


def _parse_element_dict(payload: dict, target_type: CompilerTargetType = "auto") -> StemElement:
    el_type = payload.get("type", "diagram_graph")
    if el_type == "none":
        reason = payload.get("reason") or "No STEM visual (diagram, plot, or equation) found in image."
        raise ValueError(f"Abstained: {reason}")
    if target_type != "auto" and el_type != target_type:
        raise ValueError(f"Expected target_type='{target_type}' but compiler returned '{el_type}'.")
    # Always mint a unique server-side ID so AI-copied template IDs never collide or overwrite saved items
    prefix = {"diagram_graph": "diag", "plot_series": "plot", "equation_tree": "eq"}.get(el_type, "stem")
    payload["id"] = f"compiled-{prefix}-{uuid.uuid4().hex[:8]}"
    if el_type == "plot_series":
        return validate_stem_element(PlotSeries.model_validate(payload))
    if el_type == "equation_tree":
        return validate_stem_element(EquationTree.model_validate(payload))
    return validate_stem_element(DiagramGraph.model_validate(payload))


def _measured_access_pct(element: StemElement) -> float:
    """Share of the compiled visual that is verified (not flagged for teacher review)."""
    if isinstance(element, DiagramGraph):
        ok = sum(1 for n in element.nodes if not (n.needs_review and not n.teacher_verified))
        return round(100.0 * ok / max(1, len(element.nodes)), 1)
    return 0.0 if element.needs_review else 100.0


async def critique_compiled_element(
    element: StemElement,
    image_bytes: bytes,
    mime_type: str = "image/png",
) -> StemElement:
    """Optional second-pass visual critique: ask the LLM what is missing or wrong and flag those parts."""
    critique_prompt = (
        "You are a strict STEM textbook QA reviewer. Compare the image with the extracted JSON below.\n"
        "List any missing labeled parts, wrong values, or wrong connections/directions.\n"
        'Return ONLY JSON: {"flagged_node_ids": ["id1"], "issues": ["short issue description"]}\n\n'
        f"EXTRACTED JSON:\n{element.model_dump_json(by_alias=True)[:12000]}"
    )
    try:
        crit, _ = await llm_provider.generate_json_from_image(
            prompt=critique_prompt,
            image_bytes=image_bytes,
            mime_type=mime_type,
        )
    except Exception:
        return element

    issues = [str(x).strip() for x in (crit.get("issues") or []) if str(x).strip()]
    flagged_ids = {str(x).strip() for x in (crit.get("flagged_node_ids") or []) if str(x).strip()}
    if not issues and not flagged_ids:
        return element

    if isinstance(element, DiagramGraph):
        for n in element.nodes:
            if n.id in flagged_ids and not n.teacher_verified:
                n.needs_review = True
        element.validation.warnings.extend(f"AI_CRITIQUE_FLAG: {msg}" for msg in issues)
        if "AI_CRITIQUE_FLAG" not in element.validation.warning_codes:
            element.validation.warning_codes.append("AI_CRITIQUE_FLAG")
        element.validation.requires_educator_review = True
    else:
        element.needs_review = True
        element.validation.warnings.extend(f"AI_CRITIQUE_FLAG: {msg}" for msg in issues)
    return element


async def compile_stem_upload(
    file_bytes: bytes,
    filename: str,
    page_number: int = 1,
    target_type: CompilerTargetType = "auto",
    session_id: str = "default",
    enable_critique: bool = False,
) -> CompileResponse:
    """
    Ingest an NCERT PDF page or textbook image, extract raw screen-reader baseline,
    run multimodal VLM compilation with 1-shot self-repair on parse/validation failure,
    and return a structurally validated StemElement + preview image.
    """
    import asyncio

    img_bytes, mime_type, raw_before, before_pct = await asyncio.to_thread(
        extract_page_for_compiler,
        file_bytes=file_bytes,
        filename=filename,
        page_number=page_number,
    )
    preview_b64 = f"data:{mime_type};base64,{base64.b64encode(img_bytes).decode('ascii')}"

    provider = llm_provider.active_provider_name()
    self_repaired = False

    if provider == "demo":
        raise ValueError(
            "Live compilation requires an AI provider key (GEMINI_API_KEY, OPENAI_API_KEY, or OPENROUTER_API_KEY in .env). "
            "Without a key, arbitrary uploads are not compiled — explore the NCERT chapters in the Explore tab instead."
        )

    prompt = _COMPILER_PROMPT_TEMPLATE.format(target_type=target_type)
    raw_json: dict | None = None

    try:
        raw_json, provider_used = await llm_provider.generate_json_from_image(
            prompt=prompt,
            image_bytes=img_bytes,
            mime_type=mime_type,
        )
        element = _parse_element_dict(raw_json, target_type=target_type)
    except ValueError as ve:
        if str(ve).startswith("Abstained:"):
            raise
        prior = json.dumps(raw_json)[:12000] if raw_json is not None else "(malformed or non-JSON response)"
        repair_prompt = (
            f"{prompt}\n\nYour previous response failed JSON parsing or validation with error:\n"
            f"{ve}\n\nPrevious JSON:\n{prior}\n\n"
            "Return ONLY the corrected valid JSON (or type='none' if no visual is present)."
        )
        repaired_json, provider_used = await llm_provider.generate_json_from_image(
            prompt=repair_prompt,
            image_bytes=img_bytes,
            mime_type=mime_type,
        )
        element = _parse_element_dict(repaired_json, target_type=target_type)
        self_repaired = True
    except Exception as first_err:
        if isinstance(first_err, TimeoutError):
            raise
        prior = json.dumps(raw_json)[:12000] if raw_json is not None else "(no valid JSON returned)"
        repair_prompt = (
            f"{prompt}\n\nYour previous JSON failed Pydantic/SymPy/NetworkX validation with error:\n"
            f"{first_err}\n\nPrevious JSON:\n{prior}\n\n"
            "Return ONLY the corrected valid JSON."
        )
        repaired_json, provider_used = await llm_provider.generate_json_from_image(
            prompt=repair_prompt,
            image_bytes=img_bytes,
            mime_type=mime_type,
        )
        element = _parse_element_dict(repaired_json, target_type=target_type)
        self_repaired = True

    element.provenance = SourceProvenance(
        filename=filename,
        page_number=page_number,
        provider=provider_used,
        schema_version="1.0",
        compiled_at=datetime.now(timezone.utc).isoformat(),
    )
    if enable_critique:
        element = await critique_compiled_element(element, img_bytes, mime_type)
    from app.services.pack_store import pack_store

    pack_store.register_temp_element(element, session_id=session_id)
    return CompileResponse(
        provider_used=provider_used,
        page_number=page_number,
        raw_screen_reader_before=raw_before,
        audit_before_pct=before_pct,
        audit_after_pct=_measured_access_pct(element),
        self_repaired=self_repaired,
        is_demo_sample=False,
        element=element,
        preview_image_base64=preview_b64,
    )
