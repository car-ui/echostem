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


def _fmt_num(x: float) -> str:
    return f"{x:.1f}" if abs(x - round(x, 1)) < 1e-6 else f"{x:.2f}"


def _compute_circuit_facts(cs: Optional[object], hi: bool, hyp_r1_off: bool = False, hyp_r2_off: bool = False, hyp_r3_off: bool = False, hyp_sw_open: bool = False) -> dict:
    """Single source of truth for the bundled Fig 11.7 / Example 11.8 parallel circuit."""
    v_val = float(getattr(cs, "v", 12.0)) if cs is not None else 12.0
    r1_val = float(getattr(cs, "r1", 5.0)) if cs is not None else 5.0
    r2_val = float(getattr(cs, "r2", 10.0)) if cs is not None else 10.0
    r3_val = float(getattr(cs, "r3", 30.0)) if cs is not None else 30.0
    r1_on = (bool(getattr(cs, "r1_on", True)) if cs is not None else True) and (not hyp_r1_off)
    r2_on = (bool(getattr(cs, "r2_on", True)) if cs is not None else True) and (not hyp_r2_off)
    r3_on = (bool(getattr(cs, "r3_on", True)) if cs is not None else True) and (not hyp_r3_off)
    sw_closed = (bool(getattr(cs, "switch_closed", True)) if cs is not None else True) and (not hyp_sw_open)

    branches = [
        {"id": "resistor_r1", "name": "R1", "r": r1_val, "on": r1_on, "i": (v_val / r1_val) if (sw_closed and r1_on and r1_val > 0) else 0.0},
        {"id": "resistor_r2", "name": "R2", "r": r2_val, "on": r2_on, "i": (v_val / r2_val) if (sw_closed and r2_on and r2_val > 0) else 0.0},
        {"id": "resistor_r3", "name": "R3", "r": r3_val, "on": r3_on, "i": (v_val / r3_val) if (sw_closed and r3_on and r3_val > 0) else 0.0},
    ]
    connected = [b for b in branches if b["on"] and b["r"] > 0]
    g_net = sum(1.0 / b["r"] for b in connected)
    rp_val = (1.0 / g_net) if g_net > 0 else None
    rp_str = (f"{rp_val:.2f}".rstrip("0").rstrip(".") + " Ω") if rp_val is not None else ("खुला (कोई शाखा जुड़ी नहीं)" if hi else "open (no branches connected)")
    i_tot = sum(b["i"] for b in branches)

    if sw_closed and connected:
        max_i = max(b["i"] for b in connected)
        min_i = min(b["i"] for b in connected)
        max_branches = [b for b in connected if abs(b["i"] - max_i) < 1e-6]
        min_branches = [b for b in connected if abs(b["i"] - min_i) < 1e-6]
    else:
        max_i = 0.0
        min_i = 0.0
        max_branches = []
        min_branches = []

    is_default = (
        cs is None
        and not (hyp_r1_off or hyp_r2_off or hyp_r3_off or hyp_sw_open)
    ) or (
        sw_closed and r1_on and r2_on and r3_on
        and abs(v_val - 12.0) < 1e-6 and abs(r1_val - 5.0) < 1e-6
        and abs(r2_val - 10.0) < 1e-6 and abs(r3_val - 30.0) < 1e-6
    )

    branch_summary = ", ".join(
        f"{b['name']} ({_fmt_num(b['r'])} Ω): {'ON' if b['on'] else 'OFF'} → {_fmt_num(b['i'])} A"
        for b in branches
    )
    max_names = ", ".join(f"{b['name']} ({_fmt_num(b['r'])} Ω)" for b in max_branches) or ("कोई नहीं" if hi else "none")
    min_names = ", ".join(f"{b['name']} ({_fmt_num(b['r'])} Ω)" for b in min_branches) or ("कोई नहीं" if hi else "none")

    return {
        "v": v_val,
        "sw_closed": sw_closed,
        "branches": branches,
        "connected": connected,
        "g_net": g_net,
        "rp_val": rp_val,
        "rp_str": rp_str,
        "i_tot": i_tot,
        "max_i": max_i,
        "min_i": min_i,
        "max_branches": max_branches,
        "min_branches": min_branches,
        "max_names": max_names,
        "min_names": min_names,
        "is_default": is_default,
        "prompt_fact": (
            f"ACTIVE CIRCUIT STATE ({'original closed Example 11.8' if is_default else 'learner What-If scenario'}): "
            f"V = {_fmt_num(v_val)} V, main switch = {'CLOSED' if sw_closed else 'OPEN'}, "
            f"source current I_total = {_fmt_num(i_tot)} A, "
            f"equivalent resistance across Junction X–Y Rp = {rp_str}. "
            f"Branches: {branch_summary}. "
            f"Largest current branch(es): {max_names} at {_fmt_num(max_i)} A. "
            f"Smallest active branch(es): {min_names} at {_fmt_num(min_i)} A. "
            f"IMPORTANT: Answer ONLY using this active circuit state, never disconnected branches."
        ),
    }


def _extract_focus_context(element: StemElement, focused_node_id: str, lang: str, circuit_state: Optional[object] = None) -> tuple[str, list[str]]:
    """Build strict grounded facts around the exact active node so the tutor never hallucinates."""
    facts: list[str] = []

    if isinstance(element, DiagramGraph):
        if not element.nodes:
            raise ValueError("Diagram has no nodes to focus on.")
        node = next((n for n in element.nodes if n.id == focused_node_id), None)
        if node is None:
            raise ValueError(f"Unknown diagram node ID '{focused_node_id}'. Please select a valid node.")
        loc = lambda bt: bt.hi if lang == "hi" else bt.en
        facts.append(f"Diagram: {loc(element.title)} ({element.figure_ref}) | Graph revision: v{element.revision}")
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
            state_tag = f" [review_state={e.review_state}]" if e.review_state != "checked" else ""
            if e.source == node.id:
                facts.append(f"Outgoing ({e.edge_type}{state_tag}): {loc(node.label)} {loc(e.relation)} {node_map.get(e.target, e.target)}")
            elif e.target == node.id:
                facts.append(f"Incoming ({e.edge_type}{state_tag}): {node_map.get(e.source, e.source)} {loc(e.relation)} {loc(node.label)}")

        all_parts = "; ".join(f"{loc(n.label)} ({n.value or n.role})" for n in element.nodes)
        facts.append(f"All Figure Parts: {all_parts}")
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
        facts.append(f"X-Axis: {loc(element.x_axis.label)} ({element.x_axis.min_val} to {element.x_axis.max_val} {element.x_axis.unit}), Y-Axis: {loc(element.y_axis.label)} ({element.y_axis.min_val} to {element.y_axis.max_val} {element.y_axis.unit})")
        facts.append(f"Focused Point #{idx + 1}: x={pt.x}, y={pt.y}")
        if pt.landmark:
            facts.append(f"Landmark at this point: {loc(pt.landmark)}")
        all_marks = "; ".join(f"({p.x}, {p.y}): {loc(p.landmark)}" for p in element.points if p.landmark)
        if all_marks:
            facts.append(f"All Landmarks: {all_marks}")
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


import re

_FLOW_EDGE_TYPES = {"current_flow", "electrical_connection", "anatomical_flow", "optical_ray"}

# Hand-authored 1-sentence plain-language summaries so "Explain in simpler words" never cuts decimals (N2)
_SIMPLE_NODE_SUMMARIES: dict[str, tuple[str, str]] = {
    "battery": (
        "The 12 V battery pushes electric current around the whole circuit.",
        "12 V बैटरी पूरे परिपथ में विद्युत धारा चलाती है।",
    ),
    "plug_key": (
        "The closed plug key acts like an ON switch so current can keep flowing.",
        "बंद प्लग कुंजी चालू स्विच की तरह है जिससे धारा लगातार बहती रहती है।",
    ),
    "ammeter": (
        "The ammeter measures the total current (4.0 A) flowing through the main wire.",
        "ऐमीटर मुख्य तार में बहने वाली कुल धारा (4.0 A) मापता है।",
    ),
    "junction_x": (
        "Junction X is where the total 4.0 A current splits into three separate paths.",
        "संधि X पर कुल 4.0 A धारा तीन अलग-अलग शाखाओं में बँटती है।",
    ),
    "resistor_r1": (
        "R1 (5 Ω) has the lowest resistance, so it carries the largest current: 12 V / 5 Ω = 2.4 A.",
        "R1 (5 Ω) का प्रतिरोध सबसे कम है, इसलिए इसमें सबसे अधिक धारा 12/5 = 2.4 A बहती है।",
    ),
    "resistor_r2": (
        "R2 (10 Ω) is the middle branch and carries 12 V / 10 Ω = 1.2 A.",
        "R2 (10 Ω) मध्य शाखा है और इसमें 12/10 = 1.2 A धारा बहती है।",
    ),
    "resistor_r3": (
        "R3 (30 Ω) has the highest resistance, so it carries the smallest current: 12 V / 30 Ω = 0.4 A.",
        "R3 (30 Ω) का प्रतिरोध सबसे अधिक है, इसलिए इसमें सबसे कम धारा 12/30 = 0.4 A बहती है।",
    ),
    "voltmeter": (
        "The voltmeter sits across X and Y and reads 12 V without carrying the main current.",
        "वोल्टमीटर X और Y के बीच जुड़ा है और मुख्य धारा लिए बिना 12 V मापता है।",
    ),
    "junction_y": (
        "Junction Y is where all three branch currents join back into 4.0 A total.",
        "संधि Y पर तीनों शाखाओं की धाराएँ मिलकर फिर 4.0 A बन जाती हैं।",
    ),
    "right_atrium": (
        "The right atrium receives oxygen-poor blood coming back from the body.",
        "दायाँ अलिंद शरीर से लौटने वाले ऑक्सीजन-रहित रक्त को ग्रहण करता है।",
    ),
    "right_ventricle": (
        "The right ventricle pumps oxygen-poor blood to the lungs to pick up oxygen.",
        "दायाँ निलय ऑक्सीजन-रहित रक्त को ऑक्सीजन लेने के लिए फेफड़ों में भेजता है।",
    ),
    "lungs": (
        "The lungs remove carbon dioxide and add fresh oxygen to the blood.",
        "फेफड़े रक्त से कार्बन डाइऑक्साइड हटाकर उसमें ताज़ा ऑक्सीजन मिलाते हैं।",
    ),
    "left_atrium": (
        "The left atrium receives fresh oxygen-rich blood coming from the lungs.",
        "बायाँ अलिंद फेफड़ों से आने वाले ऑक्सीजन-युक्त रक्त को ग्रहण करता है।",
    ),
    "left_ventricle": (
        "The left ventricle has the thickest wall and pumps oxygen-rich blood to the whole body.",
        "बाएँ निलय की दीवार सबसे मोटी होती है और यह पूरे शरीर में ऑक्सीजन-युक्त रक्त पंप करता है।",
    ),
    "septum": (
        "The septum is a muscle wall that stops oxygen-rich and oxygen-poor blood from mixing.",
        "सेप्टम एक पेशीय भित्ति है जो ऑक्सीजन-युक्त और ऑक्सीजन-रहित रक्त को मिलने से रोकती है।",
    ),
    "body_organs": (
        "Body organs use oxygen from the blood and return carbon-dioxide-rich blood to the heart.",
        "शरीर के अंग रक्त से ऑक्सीजन लेते हैं और कार्बन डाइऑक्साइड युक्त रक्त हृदय को लौटाते हैं।",
    ),
}


def _first_sentence_safe(text: str) -> str:
    """Return first sentence without splitting on decimal points like 2.4 or 0.4 (N2)."""
    parts = re.split(r"(?<=[.!?।])\s+(?=[A-Z\u0900-\u097f])", text.strip(), maxsplit=1)
    return parts[0].strip()


def _circuit_allowed_values(question: str) -> set[float]:
    """Compute exact Ohm's law / power / Joule values for Fig 11.7 parallel circuit (N1)."""
    q_nums = [float(x) for x in re.findall(r"\b\d+(?:\.\d+)?\b", question)]
    # Detect explicit voltage in question (e.g. "24 V" or "24v"), else default 12 V
    v_match = re.search(r"\b(\d+(?:\.\d+)?)\s*(?:v|volt|volts)\b", question, re.IGNORECASE)
    voltages = [12.0]
    if v_match:
        voltages.append(float(v_match.group(1)))
    t_match = re.search(r"\b(\d+(?:\.\d+)?)\s*(?:s|sec|second|seconds)\b", question, re.IGNORECASE)
    times = [float(t_match.group(1))] if t_match else []
    resistances = [5.0, 10.0, 30.0, 3.0]
    allowed: set[float] = set(q_nums) | {12.0, 5.0, 10.0, 30.0, 3.0, 4.0, 2.4, 1.2, 0.4}
    for v in voltages:
        allowed.add(round(v, 3))
        i_tot = 0.0
        for r in (5.0, 10.0, 30.0):
            i_r = v / r
            i_tot += i_r
            allowed.add(round(i_r, 3))
            allowed.add(round(v * i_r, 3))  # Power P = V * I
            for t in times:
                allowed.add(round(v * i_r * t, 3))  # Heat H = V * I * t
        allowed.add(round(i_tot, 3))
        allowed.add(round(v * i_tot, 3))
        for t in times:
            allowed.add(round(v * i_tot * t, 3))
        # Also allow pairwise subsets if a resistor is removed (Rp of 2 resistors)
        for ra, rb in ((5.0, 10.0), (5.0, 30.0), (10.0, 30.0)):
            rp2 = (ra * rb) / (ra + rb)
            allowed.add(round(rp2, 3))
            allowed.add(round(v / rp2, 3))
    return allowed


def _has_physics_or_bio_contradiction(element_id: str, question: str, text: str) -> bool:
    """Deterministic domain contradiction guard run on BOTH answer and follow-up (N1, #15)."""
    t = text.lower()
    q = question.lower()
    if element_id == "elec-parallel-circuit":
        # Any claim that removing a resistor stops/zeroes/cuts current in other parallel branches
        if re.search(r"\b(?:remov|disconnect|cut|break|open)\w*\s+(?:r[123]|resistor)", q):
            if re.search(
                r"switches?\s+off|turns?\s+off|shuts?\s+off|stops?\s+(?:r[123]|both|the\s+other)|"
                r"no\s+current\s+(?:in|through|for)|zero\s+current|without\s+current|"
                r"(?:r[123]|other\s+branches?).{0,25}(?:have\s+no|no|zero|stops?|off|dead)|"
                r"entire\s+circuit\s+(?:stops|breaks|turns\s+off|dies)",
                t,
            ):
                return True
        # Wrong ranking claims in Example 11.8 (R1=5Ω has MOST current, R3=30Ω has LEAST)
        if re.search(r"\br3\b.{0,28}(?:most|largest|highest|maximum|biggest)\s+current", t):
            return True
        if re.search(r"\br1\b.{0,28}(?:least|smallest|lowest|minimum)\s+current", t):
            return True
    if element_id == "bio-heart-circulation":
        # Left ventricle pumps OXYGENATED blood to BODY/AORTA, NEVER deoxygenated to lungs
        if re.search(r"left\s+ventricle.{0,35}(?:deoxygenated|oxygen[- ]poor|to\s+the\s+lungs|pulmonary\s+artery)", t):
            return True
        # Right ventricle pumps DEOXYGENATED blood to LUNGS, NEVER oxygenated to body/aorta
        if re.search(r"right\s+ventricle.{0,35}(?:oxygenated|oxygen[- ]rich|to\s+the\s+body|aorta)", t):
            return True
    return False


def _demo_socratic_reply(req: TutorRequest, focus_label: str, facts: list[str]) -> TutorResponse:
    """Checked offline Q&A + adaptive hints using only saved facts for the active figure."""
    import re

    q_low = req.question.lower().strip()
    lang = req.language
    hi = lang == "hi"
    el_id = req.element.id

    # Adaptive scaffolding depth from conversation history
    user_turns = sum(1 for t in req.history if t.role == "user")
    wants_hint = any(w in q_low for w in ("hint", "don't know", "dont know", "stuck", "help", "नहीं पता", "संकेत", "मदद"))
    scaffold_level = 2 if (user_turns >= 2 or (user_turns >= 1 and wants_hint)) else (1 if (user_turns == 1 or wants_hint) else 0)

    def _resp(ans: str, follow: str, cited: list[int]) -> TutorResponse:
        if req.mode == "direct" or scaffold_level >= 2:
            follow_out = ""
        else:
            follow_out = follow
        valid_cited = sorted(set(i for i in cited if 0 <= i < len(facts))) or [0]
        return TutorResponse(
            answer=ans,
            socratic_followup=follow_out,
            spoken_text=f"{ans} {follow_out}".strip(),
            focused_node_id=req.focused_node_id,
            language=lang,
            provider_used="grounded-local-socratic-engine",
            grounded_facts_used=[facts[i] for i in valid_cited],
            cited_fact_indices=valid_cited,
            fallback_used=False,
        )

    # 0b. Plain-language "simpler words" mode (hand-written first so decimals never break — N2; active circuit_state aware!)
    if re.search(r"\b(?:simpler|simple|easier|easy|plain words?|eli5|kid friendly)\b|सरल|आसान", q_low):
        if isinstance(req.element, DiagramGraph):
            node = next((n for n in req.element.nodes if n.id == req.focused_node_id), req.element.nodes[0])
            if el_id == "elec-parallel-circuit" and req.circuit_state is not None:
                cf_s = _compute_circuit_facts(req.circuit_state, hi)
                if not cf_s["is_default"]:
                    b_match = next((b for b in cf_s["branches"] if b["id"] == node.id), None)
                    if b_match:
                        if not b_match["on"]:
                            ans = (
                                f"सरल शब्दों में: {b_match['name']} अभी बंद (हटा हुआ) है, इसलिए इसमें 0.0 A धारा बहती है। सक्रिय कुल धारा {_fmt_num(cf_s['i_tot'])} A है।"
                                if hi else f"In simple words: {b_match['name']} is currently OFF, so it carries 0.0 A. Total active source current is {_fmt_num(cf_s['i_tot'])} A."
                            )
                        else:
                            ans = (
                                f"सरल शब्दों में: {b_match['name']} ({_fmt_num(b_match['r'])} Ω) अभी चालू है और इसमें {_fmt_num(b_match['i'])} A धारा बहती है ({_fmt_num(cf_s['v'])} V पर)। कुल धारा {_fmt_num(cf_s['i_tot'])} A है।"
                                if hi else f"In simple words: {b_match['name']} ({_fmt_num(b_match['r'])} Ω) is ON and carries {_fmt_num(b_match['i'])} A at {_fmt_num(cf_s['v'])} V. Total source current is {_fmt_num(cf_s['i_tot'])} A."
                            )
                        return _resp(ans, "", [1])
                    if node.id in ("ammeter", "junction_x", "junction_y"):
                        ans = (
                            f"सरल शब्दों में: वर्तमान परिपथ में कुल स्रोत धारा {_fmt_num(cf_s['i_tot'])} A है और X–Y के बीच तुल्य प्रतिरोध Rp = {cf_s['rp_str']} है।"
                            if hi else f"In simple words: in the active circuit, total source current is {_fmt_num(cf_s['i_tot'])} A and equivalent resistance across X–Y is Rp = {cf_s['rp_str']}."
                        )
                        return _resp(ans, "", [1])
            if node.id in _SIMPLE_NODE_SUMMARIES:
                simple_en, simple_hi = _SIMPLE_NODE_SUMMARIES[node.id]
                ans = f"सरल शब्दों में: {simple_hi}" if hi else f"In simple words: {simple_en}"
            else:
                desc = _first_sentence_safe(node.description.hi if hi else node.description.en)
                lbl = node.label.hi if hi else node.label.en
                val = f" ({node.value})" if node.value else ""
                ans = f"सरल शब्दों में: {lbl}{val} — {desc}" if hi else f"In simple words: {lbl}{val} — {desc}"
            return _resp(ans, "", [1])
        if isinstance(req.element, PlotSeries):
            txt = _first_sentence_safe(req.element.trend_summary.hi if hi else req.element.trend_summary.en)
            ans = f"सरल शब्दों में: {txt}" if hi else f"In simple words: {txt}"
            return _resp(ans, "", [0])
        if isinstance(req.element, EquationTree):
            txt = _first_sentence_safe(req.element.summary.hi if hi else req.element.summary.en)
            ans = f"सरल शब्दों में: {txt}" if hi else f"In simple words: {txt}"
            return _resp(ans, "", [0])

    # 0. Generic graph connection queries ("from where", "where does X get...", "to where", "what is next")
    # Answer directly from FLOW edges only — never list structural boundaries or voltmeters as flow (N3).
    if isinstance(req.element, DiagramGraph):
        node_map = {n.id: (n.label.hi if hi else n.label.en) for n in req.element.nodes}
        named_node = None
        for n in req.element.nodes:
            en_l = n.label.en.lower().split("(")[0].strip()
            hi_l = n.label.hi.split("(")[0].strip()
            if (en_l and len(en_l) >= 4 and en_l in q_low) or (hi_l and len(hi_l) >= 2 and hi_l in req.question):
                named_node = n
                break
        target_node = named_node or next((n for n in req.element.nodes if n.id == req.focused_node_id), req.element.nodes[0])
        asks_incoming = bool(re.search(r"get(?:s)?\s+(?:its\s+)?(?:blood|current|signal|filtrate)?\s*from|come(?:s)?\s+from|from\s+where|receiv(?:e|es)\s+from|enters?\s+from|feeds?\s+into|कहाँ से|किससे आता", q_low))
        asks_outgoing = bool(re.search(r"go(?:es)?\s+to|lead(?:s)?\s+to|pump(?:s)?\s+.*to|send(?:s)?\s+.*to|to\s+where|what(?:'s| is)\s+next|next\s+part|आगे कहाँ|कहाँ जाता|कहाँ भेजता", q_low))
        if asks_incoming or asks_outgoing:
            if asks_incoming:
                inc = [e for e in req.element.edges if e.target == target_node.id and e.edge_type in _FLOW_EDGE_TYPES]
                if inc:
                    has_unres = any(e.review_state == "unresolved" for e in inc)
                    def _fmt_inc(e) -> str:
                        flag = (" [अस्पष्ट — समीक्षा लंबित]" if hi else " [unresolved — awaits teacher review]") if e.review_state == "unresolved" else ""
                        kind = ("तार जुड़ाव" if hi else "wire continuity") if e.edge_type == "electrical_connection" else e.edge_type
                        return f"{node_map.get(e.source, e.source)} ({kind}: {e.relation.hi if hi else e.relation.en}){flag}"
                    parts = [_fmt_inc(e) for e in inc]
                    lbl = target_node.label.hi if hi else target_node.label.en
                    lead = (
                        ("चेतावनी: कुछ जुड़ाव अभी अस्पष्ट हैं और शिक्षक समीक्षा लंबित है। " if hi else "Caution: at least one connection is unresolved and awaits teacher review. ")
                        if has_unres
                        else ""
                    )
                    ans = (
                        f"{lead}आरेख के जुड़ावों (v{req.element.revision}) के अनुसार, {lbl} में प्रवेश: {', '.join(parts)}।"
                        if hi else f"{lead}According to the diagram connections (v{req.element.revision}), {lbl} receives from: {', '.join(parts)}."
                    )
                    return _resp(ans, "", [1, 2])
            if asks_outgoing:
                out = [e for e in req.element.edges if e.source == target_node.id and e.edge_type in _FLOW_EDGE_TYPES]
                if out:
                    has_unres = any(e.review_state == "unresolved" for e in out)
                    def _fmt_out(e) -> str:
                        flag = (" [अस्पष्ट — समीक्षा लंबित]" if hi else " [unresolved — awaits teacher review]") if e.review_state == "unresolved" else ""
                        kind = ("तार जुड़ाव" if hi else "wire continuity") if e.edge_type == "electrical_connection" else e.edge_type
                        return f"{node_map.get(e.target, e.target)} ({kind}: {e.relation.hi if hi else e.relation.en}){flag}"
                    parts = [_fmt_out(e) for e in out]
                    lbl = target_node.label.hi if hi else target_node.label.en
                    lead = (
                        ("चेतावनी: कुछ जुड़ाव अभी अस्पष्ट हैं और शिक्षक समीक्षा लंबित है। " if hi else "Caution: at least one connection is unresolved and awaits teacher review. ")
                        if has_unres
                        else ""
                    )
                    ans = (
                        f"{lead}आरेख के जुड़ावों (v{req.element.revision}) के अनुसार, {lbl} आगे जुड़ता है: {', '.join(parts)}।"
                        if hi else f"{lead}According to the diagram connections (v{req.element.revision}), {lbl} leads to: {', '.join(parts)}."
                    )
                    return _resp(ans, "", [1, 2])

    # 1. Checked Q&A for Parallel Circuit (Fig 11.7 + Example 11.8) — unified active circuit facts!
    if isinstance(req.element, DiagramGraph) and el_id == "elec-parallel-circuit":
        node = next((n for n in req.element.nodes if n.id == req.focused_node_id), req.element.nodes[0])
        cs = req.circuit_state

        # Check if the QUESTION itself asks what happens if a resistor or main switch is disconnected (active or passive voice)!
        hyp_r1_off = bool(re.search(r"\b(?:remov|disconnect|cut|open)\w*\s+r1\b|\br1\b.{0,12}(?:remov|disconnect|cut|open|off)\w*|r1\s+.*(?:हटा|काट|बंद|खोल)", q_low))
        hyp_r2_off = bool(re.search(r"\b(?:remov|disconnect|cut|open)\w*\s+r2\b|\br2\b.{0,12}(?:remov|disconnect|cut|open|off)\w*|r2\s+.*(?:हटा|काट|बंद|खोल)", q_low))
        hyp_r3_off = bool(re.search(r"\b(?:remov|disconnect|cut|open)\w*\s+r3\b|\br3\b.{0,12}(?:remov|disconnect|cut|open|off)\w*|r3\s+.*(?:हटा|काट|बंद|खोल)", q_low))
        hyp_sw_open = bool(re.search(r"\b(?:open|disconnect|remov)\w*\s+(?:the\s+)?(?:main\s+)?(?:switch|plug\s*key|key|battery)\b|\b(?:main\s+)?(?:switch|plug\s*key|key|battery)\b.{0,12}\b(?:is\s+|are\s+)?(?:open|opened|disconnected|removed|off)\b|(?:स्विच|कुंजी|बैटरी).*(?:खोल|हटा|खुला|बंद)", q_low))
        asks_total_i = bool(re.search(r"total current|main current|ammeter|कुल धारा|ऐमीटर", q_low))

        cf = _compute_circuit_facts(cs, hi, hyp_r1_off, hyp_r2_off, hyp_r3_off, hyp_sw_open)
        v_val = cf["v"]
        eff_sw = cf["sw_closed"]
        g_net = cf["g_net"]
        rp_net_str = cf["rp_str"]
        i_tot_eff = cf["i_tot"]
        fmt_i = _fmt_num

        if asks_total_i:
            if not eff_sw:
                return _resp(
                    f"मुख्य स्विच खुला है, इसलिए स्रोत से कुल धारा I = 0.0 A है। ध्यान दें: संधि X और Y के बीच जुड़ी प्रतिरोधक शाखाओं का तुल्य प्रतिरोध अभी भी Rp = {rp_net_str} है।"
                    if hi else f"With the main switch open, source current I = 0.0 A. Note: the equivalent resistance across Junction X and Junction Y for the connected branches remains Rp = {rp_net_str}.",
                    "स्विच बंद करने पर कुल धारा कितनी होगी?" if hi else "What total current flows if you close the main switch again?",
                    [len(facts) - 2, len(facts) - 1],
                )
            if g_net == 0:
                return _resp(
                    "तीनों समांतर शाखाएँ हटी हुई हैं, इसलिए कुल धारा 0.0 A है और X–Y के बीच परिपथ खुला है।"
                    if hi else "All three parallel branches are disconnected, so total source current is 0.0 A and the X–Y network is open.",
                    "",
                    [len(facts) - 2, len(facts) - 1],
                )
            active_parts_en = [f"{b['name']}={fmt_i(b['i'])} A" for b in cf["connected"]]
            label_state_hi = "मूल बंद परिपथ में" if cf["is_default"] else "दिए गए स्विच परिदृश्य में"
            label_state_en = "For the original closed circuit" if cf["is_default"] else "For this circuit state"
            return _resp(
                f"{label_state_hi}, {fmt_i(v_val)} V पर कुल धारा I = {fmt_i(i_tot_eff)} A ({', '.join(active_parts_en)}), और X–Y के बीच तुल्य प्रतिरोध Rp = {rp_net_str} है।"
                if hi else f"{label_state_en} at {fmt_i(v_val)} V, total current is I = {fmt_i(i_tot_eff)} A ({', '.join(active_parts_en)}), and equivalent resistance across X–Y is Rp = {rp_net_str}.",
                "यदि कोई और शाखा हटाई जाए तो कुल धारा बढ़ेगी या घटेगी?"
                if hi else "If another branch is disconnected, will total source current decrease or increase?",
                [len(facts) - 2, len(facts) - 1],
            )
        if re.search(r"total resistance|equivalent resistance|rp\b|कुल प्रतिरोध|तुल्य प्रतिरोध", q_low):
            if scaffold_level == 0 and req.mode == "socratic" and cf["is_default"]:
                return _resp(
                    "कुल समांतर प्रतिरोध Rp हमेशा सबसे छोटे प्रतिरोध (5 Ω) से कम होता है: 1/Rp = 1/5 + 1/10 + 1/30।"
                    if hi else "Total parallel resistance Rp is always smaller than the smallest resistor (5 Ω), found from 1/Rp = 1/5 + 1/10 + 1/30.",
                    "1/5 + 1/10 + 1/30 को जोड़ने पर 10/30 मिलता है — इसका व्युत्क्रम Rp कितना होगा?"
                    if hi else "Adding 1/5 + 1/10 + 1/30 gives 10/30 — what is Rp when you take the reciprocal?",
                    [len(facts) - 2, len(facts) - 1],
                )
            return _resp(
                f"संधि X और Y के बीच जुड़ी शाखाओं के लिए तुल्य प्रतिरोध Rp = {rp_net_str} है।"
                if hi else f"Across Junction X and Junction Y, the equivalent resistance of the connected branches is Rp = {rp_net_str}.",
                f"बंद परिपथ में {fmt_i(v_val)} V स्रोत से कुल धारा कितनी होगी?"
                if hi else f"With the switch closed at {fmt_i(v_val)} V, what total current flows from the source?",
                [len(facts) - 2, len(facts) - 1],
            )
        if re.search(r"more current|largest current|most current|highest current|maximum current|biggest current|सबसे अधिक धारा|ज़्यादा धारा", q_low):
            if not eff_sw:
                return _resp(
                    f"मुख्य स्विच खुला है, इसलिए किसी भी शाखा में धारा नहीं बह रही है (सभी में 0.0 A)। जुड़े प्रतिरोधकों के बीच Rp = {rp_net_str} है।"
                    if hi else f"With the main switch open, no branch carries current (0.0 A in all branches). The connected branch network across X–Y still has Rp = {rp_net_str}.",
                    "स्विच बंद होने पर किस सक्रिय शाखा में सबसे अधिक धारा होगी?" if hi else "Which active branch will carry the largest current once the switch closes?",
                    [len(facts) - 2, len(facts) - 1],
                )
            if not cf["connected"]:
                return _resp(
                    "कोई भी प्रतिरोधक शाखा जुड़ी नहीं है, इसलिए सभी शाखाओं में धारा 0.0 A है।"
                    if hi else "No resistor branches are currently connected, so current is 0.0 A.",
                    "",
                    [len(facts) - 2, len(facts) - 1],
                )
            is_tie = len(cf["max_branches"]) > 1
            if is_tie:
                return _resp(
                    f"सक्रिय शाखाओं में {cf['max_names']} बराबर हैं और दोनों में सबसे अधिक धारा {fmt_i(cf['max_i'])} A बहती है ({fmt_i(v_val)} V पर)।"
                    if hi else f"In the active circuit at {fmt_i(v_val)} V, {cf['max_names']} are tied for the largest current at {fmt_i(cf['max_i'])} A each.",
                    f"कुल स्रोत धारा कितनी है?" if hi else "What is the total source current?",
                    [len(facts) - 2, len(facts) - 1],
                )
            return _resp(
                f"सक्रिय परिपथ में {fmt_i(v_val)} V पर सबसे कम प्रतिरोध वाली सक्रिय शाखा {cf['max_names']} में सबसे अधिक धारा {fmt_i(cf['max_i'])} A बहती है।"
                if hi else f"In the active circuit at {fmt_i(v_val)} V, the smallest connected resistor {cf['max_names']} carries the largest current: {fmt_i(cf['max_i'])} A.",
                "बाकी जुड़ी शाखाओं में कितनी धारा बह रही है?" if hi else "How much current flows through the other connected branches?",
                [len(facts) - 2, len(facts) - 1],
            )
        if re.search(r"least current|smallest current|lowest current|minimum current|सबसे कम धारा|कम धारा", q_low):
            if not eff_sw or not cf["connected"]:
                return _resp(
                    "वर्तमान अवस्था में किसी भी शाखा में धारा नहीं बह रही है (0.0 A)।"
                    if hi else "In the current state, no branch carries current (0.0 A).",
                    "",
                    [len(facts) - 2, len(facts) - 1],
                )
            return _resp(
                f"सक्रिय परिपथ में {fmt_i(v_val)} V पर सबसे अधिक प्रतिरोध वाली सक्रिय शाखा {cf['min_names']} में सबसे कम धारा {fmt_i(cf['min_i'])} A बहती है।"
                if hi else f"In the active circuit at {fmt_i(v_val)} V, the largest connected resistor {cf['min_names']} carries the smallest current: {fmt_i(cf['min_i'])} A.",
                "",
                [len(facts) - 2, len(facts) - 1],
            )
        if re.search(r"(?:\bremove|\bdisconnect|\bcut|\bopen|\bbreak|\bdouble\s+r|\bdouble\s+the\s+resistan|हटा|काट|खोल|दोगुना)", q_low):
            # Look for a component explicitly named in the question BEFORE using focused_node_id (N15)
            target_q_node = node
            for cand_id, pat in (
                ("resistor_r1", r"\br1\b"),
                ("resistor_r2", r"\br2\b"),
                ("resistor_r3", r"\br3\b"),
                ("voltmeter", r"\bvoltmeter\b|वोल्टमीटर"),
                ("ammeter", r"\bammeter\b|ऐमीटर"),
                ("plug_key", r"\bplug\s*key\b|\bswitch\b|\bkey\b|कुंजी"),
                ("battery", r"\bbattery\b|\bcell\b|बैटरी"),
            ):
                if re.search(pat, q_low):
                    found = next((n for n in req.element.nodes if n.id == cand_id), None)
                    if found:
                        target_q_node = found
                        break
            if target_q_node.role == "resistor":
                return _resp(
                    f"समांतर क्रम में हर शाखा को अलग से पूरा 12 V मिलता है, इसलिए {target_q_node.label.hi} को हटाने या प्रतिरोध बढ़ाने पर केवल इसी शाखा की धारा बदलेगी — बाकी समांतर शाखाएँ 12 V पर चलती रहेंगी।"
                    if hi else f"Because each parallel branch independently receives the full 12 V, changing or disconnecting {target_q_node.label.en} affects only its own branch without stopping the other parallel branches.",
                    "कुल ऐमीटर धारा बढ़ेगी या घटेगी?" if hi else "Will the main ammeter current increase or decrease?",
                    [0, 1, 3],
                )
            if target_q_node.id in ("battery", "plug_key", "ammeter"):
                return _resp(
                    f"सावधानी: {target_q_node.label.hi} मुख्य श्रेणी पथ में है। इसे खोलने या हटाने पर पूरा परिपथ टूट जाता है और तीनों प्रतिरोधकों में धारा शून्य हो जाती है।"
                    if hi else f"Careful: {target_q_node.label.en} sits in the main series path. Opening or removing it breaks the entire circuit, dropping current in all three resistors to zero.",
                    "यह केवल R2 को हटाने से कैसे अलग है?" if hi else "How does this differ from disconnecting just R2?",
                    [0, 1, 3],
                )
            if target_q_node.id == "voltmeter":
                return _resp(
                    "वोल्टमीटर X और Y के समांतर जुड़ा मापक यंत्र है। इसे हटाने पर परिपथ बंद रहता है और केवल वोल्टेज रीडिंग नहीं दिखती — R1, R2 और R3 12 V पर काम करते रहेंगे।"
                    if hi else "The voltmeter is wired in parallel across X and Y as a meter. Removing it does not break the circuit — you only lose the voltage reading while R1, R2, and R3 stay powered at 12 V.",
                    "क्या मुख्य धारा आदर्श वोल्टमीटर से होकर बहती है?" if hi else "Does main current flow through the ideal voltmeter?",
                    [0, 1, 3],
                )

    # 2. Checked Q&A for Heart & Nephron (Fig 5.10, 5.11, 5.14)
    if isinstance(req.element, DiagramGraph) and el_id == "bio-heart-circulation":
        if re.search(r"double circulation|two times|twice|दोहरा परिसंचरण", q_low):
            return _resp(
                "दोहरे परिसंचरण का अर्थ है कि एक पूर्ण चक्र में रक्त हृदय से दो बार गुजरता है: दायाँ भाग फेफड़ों को (फुफ्फुसीय चक्र) और बायाँ भाग पूरे शरीर को (दैहिक चक्र) रक्त पंप करता है।"
                if hi else "Double circulation means blood passes through the heart twice in one complete cycle: the right side pumps deoxygenated blood to the lungs, and the left side pumps oxygenated blood to the body.",
                "ऑक्सीजन-युक्त और ऑक्सीजन-रहित रक्त को मिलने से कौन सी भित्ति रोकती है?"
                if hi else "Which dividing wall prevents oxygenated and deoxygenated blood from mixing?",
                [len(facts) - 2, len(facts) - 1],
            )
        if re.search(r"thin(?:ner|nest)?|पतली", q_low):
            return _resp(
                "अलिंदों की भित्ति निलयों की तुलना में पतली होती है क्योंकि उन्हें केवल पास के निलय में रक्त भेजना होता है, जबकि बाएँ निलय को पूरे शरीर में उच्च दाब पर रक्त पंप करना होता है।"
                if hi else "The atria have thinner muscular walls than the ventricles because they only push blood into the adjacent ventricles, whereas the left ventricle pumps blood at high pressure to the whole body.",
                "सबसे मोटी भित्ति किस कोष्ठक की होती है?"
                if hi else "Which chamber has the thickest muscular wall?",
                [len(facts) - 2, len(facts) - 1],
            )
        if re.search(r"thick(?:er|est)?|left ventricle|मोटी|बायाँ निलय", q_low):
            return _resp(
                "बाएँ निलय की पेशीय भित्ति सबसे मोटी होती है क्योंकि इसे उच्च दाब से महाधमनी द्वारा पूरे शरीर में रक्त पंप करना होता है।"
                if hi else "The Left Ventricle has the thickest muscular wall because it must pump oxygenated blood at high pressure through the aorta to the entire body.",
                "फेफड़ों से बाएँ अलिंद में रक्त कौन सी वाहिनी लाती है?"
                if hi else "Which vessel brings oxygenated blood from the lungs into the Left Atrium?",
                [len(facts) - 2, len(facts) - 1],
            )
        if re.search(r"septum|mix|विभाजिका|सेप्टम|मिलने", q_low):
            return _resp(
                "हृदय के बीच की विभाजिका (सेप्टम) दाएँ (ऑक्सीजन-रहित) और बाएँ (ऑक्सीजन-युक्त) भागों को अलग रखती है ताकि शरीर को कुशल ऑक्सीजन आपूर्ति मिले।"
                if hi else "The septum is the muscular dividing wall down the center of the heart that keeps oxygenated and deoxygenated blood separate.",
                "गर्म रक्त वाले प्राणियों के लिए यह विभाजन क्यों उपयोगी है?"
                if hi else "Why is separating these two bloodstreams helpful for warm-blooded animals?",
                [len(facts) - 2, len(facts) - 1],
            )

    if isinstance(req.element, DiagramGraph) and el_id == "bio-nephron-pathway":
        if re.search(r"filter|glomerulus|bowman|छान|निस्यंदन|बोमन|कोशिकागुच्छ", q_low):
            return _resp(
                "वृक्क धमनी की शाखा से रक्त बोमन संपुट के भीतर स्थित कोशिकागुच्छ (ग्लोमेरुलस) में आता है, जहाँ दाब से जल, ग्लूकोज़, अमीनो अम्ल, लवण व यूरिया छनते हैं।"
                if hi else "Blood enters via a branch of the renal artery into the glomerulus inside Bowman's capsule, where pressure filtration separates water, glucose, amino acids, salts, and urea.",
                "छने हुए उपयोगी ग्लूकोज़ और जल का पुनः अवशोषण कहाँ होता है?"
                if hi else "Where are useful glucose and water selectively reabsorbed from that filtrate?",
                [len(facts) - 2, len(facts) - 1],
            )
        if re.search(r"reabsorb|glucose|tubul|पुनः अवशोषण|ग्लूकोज़|नलिका", q_low):
            return _resp(
                "नेफ्रॉन के कुंडलित नलिकाकार भाग के चारों ओर लिपटी केशिकाएँ ग्लूकोज़, अमीनो अम्ल, लवण और अधिकांश जल को वापस रक्त (वृक्क शिरा की शाखा) में अवशोषित करती हैं।"
                if hi else "Along the tubular part of the nephron, surrounding capillaries selectively reabsorb useful glucose, amino acids, salts, and major water back into the branch of the renal vein.",
                "बचा हुआ मूत्र अंत में किस नली में जाता है?"
                if hi else "Which tube collects the remaining urine at the end of the nephron?",
                [len(facts) - 2, len(facts) - 1],
            )

    # 3. Checked Q&A for V-I Graph, Parabola, and Equations
    if isinstance(req.element, PlotSeries) and el_id == "elec-ohms-law-plot":
        if re.search(r"resistance|slope|ohm|प्रतिरोध|ढाल", q_low):
            return _resp(
                "V-I ग्राफ मूल बिंदु (0, 0) से (0.5 A, 1.4 V) होते हुए सीधी रेखा है, इसलिए प्रतिरोध R = V / I = 1.4 / 0.5 ≈ 2.8 Ω स्थिर है।"
                if hi else "The V-I graph is a straight line from (0, 0) through (0.5 A, 1.4 V), giving a constant resistance R = V / I = 1.4 / 0.5 ≈ 2.8 Ω.",
                "यदि धारा 0.1 A से 0.5 A हो जाए तो विभवांतर कैसे बदलता है?"
                if hi else "As current increases from 0.1 A to 0.5 A, how does potential difference change?",
                [0, 1, len(facts) - 1],
            )
    if isinstance(req.element, PlotSeries) and el_id == "math-quad-parabola":
        if re.search(r"root|zero|x-intercept|शून्यक|मूल", q_low):
            return _resp(
                "इस परवलय y = x² − 3x − 4 के दो शून्यक (जहाँ y = 0 होता है) x = −1 और x = 4 पर हैं।"
                if hi else "The parabola y = x² − 3x − 4 crosses y = 0 at two roots: x = −1 and x = 4.",
                "इन दोनों मूलों के ठीक बीच में न्यूनतम शीर्ष (vertex) किस x मान पर है?"
                if hi else "Midway between −1 and 4, at what x value is the minimum vertex?",
                [0, len(facts) - 2, len(facts) - 1],
            )
        if re.search(r"vertex|minimum|lowest|शीर्ष|न्यूनतम", q_low):
            return _resp(
                "इस परवलय का न्यूनतम शीर्ष (1.5, −6.25) पर है — यहाँ पिच सबसे कम होकर फिर ऊपर उठती है।"
                if hi else "The global minimum vertex is at (1.5, −6.25), where the pitch reaches its lowest turning point before rising.",
                "यहाँ y ऋणात्मक है — सोनिफिकेशन में यह कैसे सुनाई देता है?"
                if hi else "Since y is negative here, what audio cue signals y < 0?",
                [0, len(facts) - 2, len(facts) - 1],
            )
    if isinstance(req.element, EquationTree) and el_id == "math-quad-formula":
        if re.search(r"discriminant|b\^2|4ac|विविक्तकर", q_low):
            return _resp(
                "विविक्तकर (b² − 4ac) मूलों की प्रकृति बताता है: > 0 पर दो वास्तविक भिन्न मूल, = 0 पर दो बराबर मूल, और < 0 पर कोई वास्तविक मूल नहीं।"
                if hi else "The discriminant (b² − 4ac) determines root nature: > 0 gives two distinct real roots, = 0 gives two equal roots, and < 0 gives no real roots.",
                "यहाँ ± चिह्न हमें कितने संभावित उत्तर देता है?"
                if hi else "How many root branches does the ± sign create here?",
                [0, len(facts) - 1],
            )

    # 4. Real relevance check (reject jokes, trivia, planets, capitals — N14)
    off_topic_re = re.compile(
        r"capital of|president|prime minister|weather|recipe|cricket|movie|song|football|stock price|news|"
        r"\bjoke\b|\bstory\b|\bplanet\b|\bsolar system\b|\bpoem\b|राजधानी|मौसम|क्रिकेट|फिल्म|चुटकुला|ग्रह",
        re.IGNORECASE,
    )
    if off_topic_re.search(q_low):
        return _resp(
            "मैं केवल इस चित्र, ग्राफ या समीकरण से जुड़े प्रश्नों का उत्तर दे सकता हूँ।"
            if hi else "I can only answer questions about this figure, graph, or equation.",
            "",
            [0],
        )

    domain_words = (
        "resistor", "circuit", "current", "voltage", "volt", "ohm", "ammeter", "voltmeter", "battery", "junction",
        "switch", "plug", "branch", "parallel", "series", "power", "heat", "resistance",
        "heart", "ventricle", "atrium", "septum", "lung", "blood", "oxygen", "artery", "vein", "aorta", "nephron",
        "kidney", "glomerulus", "capsule", "tubule", "urine", "capillar", "circulation", "filter", "reabsorb",
        "graph", "plot", "slope", "axis", "intercept", "parabola", "root", "vertex", "minimum", "maximum", "curve",
        "equation", "formula", "discriminant", "numerator", "denominator", "fraction", "square root", "quadratic",
        "this part", "this node", "here", "next", "previous", "connect", "flow", "value", "role", "summary",
        "प्रतिरोध", "परिपथ", "धारा", "वोल्ट", "ओम", "ऐमीटर", "बैटरी", "संधि", "हृदय", "निलय", "अलिंद", "सेप्टम",
        "फेफड़", "रक्त", "नेफ्रॉन", "ग्राफ", "शून्यक", "शीर्ष", "समीकरण", "विविक्तकर", "इस भाग", "अगला", "पिछला",
    )
    mentions_node = isinstance(req.element, DiagramGraph) and any(
        (n.label.en.lower().split("(")[0].strip() in q_low and len(n.label.en.lower().split("(")[0].strip()) >= 3)
        or (n.label.hi.split("(")[0].strip() in req.question and len(n.label.hi.split("(")[0].strip()) >= 2)
        for n in req.element.nodes
    )
    is_figure_query = mentions_node or any(w in q_low for w in domain_words)
    if not is_figure_query:
        return _resp(
            "इस चित्र के लिए सहेजे गए तथ्यों से मैं ऑफ़लाइन इसका उत्तर नहीं दे सकता। कृपया इस आरेख, ग्राफ या समीकरण से जुड़ा प्रश्न पूछें।"
            if hi else "I can't answer that offline using the facts saved for this figure. Please ask about a part, connection, point, or term in this visual.",
            "",
            [0],
        )

    # Focused fallback using saved facts for the active node/point/term (honest disclosure #11)
    unavail_prefix = (
        "लाइव ट्यूटर उपलब्ध नहीं है — इस भाग के सहेजे गए तथ्य: "
        if hi else "The live tutor is unavailable. Here are the saved facts for this part: "
    )
    if isinstance(req.element, DiagramGraph):
        node = next((n for n in req.element.nodes if n.id == req.focused_node_id), req.element.nodes[0])
        desc = node.description.hi if hi else node.description.en
        incoming = [e for e in req.element.edges if e.target == node.id]
        outgoing = [e for e in req.element.edges if e.source == node.id]
        node_map = {n.id: (n.label.hi if hi else n.label.en) for n in req.element.nodes}
        next_names = ", ".join(node_map.get(e.target, e.target) for e in outgoing[:2])
        prev_names = ", ".join(node_map.get(e.source, e.source) for e in incoming[:2])
        if hi:
            conn = f" यह {prev_names} से जुड़ता है और आगे {next_names} की ओर जाता है।" if (prev_names or next_names) else ""
            ans = f"{unavail_prefix}{node.label.hi} — {desc}{conn}"
            follow = "क्या आप दायाँ तीर दबाकर इसके अगले जुड़े भाग की जाँच करना चाहेंगे?"
        else:
            conn = f" It receives flow from {prev_names} and connects onward to {next_names}." if (prev_names and next_names) else ""
            ans = f"{unavail_prefix}{node.label.en} — {desc}{conn}"
            follow = "Would you like to press Right Arrow to trace where the flow goes next?"
        cited = [1, 3]
        for i, f in enumerate(facts):
            if f.startswith(("Outgoing", "Incoming")):
                cited.append(i)
                break
        return _resp(ans, follow, cited)

    if isinstance(req.element, PlotSeries):
        trend = req.element.trend_summary.hi if hi else req.element.trend_summary.en
        ans = f"आप अभी {focus_label} पर हैं। {trend}" if hi else f"At {focus_label} on {req.element.title.en}: {trend}"
        follow = "दाईं ओर एक कदम बढ़ने पर पिच ऊपर जाएगी या नीचे?" if hi else "If you step Right one point, will pitch rise or fall?"
        return _resp(ans, follow, [0, 2, len(facts) - 1])

    eq_node = _find_eq_node(req.element.root, req.focused_node_id) or req.element.root
    spoken = eq_node.spoken.hi if hi else eq_node.spoken.en
    summary = req.element.summary.hi if hi else req.element.summary.en
    ans = f"समीकरण के इस भाग ({eq_node.label.hi}) का अर्थ है: {spoken}। {summary}" if hi else f"This part ({eq_node.label.en}) means: {spoken}. {summary}"
    follow = "यदि इस पद का मान बढ़े, तो पूरे समीकरण पर क्या प्रभाव पड़ेगा?" if hi else "What happens to the equation if this term increases?"
    return _resp(ans, follow, [0, 2, len(facts) - 1])


async def answer_socratic_doubt(req: TutorRequest, session_id: str = "default") -> TutorResponse:
    # Always load the canonical server-side element — never trust raw client-supplied facts or verified flags.
    from app.services.pack_store import pack_store

    if not req.pack_id:
        raise ValueError("A valid server-side pack_id (or '__temp__' for a freshly compiled element) is required.")
    if req.pack_id == "__temp__":
        canonical_el = pack_store.get_temp_element(req.element.id, session_id=session_id)
        if canonical_el is None:
            raise ValueError(f"Temporary compiled element '{req.element.id}' was not found on the server.")
    else:
        pack = pack_store.get_pack(req.pack_id)
        if pack is None:
            raise ValueError(f"Unknown chapter pack '{req.pack_id}'.")
        canonical_el = next((e for e in pack.elements if e.id == req.element.id), None)
        if canonical_el is None:
            raise ValueError(f"Element '{req.element.id}' does not belong to chapter pack '{req.pack_id}'.")

    focus_label, facts = _extract_focus_context(canonical_el, req.focused_node_id, req.language, req.circuit_state)
    if isinstance(canonical_el, DiagramGraph) and canonical_el.id == "elec-parallel-circuit":
        cf_live = _compute_circuit_facts(req.circuit_state, req.language == "hi")
        facts.append(cf_live["prompt_fact"])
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
    # Compute honest review status label (#14) so unchecked AI output is never called "verified"
    prov = getattr(canonical_el, "provenance", None)
    is_ai_compiled = bool(prov and getattr(prov, "provider", None))
    if isinstance(canonical_el, DiagramGraph):
        node_obj = next((n for n in canonical_el.nodes if n.id == req.focused_node_id), None)
        is_checked = bool(node_obj and node_obj.teacher_verified and node_obj.verified_at)
    else:
        is_checked = bool(getattr(canonical_el, "teacher_verified", False) and getattr(canonical_el, "verified_at", None))
    review_status_note = (
        "teacher-checked"
        if is_checked
        else ("AI-generated and NOT yet checked by a teacher — say clearly that this label is not checked yet if relevant" if is_ai_compiled else "team-prepared reference data, pending named teacher sign-off")
    )

    missed_note = (
        f"\nPRIOR MISSED CONCEPTS (adapt your hint gently to reinforce these): {', '.join(req.missed_concepts[:5])}"
        if req.missed_concepts
        else ""
    )

    system_prompt = (
        "You are EchoSTEM's Accessibility Socratic Voice Tutor for blind and low-vision Indian STEM students.\n"
        f"{lang_instruction}\n"
        "STRICT GROUNDING RULES:\n"
        "1. Rely ONLY on the indexed STEM facts below. Never invent components, values, or organs.\n"
        f"1b. Review status of these facts: {review_status_note}.\n"
        "2. Keep 'answer' to 2-3 crisp spoken sentences with ZERO markdown, asterisks, or raw LaTeX backslashes.\n"
        f"{mode_instruction}\n"
        '4. Cite the exact 0-based indices of facts you used in "cited_fact_indices".\n'
        '5. Output strictly valid JSON: {"answer": "...", "socratic_followup": "...", "cited_fact_indices": [0, 1]}'
    )

    history_text = "\n".join(f"{t.role.upper()}: {t.text}" for t in req.history[-4:])
    user_prompt = (
        "GROUNDED CONTEXT FACTS:\n"
        + "\n".join(f"[{i}] {f}" for i, f in enumerate(facts))
        + missed_note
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
        # Verify cited facts actually support the answer (N1, #15):
        # 1) Strict numeric check: ONLY verbatim cited/question numbers OR exact Ohm's-law/power/Joule
        #    values for the parallel circuit — NO blind pairwise Cartesian product!
        # 2) Deterministic physics & heart double-circulation contradiction guard on BOTH answer & follow-up
        # 3) At least 2 content tokens (or 100% if only 1) must overlap with the cited facts
        import re as _re
        cited_text = " ".join(facts[i].lower() for i in cited)
        base_num_strs = set(_re.findall(r"\b\d+(?:\.\d+)?\b", cited_text + " " + req.question))
        allowed_vals: set[float] = set()
        for s in base_num_strs:
            try:
                allowed_vals.add(float(s))
            except ValueError:
                pass
        if canonical_el.id == "elec-parallel-circuit":
            allowed_vals |= _circuit_allowed_values(req.question)

        def _num_supported(n_str: str) -> bool:
            if n_str in base_num_strs:
                return True
            try:
                nv = float(n_str)
            except ValueError:
                return False
            return any(abs(nv - av) <= max(0.02, 0.005 * abs(av)) for av in allowed_vals)

        ans_nums = set(_re.findall(r"\b\d+(?:\.\d+)?\b", answer))
        unsupported_nums = {num for num in ans_nums if not _num_supported(num)}
        has_contradiction = _has_physics_or_bio_contradiction(canonical_el.id, req.question, answer)

        ans_low = answer.lower()
        ans_tokens = set(_re.findall(r"[a-z\u0900-\u097f]{4,}", ans_low))
        fact_tokens = set(_re.findall(r"[a-z\u0900-\u097f]{4,}", cited_text))
        overlap = ans_tokens & fact_tokens
        if has_contradiction or unsupported_nums or (ans_tokens and fact_tokens and len(overlap) < min(2, len(ans_tokens))):
            fb = _demo_socratic_reply(req, focus_label, facts)
            fb.fallback_used = True
            return fb

        # Also validate socratic_followup with the exact same numeric + contradiction guard (#15)
        if follow:
            follow_nums = set(_re.findall(r"\b\d+(?:\.\d+)?\b", follow))
            if any(not _num_supported(num) for num in follow_nums) or _has_physics_or_bio_contradiction(canonical_el.id, req.question, follow):
                follow = ""
        return TutorResponse(
            answer=answer,
            socratic_followup=follow,
            spoken_text=f"{answer} {follow}".strip(),
            focused_node_id=req.focused_node_id,
            language=req.language,
            provider_used=used,
            grounded_facts_used=[facts[i] for i in cited],
            cited_fact_indices=cited,
            fallback_used=False,
        )
    except Exception as exc:
        logger.exception("LLM tutor unavailable (%s); returning grounded local fallback", type(exc).__name__)
        fallback = _demo_socratic_reply(req, focus_label, facts)
        fallback.fallback_used = True
        note = (
            "लाइव AI ट्यूटर उपलब्ध नहीं था; इस चित्र के सहेजे गए तथ्यों पर आधारित सारांश: "
            if req.language == "hi"
            else "Live AI tutor unavailable; summary from saved figure facts: "
        )
        fallback.answer = note + fallback.answer
        fallback.spoken_text = f"{fallback.answer} {fallback.socratic_followup}".strip()
        return fallback
