"""Multimodal Visual-to-Semantic-Graph & Equation-AST Compiler with 1-Shot Self-Repair."""
from __future__ import annotations

import base64
import json
import uuid
from typing import Literal

from app.models.schemas import (
    BilingualText,
    CompileResponse,
    DiagramEdge,
    DiagramGraph,
    DiagramNode,
    EquationNode,
    EquationTree,
    PlotAxis,
    PlotPoint,
    PlotSeries,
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
1. Provide BOTH natural Indian English ('en') AND natural Devanagari Hindi ('hi') for every bilingual field.
2. Never hallucinate components not visible in the image. For any faint/uncertain label, set 'confidence' below 0.78 and 'needs_review': true.
3. For 'diagram_graph': every node needs normalized x (0.0 left -> 1.0 right) and y (0.0 top -> 1.0 bottom) for stereo audio panning, plus bbox [x1,y1,x2,y2], and edges must reference exact node IDs using keys "from" and "to".
4. For 'plot_series': provide ordered (x, y) points covering the curve plus explicit landmarks (root, vertex_min, vertex_max, intercept).
5. For 'equation_tree': provide 'latex', a valid Python/SymPy expression in 'sympy_raw' (e.g. "Eq(V, I*R)"), and a recursive 'root' tree breaking down LHS, fractions (numerator/denominator), roots, and powers with clear spoken text.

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
    {{"from": "node_1", "to": "node_2", "relation": {{"en": "...", "hi": "..."}}, "direction": "forward"}}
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


def _parse_element_dict(payload: dict) -> StemElement:
    el_type = payload.get("type", "diagram_graph")
    if not payload.get("id"):
        payload["id"] = f"compiled-{uuid.uuid4().hex[:8]}"
    if el_type == "plot_series":
        return validate_stem_element(PlotSeries.model_validate(payload))
    if el_type == "equation_tree":
        return validate_stem_element(EquationTree.model_validate(payload))
    return validate_stem_element(DiagramGraph.model_validate(payload))


def _build_demo_compiled_element(filename: str, target_type: CompilerTargetType) -> StemElement:
    """
    Intelligent deterministic demo compiler used when no live LLM API key is configured.
    Produces a realistic NCERT STEM visual with an intentional low-confidence flag so judges
    can test the full Compile -> Verify -> Teacher Override -> Spatial Audio Explorer loop offline.
    """
    uid = uuid.uuid4().hex[:6]
    lower = filename.lower()

    if target_type == "equation_tree" or any(k in lower for k in ("eq", "formula", "math", "ohm", "quad")):
        eq = EquationTree(
            id=f"compiled-eq-{uid}",
            title=BilingualText(
                en="Joule's Law of Heating (Compiled from Upload)",
                hi="जूल का तापन नियम (अपलोड से संकलित)",
            ),
            figure_ref=f"Uploaded: {filename}",
            latex="H = I^2 R t",
            sympy_raw="Eq(H, I**2 * R * t)",
            summary=BilingualText(
                en="Heat produced H in a resistor is directly proportional to the square of current I, resistance R, and time t.",
                hi="किसी प्रतिरोधक में उत्पन्न ऊष्मा H, धारा I के वर्ग, प्रतिरोध R और समय t के अनुक्रमानुपाती होती है।",
            ),
            static_alt_text=BilingualText(
                en="H equals I squared R t.",
                hi="H बराबर I वर्ग R t।",
            ),
            confidence=0.96,
            root=EquationNode(
                id="joule_root",
                kind="equality",
                label=BilingualText(en="Full Equation: H = I²Rt", hi="पूर्ण समीकरण: H = I²Rt"),
                spoken=BilingualText(
                    en="Heat H equals current I squared, times resistance R, times time t",
                    hi="ऊष्मा H बराबर है धारा I के वर्ग, गुणा प्रतिरोध R, गुणा समय t",
                ),
                latex_fragment="H = I^2 R t",
                children=[
                    EquationNode(
                        id="joule_lhs",
                        kind="variable",
                        label=BilingualText(en="Left Side: Heat H (Joules)", hi="बायाँ पक्ष: ऊष्मा H (जूल)"),
                        spoken=BilingualText(en="Heat energy H measured in Joules", hi="जूल में मापी गई ऊष्मा ऊर्जा H"),
                        latex_fragment="H",
                    ),
                    EquationNode(
                        id="joule_rhs",
                        kind="product",
                        label=BilingualText(en="Right Side Product: I² × R × t", hi="दायाँ पक्ष गुणनफल: I² × R × t"),
                        spoken=BilingualText(
                            en="Product of three factors: I squared, R, and t. Press Down Arrow to inspect each factor",
                            hi="तीन कारकों का गुणनफल: I वर्ग, R और t। प्रत्येक कारक सुनने के लिए नीचे का तीर दबाएँ",
                        ),
                        latex_fragment="I^2 R t",
                        children=[
                            EquationNode(
                                id="joule_i2",
                                kind="power",
                                label=BilingualText(en="Current Squared: I²", hi="धारा का वर्ग: I²"),
                                spoken=BilingualText(
                                    en="I raised to the power 2 — doubling current quadruples heat!",
                                    hi="I की घात 2 — धारा दोगुनी करने पर ऊष्मा चार गुनी हो जाती है!",
                                ),
                                latex_fragment="I^2",
                            ),
                            EquationNode(
                                id="joule_r",
                                kind="variable",
                                label=BilingualText(en="Resistance: R (Ohms)", hi="प्रतिरोध: R (ओम)"),
                                spoken=BilingualText(en="Resistance R in Ohms", hi="ओम में प्रतिरोध R"),
                                latex_fragment="R",
                            ),
                            EquationNode(
                                id="joule_t",
                                kind="variable",
                                label=BilingualText(en="Time: t (Seconds)", hi="समय: t (सेकंड)"),
                                spoken=BilingualText(en="Time duration t in seconds", hi="सेकंड में समय अवधि t"),
                                latex_fragment="t",
                            ),
                        ],
                    ),
                ],
            ),
        )
        return validate_stem_element(eq)

    if target_type == "plot_series" or any(k in lower for k in ("plot", "graph", "curve", "vel", "motion")):
        plot = PlotSeries(
            id=f"compiled-plot-{uid}",
            title=BilingualText(
                en="Uniform Acceleration Velocity-Time Graph (Compiled)",
                hi="एकसमान त्वरण वेग-समय ग्राफ (संकलित)",
            ),
            figure_ref=f"Uploaded: {filename}",
            equation_hint="v = u + a*t (u = 2 m/s, a = 2 m/s²)",
            x_axis=PlotAxis(label=BilingualText(en="Time t", hi="समय t"), min=0, max=5, unit="s"),
            y_axis=PlotAxis(label=BilingualText(en="Velocity v", hi="वेग v"), min=0, max=12, unit="m/s"),
            points=[
                PlotPoint(x=0, y=2, landmark=BilingualText(en="Initial velocity u = 2 m/s at t = 0", hi="t = 0 पर प्रारंभिक वेग u = 2 m/s"), landmark_kind="intercept"),
                PlotPoint(x=1, y=4),
                PlotPoint(x=2, y=6, landmark=BilingualText(en="t = 2 s, v = 6 m/s — constant acceleration 2 m/s²", hi="t = 2 s पर वेग 6 m/s — स्थिर त्वरण 2 m/s²"), landmark_kind="linear_point"),
                PlotPoint(x=3, y=8),
                PlotPoint(x=4, y=10),
                PlotPoint(x=5, y=12, landmark=BilingualText(en="Final velocity 12 m/s at t = 5 s", hi="t = 5 s पर अंतिम वेग 12 m/s"), landmark_kind="vertex_max"),
            ],
            trend_summary=BilingualText(
                en="Straight upward slope starting at (0 s, 2 m/s) and rising to (5 s, 12 m/s), indicating constant acceleration of 2 m/s².",
                hi="(0 s, 2 m/s) से (5 s, 12 m/s) तक सीधी ऊपर जाती रेखा, जो 2 m/s² के एकसमान त्वरण को दर्शाती है।",
            ),
            static_alt_text=BilingualText(
                en="Velocity-time graph showing a rising straight line.",
                hi="वेग-समय ग्राफ जो ऊपर उठती सीधी रेखा दर्शाता है।",
            ),
            confidence=0.94,
        )
        return validate_stem_element(plot)

    # Default: Series Circuit / Optics Ray Diagram
    diag = DiagramGraph(
        id=f"compiled-diag-{uid}",
        title=BilingualText(
            en="Concave Mirror Ray Diagram — Object Beyond C (Compiled)",
            hi="अवतल दर्पण किरण आरेख — वस्तु C से परे (संकलित)",
        ),
        figure_ref=f"Uploaded: {filename}",
        summary=BilingualText(
            en="An object AB placed beyond the center of curvature C sends rays to the concave mirror, reflecting through principal focus F to form a real, inverted, diminished image between C and F.",
            hi="वक्रता केंद्र C से परे रखी वस्तु AB से किरणें अवतल दर्पण पर पड़कर मुख्य फोकस F से गुजरती हैं और C व F के बीच वास्तविक, उल्टा तथा छोटा प्रतिबिंब बनाती हैं।",
        ),
        static_alt_text=BilingualText(
            en="Ray diagram of a concave mirror with object beyond C and image between C and F.",
            hi="अवतल दर्पण का किरण आरेख जिसमें वस्तु C से परे और प्रतिबिंब C व F के बीच है।",
        ),
        nodes=[
            DiagramNode(
                id="object_ab",
                label=BilingualText(en="Object AB (Beyond C)", hi="वस्तु AB (C से परे)"),
                role="object",
                description=BilingualText(
                    en="Upright arrow placed on the far left of the principal axis beyond center of curvature C.",
                    hi="मुख्य अक्ष के सबसे बाईं ओर वक्रता केंद्र C से परे रखी सीधी वस्तु।",
                ),
                x=0.14,
                y=0.42,
                bbox=[0.09, 0.25, 0.20, 0.56],
                value="Upright",
                confidence=0.95,
            ),
            DiagramNode(
                id="center_c",
                label=BilingualText(en="Center of Curvature (C)", hi="वक्रता केंद्र (C)"),
                role="optical_point",
                description=BilingualText(
                    en="Located at 2f on the principal axis. A ray passing through C retraces its own path after reflection.",
                    hi="मुख्य अक्ष पर 2f दूरी पर स्थित। C से गुजरने वाली किरण परावर्तन के बाद उसी मार्ग पर लौटती है।",
                ),
                x=0.36,
                y=0.55,
                bbox=[0.32, 0.50, 0.40, 0.60],
                value="R = 2f",
                confidence=0.93,
            ),
            DiagramNode(
                id="image_a1b1",
                label=BilingualText(en="Formed Image A'B' (Between C & F)", hi="प्रतिबिंब A'B' (C और F के बीच)"),
                role="image",
                description=BilingualText(
                    en="Real, inverted, and smaller than the object, formed below the principal axis between C and F.",
                    hi="C और F के बीच मुख्य अक्ष के नीचे बना वास्तविक, उल्टा और वस्तु से छोटा प्रतिबिंब।",
                ),
                x=0.52,
                y=0.66,
                bbox=[0.47, 0.56, 0.57, 0.76],
                value="Real & Inverted",
                confidence=0.74,
                needs_review=True,
            ),
            DiagramNode(
                id="focus_f",
                label=BilingualText(en="Principal Focus (F)", hi="मुख्य फोकस (F)"),
                role="optical_point",
                description=BilingualText(
                    en="Rays parallel to the principal axis reflect from the mirror and converge precisely through Focus F.",
                    hi="मुख्य अक्ष के समांतर आने वाली किरणें दर्पण से परावर्तन के बाद मुख्य फोकस F से होकर गुजरती हैं।",
                ),
                x=0.68,
                y=0.55,
                bbox=[0.64, 0.50, 0.72, 0.60],
                value="f = R/2",
                confidence=0.96,
            ),
            DiagramNode(
                id="concave_mirror",
                label=BilingualText(en="Concave Mirror Surface (Pole P)", hi="अवतल दर्पण सतह (ध्रुव P)"),
                role="mirror",
                description=BilingualText(
                    en="Inward-curving reflecting surface on the far right with pole P at the principal axis intersection.",
                    hi="दाईं ओर अंदर की ओर वक्रित परावर्तक सतह जिसका ध्रुव P मुख्य अक्ष पर स्थित है।",
                ),
                x=0.88,
                y=0.52,
                bbox=[0.82, 0.20, 0.94, 0.82],
                value="Converging Mirror",
                confidence=0.97,
            ),
        ],
        edges=[
            DiagramEdge(**{"from": "object_ab", "to": "concave_mirror", "relation": BilingualText(en="emits parallel ray hitting", hi="समांतर किरण भेजती है"), "direction": "forward"}),
            DiagramEdge(**{"from": "concave_mirror", "to": "focus_f", "relation": BilingualText(en="reflects parallel ray through", hi="समांतर किरण परावर्तित करती है"), "direction": "forward"}),
            DiagramEdge(**{"from": "focus_f", "to": "image_a1b1", "relation": BilingualText(en="intersects second ray to form", hi="दूसरी किरण से मिलकर बनाती है"), "direction": "forward"}),
            DiagramEdge(**{"from": "object_ab", "to": "center_c", "relation": BilingualText(en="sends second ray straight through", hi="दूसरी किरण सीधे भेजती है"), "direction": "forward"}),
            DiagramEdge(**{"from": "center_c", "to": "image_a1b1", "relation": BilingualText(en="meets reflected ray at", hi="परावर्तित किरण से मिलती है"), "direction": "forward"}),
        ],
    )
    return validate_stem_element(diag)


def _measured_access_pct(element: StemElement) -> float:
    """Share of the compiled visual that is verified (not flagged for teacher review)."""
    if isinstance(element, DiagramGraph):
        ok = sum(1 for n in element.nodes if not (n.needs_review and not n.teacher_verified))
        return round(100.0 * ok / max(1, len(element.nodes)), 1)
    return 0.0 if element.needs_review else 100.0


async def compile_stem_upload(
    file_bytes: bytes,
    filename: str,
    page_number: int = 1,
    target_type: CompilerTargetType = "auto",
) -> CompileResponse:
    """
    Ingest an NCERT PDF page or textbook image, extract raw screen-reader baseline,
    run multimodal VLM compilation with 1-shot self-repair on validation failure,
    and return a verified StemElement + preview image.
    """
    img_bytes, mime_type, raw_before, before_pct = extract_page_for_compiler(
        file_bytes=file_bytes,
        filename=filename,
        page_number=page_number,
    )
    preview_b64 = f"data:{mime_type};base64,{base64.b64encode(img_bytes).decode('ascii')}"

    provider = llm_provider.active_provider_name()
    self_repaired = False

    if provider == "demo":
        element = _build_demo_compiled_element(filename, target_type)
        element.title = BilingualText(
            en=f"[DEMO SAMPLE - not read from your upload] {element.title.en}",
            hi=f"[डेमो नमूना - आपके अपलोड से नहीं] {element.title.hi}",
        )
        return CompileResponse(
            provider_used="demo-offline-compiler (set GEMINI_API_KEY in .env for real compilation)",
            page_number=page_number,
            raw_screen_reader_before=raw_before,
            audit_before_pct=before_pct,
            audit_after_pct=0.0,
            self_repaired=False,
            is_demo_sample=True,
            element=element,
            preview_image_base64=preview_b64,
        )

    prompt = _COMPILER_PROMPT_TEMPLATE.format(target_type=target_type)
    raw_json, provider_used = await llm_provider.generate_json_from_image(
        prompt=prompt,
        image_bytes=img_bytes,
        mime_type=mime_type,
    )

    try:
        element = _parse_element_dict(raw_json)
    except Exception as first_err:
        # 1-Shot Automated Self-Repair Loop
        repair_prompt = (
            f"{prompt}\n\nYour previous JSON failed Pydantic/SymPy/NetworkX validation with error:\n"
            f"{first_err}\n\nPrevious JSON:\n{json.dumps(raw_json)[:2000]}\n\n"
            "Return ONLY the corrected valid JSON."
        )
        repaired_json, provider_used = await llm_provider.generate_json_from_image(
            prompt=repair_prompt,
            image_bytes=img_bytes,
            mime_type=mime_type,
        )
        element = _parse_element_dict(repaired_json)
        self_repaired = True

    return CompileResponse(
        provider_used=provider_used,
        page_number=page_number,
        raw_screen_reader_before=raw_before,
        audit_before_pct=before_pct,
        audit_after_pct=_measured_access_pct(element),
        self_repaired=self_repaired,
        element=element,
        preview_image_base64=preview_b64,
    )
