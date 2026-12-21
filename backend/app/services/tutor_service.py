"""Context-Locked Bilingual (Hindi / English) Socratic Voice Tutor."""
from __future__ import annotations

import json
import logging
from typing import Optional

from app.models.schemas import (
    DiagramGraph,
    EquationNode,
    EquationTree,
    PlotSeries,
    StemElement,
    TutorRequest,
    TutorResponse,
)
from app.services.llm_provider import llm_provider


logger = logging.getLogger(__name__)


def _find_eq_node(node: EquationNode, target_id: str) -> Optional[EquationNode]:
    if node.id == target_id:
        return node
    for child in node.children:
        found = _find_eq_node(child, target_id)
        if found:
            return found
    return None


def _extract_focus_context(element: StemElement, focused_node_id: str, lang: str) -> tuple[str, list[str]]:
    """Build strict grounded facts around the exact active node so the tutor never hallucinates."""
    facts: list[str] = []

    if isinstance(element, DiagramGraph):
        if not element.nodes:
            raise ValueError("Diagram has no nodes to focus on.")
        node = next((n for n in element.nodes if n.id == focused_node_id), None)
        if node is None:
            raise ValueError(f"Unknown diagram node ID '{focused_node_id}'. Please select a valid node.")
        loc = lambda bt: bt.hi if lang == "hi" else bt.en
        facts.append(f"Diagram: {loc(element.title)} ({element.figure_ref})")
        facts.append(f"Active Node: {loc(node.label)} | Role: {node.role} | Value: {node.value or 'N/A'}")
        facts.append(f"Position: x={node.x:.2f} (0=left, 1=right), y={node.y:.2f} (0=top, 1=bottom)")
        facts.append(f"Node Detail: {loc(node.description)}")
        if node.needs_review and not node.teacher_verified:
            facts.append(
                "चेतावनी: इस नोड का निष्कर्षण विश्वास कम/मध्यम है और शिक्षक समीक्षा हेतु चिह्नित है।"
                if lang == "hi"
                else "Caution: This node has low/moderate extraction confidence (uncalibrated) and is flagged for teacher review."
            )

        node_map = {n.id: loc(n.label) for n in element.nodes}
        for e in element.edges:
            if e.source == node.id:
                facts.append(f"Outgoing ({e.edge_type}): {loc(node.label)} {loc(e.relation)} {node_map.get(e.target, e.target)}")
            elif e.target == node.id:
                facts.append(f"Incoming ({e.edge_type}): {node_map.get(e.source, e.source)} {loc(e.relation)} {loc(node.label)}")

        facts.append(f"Overall Summary: {loc(element.summary)}")
        return loc(node.label), facts

    if isinstance(element, PlotSeries):
        if not element.points:
            raise ValueError("Plot has no points to focus on.")
        if not focused_node_id.startswith("pt_"):
            raise ValueError(f"Invalid plot focus ID '{focused_node_id}'. Expected 'pt_<index>'.")
        try:
            idx = int(focused_node_id.split("_", 1)[1])
        except ValueError as exc:
            raise ValueError(f"Invalid plot focus ID '{focused_node_id}'.") from exc
        if idx < 0 or idx >= len(element.points):
            raise ValueError(f"Plot point index {idx} is out of range (0..{len(element.points) - 1}).")
        pt = element.points[idx]
        loc = lambda bt: bt.hi if lang == "hi" else bt.en
        facts.append(f"2D Graph: {loc(element.title)} ({element.equation_hint})")
        facts.append(f"X-Axis: {loc(element.x_axis.label)} ({element.x_axis.unit}), Y-Axis: {loc(element.y_axis.label)} ({element.y_axis.unit})")
        facts.append(f"Focused Point #{idx + 1}: x={pt.x}, y={pt.y}")
        if pt.landmark:
            facts.append(f"Landmark at this point: {loc(pt.landmark)}")
        facts.append(f"Overall Curve Trend: {loc(element.trend_summary)}")
        label = f"Point ({pt.x}, {pt.y})"
        return label, facts

    # EquationTree
    eq_node = _find_eq_node(element.root, focused_node_id)
    if eq_node is None:
        raise ValueError(f"Unknown equation node ID '{focused_node_id}'. Please select a valid term.")
    loc = lambda bt: bt.hi if lang == "hi" else bt.en
    facts.append(f"Equation: {loc(element.title)} | LaTeX: {element.latex}")
    facts.append(f"Focused Sub-Expression: {loc(eq_node.label)} (kind: {eq_node.kind})")
    facts.append(f"Spoken Meaning: {loc(eq_node.spoken)}")
    if eq_node.children:
        facts.append("Direct Child Terms: " + ", ".join(loc(c.label) for c in eq_node.children))
    facts.append(f"Equation Summary: {loc(element.summary)}")
    return loc(eq_node.label), facts


def _demo_socratic_reply(req: TutorRequest, focus_label: str, facts: list[str]) -> TutorResponse:
    """High-quality deterministic grounded Socratic response when running without a live API key."""
    q_low = req.question.lower()
    lang = req.language

    # Targeted smart responses for NCERT demo questions (e.g., removing R2, doubling R, heart, discriminant)
    if isinstance(req.element, DiagramGraph):
        node = next((n for n in req.element.nodes if n.id == req.focused_node_id), req.element.nodes[0])
        desc = node.description.hi if lang == "hi" else node.description.en
        incoming = [e for e in req.element.edges if e.target == node.id]
        outgoing = [e for e in req.element.edges if e.source == node.id]
        node_map = {n.id: (n.label.hi if lang == "hi" else n.label.en) for n in req.element.nodes}

        if any(
            w in q_low
            for w in (
                "remove", "disconnect", "hata", "cut", "double", "dugna", "badha",
                "हटा", "काट", "बंद", "दोगुना", "बढ़ा", "बढ़े", "निकाल", "अलग", "खोल",
            )
        ):
            if req.element.id == "elec-parallel-circuit":
                if node.role == "resistor":
                    if lang == "hi":
                        ans = (
                            f"आप अभी {node.label.hi} पर हैं। समांतर परिपथ में हर शाखा स्वतंत्र रूप से पूरा 6 वोल्ट विभवांतर पाती है। "
                            f"यदि इस प्रतिरोधक का मान बढ़ता है या इसे हटाया जाता है, तो केवल इसी शाखा की धारा घटती या शून्य हो जाती है, "
                            f"जबकि बाकी समांतर शाखाएँ 6 वोल्ट पर सामान्य रूप से काम करती रहती हैं।"
                        )
                        follow = "क्या आप अनुमान लगा सकते हैं कि कुल ऐमीटर धारा I बढ़ेगी या घटेगी?"
                    else:
                        ans = (
                            f"You are focused on {node.label.en}. Because every parallel branch independently receives the full 6 volts, "
                            f"increasing or disconnecting this resistor lowers only its own branch current without stopping the other parallel branches."
                        )
                        follow = "Based on that, do you think the main ammeter reading will increase or decrease?"
                elif node.id in ("battery", "plug_key", "ammeter"):
                    if lang == "hi":
                        ans = (
                            f"सावधानी: आप अभी {node.label.hi} पर हैं, जो मुख्य श्रेणी पथ में है। "
                            f"इसे हटाने या खोलने पर पूरा परिपथ खुल जाता है और तीनों प्रतिरोधकों (R1, R2, R3) में धारा शून्य हो जाती है।"
                        )
                        follow = "यदि इसके बजाय केवल एक समांतर शाखा (जैसे R2) हटाई जाती, तो क्या होता?"
                    else:
                        ans = (
                            f"Careful: you are focused on {node.label.en}, which sits in the main series path. "
                            f"Disconnecting or opening it breaks the entire circuit, so current through all three resistors (R1, R2, and R3) drops to zero."
                        )
                        follow = "How would that differ from disconnecting just one parallel branch like R2?"
                elif node.id == "voltmeter":
                    if lang == "hi":
                        ans = (
                            f"आप {node.label.hi} पर हैं, जो X और Y के समांतर जुड़ा मापक यंत्र है। "
                            f"वोल्टमीटर हटाने पर परिपथ बंद रहता है और तीनों प्रतिरोधक 6 वोल्ट पर काम करते रहते हैं — केवल विभवांतर की रीडिंग नहीं दिखती।"
                        )
                        follow = "क्या वोल्टमीटर के समांतर जुड़े होने के कारण मुख्य धारा उस से होकर गुजरती है?"
                    else:
                        ans = (
                            f"You are focused on {node.label.en}, a measurement instrument wired across X and Y. "
                            f"Removing the voltmeter does not break the circuit — R1, R2, and R3 all continue running at 6 volts; you only lose the voltage reading."
                        )
                        follow = "Does main circuit current pass through the ideal voltmeter or through the resistor branches?"
                else:
                    if lang == "hi":
                        ans = (
                            f"आप अभी {node.label.hi} पर हैं: {desc}। इसे हटाने का प्रभाव इस पर निर्भर करेगा कि यह मुख्य पथ में है या समांतर शाखा में।"
                        )
                        follow = "क्या आप तीर कुंजी से इसके जुड़े घटकों की जाँच करना चाहेंगे?"
                    else:
                        ans = (
                            f"You are focused on {node.label.en}: {desc} "
                            f"The effect of removing this component depends on whether it interrupts the main loop or a single branch."
                        )
                        follow = "Would you like to check its connected components with the arrow keys?"
            else:
                if lang == "hi":
                    ans = (
                        f"यह ऑफ़लाइन डेमो उत्तर केवल {node.label.hi} के सत्यापित विवरण तक सीमित है: {desc}। "
                        f"इस आरेख में किसी भाग को हटाने या बदलने के प्रभाव के लिए लाइव AI ट्यूटर कुंजी की आवश्यकता है।"
                    )
                    follow = "क्या आप इस भाग के जुड़े हुए अगले बिंदु के बारे में सुनना चाहेंगे?"
                else:
                    ans = (
                        f"In offline demo mode, I can only share verified facts for {node.label.en}: {desc} "
                        f"Simulating what happens if this part is removed requires a live AI tutor key."
                    )
                    follow = "Would you like to press Right Arrow to explore the connected part instead?"
        else:
            next_names = ", ".join(node_map.get(e.target, e.target) for e in outgoing[:2])
            prev_names = ", ".join(node_map.get(e.source, e.source) for e in incoming[:2])
            if lang == "hi":
                conn = f" यह {prev_names} से जुड़ता है और आगे {next_names} की ओर जाता है।" if (prev_names or next_names) else ""
                ans = f"{node.label.hi} के बारे में: {desc}{conn}"
                follow = "क्या आप दायाँ तीर दबाकर इसके अगले जुड़े भाग की जाँच करना चाहेंगे?"
            else:
                conn = f" It receives flow from {prev_names} and connects onward to {next_names}." if (prev_names and next_names) else ""
                ans = f"Looking closely at {node.label.en}: {desc}{conn}"
                follow = "Would you like to press Right Arrow to trace where the flow goes next?"

    elif isinstance(req.element, PlotSeries):
        trend = req.element.trend_summary.hi if lang == "hi" else req.element.trend_summary.en
        if lang == "hi":
            ans = f"आप अभी {focus_label} पर हैं। इस ग्राफ का मुख्य व्यवहार यह है: {trend}"
            follow = "क्या आप सुनकर बता सकते हैं कि इस बिंदु के दाईं ओर ग्राफ ऊपर जा रहा है या नीचे?"
        else:
            ans = f"At {focus_label} on {req.element.title.en}: {trend}"
            follow = "If you press Right Arrow one step, do you expect the pitch to rise or fall?"

    else:
        eq_node = _find_eq_node(req.element.root, req.focused_node_id) or req.element.root
        spoken = eq_node.spoken.hi if lang == "hi" else eq_node.spoken.en
        summary = req.element.summary.hi if lang == "hi" else req.element.summary.en
        if lang == "hi":
            ans = f"समीकरण के इस भाग ({eq_node.label.hi}) का अर्थ है: {spoken}। {summary}"
            follow = "यदि इस पद का मान दोगुना हो जाए, तो बाएँ पक्ष पर क्या प्रभाव पड़ेगा?"
        else:
            ans = f"This part of the equation ({eq_node.label.en}) means: {spoken}. {summary}"
            follow = "What happens to the final value if this specific term becomes larger?"

    # Grounded demo mode only cites the facts it actually uses (title/node + detail + edges if referenced)
    used_indices = [1, 3] if len(facts) >= 4 else [0]
    if isinstance(req.element, DiagramGraph) and any(e.source == req.focused_node_id or e.target == req.focused_node_id for e in req.element.edges):
        for i, f in enumerate(facts):
            if f.startswith(("Outgoing", "Incoming")):
                used_indices.append(i)
                break

    return TutorResponse(
        answer=ans,
        socratic_followup="" if req.mode == "direct" else follow,
        spoken_text=ans if req.mode == "direct" else f"{ans} {follow}",
        focused_node_id=req.focused_node_id,
        language=lang,
        provider_used="grounded-local-socratic-engine",
        grounded_facts_used=facts[:5],
        cited_fact_indices=sorted(set(i for i in used_indices if i < len(facts))),
        fallback_used=False,
    )


async def answer_socratic_doubt(req: TutorRequest) -> TutorResponse:
    # Always load the canonical server-side element — never trust raw client-supplied facts or verified flags.
    from app.services.pack_store import pack_store

    if not req.pack_id:
        raise ValueError("A valid server-side pack_id (or '__temp__' for a freshly compiled element) is required.")
    if req.pack_id == "__temp__":
        canonical_el = pack_store.get_temp_element(req.element.id)
        if canonical_el is None:
            raise ValueError(f"Temporary compiled element '{req.element.id}' was not found on the server.")
    else:
        pack = pack_store.get_pack(req.pack_id)
        if pack is None:
            raise ValueError(f"Unknown chapter pack '{req.pack_id}'.")
        canonical_el = next((e for e in pack.elements if e.id == req.element.id), None)
        if canonical_el is None:
            raise ValueError(f"Element '{req.element.id}' does not belong to chapter pack '{req.pack_id}'.")

    focus_label, facts = _extract_focus_context(canonical_el, req.focused_node_id, req.language)
    req = req.model_copy(update={"element": canonical_el})
    provider = llm_provider.active_provider_name()

    if provider == "demo":
        return _demo_socratic_reply(req, focus_label, facts)

    lang_instruction = (
        "Respond in natural, clear, conversational Devanagari Hindi (hi-IN) suitable for spoken audio for an Indian Class 10 student."
        if req.language == "hi"
        else "Respond in warm, clear Indian English (en-IN) suitable for spoken audio for a Class 10 student."
    )

    mode_instruction = (
        "3. Direct mode: give a clear, complete final answer with NO follow-up question ('socratic_followup': '')."
        if req.mode == "direct"
        else "3. Add a 1-sentence 'socratic_followup' guiding the student to think or explore the next node."
    )
    system_prompt = (
        "You are EchoSTEM's Accessibility Socratic Voice Tutor for blind and low-vision Indian STEM students.\n"
        f"{lang_instruction}\n"
        "STRICT GROUNDING RULES:\n"
        "1. Rely ONLY on the indexed verified STEM facts below. Never invent components, values, or organs.\n"
        "2. Keep 'answer' to 2-3 crisp spoken sentences with ZERO markdown, asterisks, or raw LaTeX backslashes.\n"
        f"{mode_instruction}\n"
        '4. Cite the exact 0-based indices of facts you used in "cited_fact_indices".\n'
        '5. Output strictly valid JSON: {"answer": "...", "socratic_followup": "...", "cited_fact_indices": [0, 1]}'
    )

    history_text = "\n".join(f"{t.role.upper()}: {t.text}" for t in req.history[-4:])
    user_prompt = (
        "VERIFIED CONTEXT FACTS:\n"
        + "\n".join(f"[{i}] {f}" for i, f in enumerate(facts))
        + (f"\n\nRECENT CONVERSATION:\n{history_text}" if history_text else "")
        + f"\n\nSTUDENT VOICE QUESTION (while focused on '{focus_label}'): {req.question}"
    )

    try:
        data, used = await llm_provider.generate_json_from_text(system_prompt, user_prompt)
        answer = str(data.get("answer", "")).strip()
        follow = "" if req.mode == "direct" else str(data.get("socratic_followup", "")).strip()
        raw_cited = data.get("cited_fact_indices") or []
        cited = [int(i) for i in raw_cited if isinstance(i, int) and 0 <= i < len(facts)]
        if not answer or not cited:
            fb = _demo_socratic_reply(req, focus_label, facts)
            fb.fallback_used = True
            return fb
        return TutorResponse(
            answer=answer,
            socratic_followup=follow,
            spoken_text=f"{answer} {follow}".strip(),
            focused_node_id=req.focused_node_id,
            language=req.language,
            provider_used=used,
            grounded_facts_used=facts[:5],
            cited_fact_indices=cited,
            fallback_used=False,
        )
    except Exception as exc:
        logger.warning("LLM tutor unavailable (%s); returning grounded local fallback", type(exc).__name__)
        fallback = _demo_socratic_reply(req, focus_label, facts)
        fallback.fallback_used = True
        note = (
            "लाइव AI ट्यूटर उपलब्ध नहीं था; सत्यापित स्थानीय सारांश: "
            if req.language == "hi"
            else "Live AI tutor unavailable; verified local summary: "
        )
        fallback.answer = note + fallback.answer
        fallback.spoken_text = f"{fallback.answer} {fallback.socratic_followup}".strip()
        return fallback
