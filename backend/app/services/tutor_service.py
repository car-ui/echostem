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

    # 0b. Plain-language "simpler words" mode (#13)
    if re.search(r"\b(?:simpler|simple|easier|easy|plain words?|eli5|kid friendly)\b|सरल|आसान", q_low):
        if isinstance(req.element, DiagramGraph):
            node = next((n for n in req.element.nodes if n.id == req.focused_node_id), req.element.nodes[0])
            desc = (node.description.hi if hi else node.description.en).split(".")[0].strip()
            lbl = node.label.hi if hi else node.label.en
            val = f" ({node.value})" if node.value else ""
            ans = (
                f"सरल शब्दों में: {lbl}{val} — {desc}।"
                if hi else f"In simple words: {lbl}{val} — {desc}."
            )
            return _resp(ans, "", [1])
        if isinstance(req.element, PlotSeries):
            txt = (req.element.trend_summary.hi if hi else req.element.trend_summary.en).split(".")[0].strip()
            ans = f"सरल शब्दों में: {txt}।" if hi else f"In simple words: {txt}."
            return _resp(ans, "", [0])
        if isinstance(req.element, EquationTree):
            txt = (req.element.summary.hi if hi else req.element.summary.en).split(".")[0].strip()
            ans = f"सरल शब्दों में: {txt}।" if hi else f"In simple words: {txt}."
            return _resp(ans, "", [0])

    # 0. Generic graph connection queries ("from where", "where does X get...", "to where", "what is next")
    # Answer directly from the graph edges, matching any node named in the question first (#12).
    if isinstance(req.element, DiagramGraph):
        node_map = {n.id: (n.label.hi if hi else n.label.en) for n in req.element.nodes}
        # Find if the learner explicitly named a node in their question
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
                inc = [e for e in req.element.edges if e.target == target_node.id]
                if inc:
                    parts = [f"{node_map.get(e.source, e.source)} ({e.relation.hi if hi else e.relation.en})" for e in inc]
                    lbl = target_node.label.hi if hi else target_node.label.en
                    ans = (
                        f"आरेख के जुड़ावों के अनुसार, {lbl} को प्रवाह यहाँ से मिलता है: {', '.join(parts)}।"
                        if hi else f"According to the diagram connections, {lbl} receives flow from: {', '.join(parts)}."
                    )
                    return _resp(ans, "", [1, 2])
            if asks_outgoing:
                out = [e for e in req.element.edges if e.source == target_node.id]
                if out:
                    parts = [f"{node_map.get(e.target, e.target)} ({e.relation.hi if hi else e.relation.en})" for e in out]
                    lbl = target_node.label.hi if hi else target_node.label.en
                    ans = (
                        f"आरेख के जुड़ावों के अनुसार, {lbl} आगे यहाँ जुड़ता है: {', '.join(parts)}।"
                        if hi else f"According to the diagram connections, {lbl} leads to: {', '.join(parts)}."
                    )
                    return _resp(ans, "", [1, 2])

    # 1. Checked Q&A for Parallel Circuit (Fig 11.7 + Example 11.8: 12V, 5/10/30 ohm)
    if isinstance(req.element, DiagramGraph) and el_id == "elec-parallel-circuit":
        node = next((n for n in req.element.nodes if n.id == req.focused_node_id), req.element.nodes[0])
        if re.search(r"total resistance|equivalent resistance|rp\b|कुल प्रतिरोध|तुल्य प्रतिरोध", q_low):
            if scaffold_level == 0 and req.mode == "socratic":
                return _resp(
                    "कुल समांतर प्रतिरोध Rp हमेशा सबसे छोटे प्रतिरोध (5 Ω) से कम होता है: 1/Rp = 1/5 + 1/10 + 1/30।"
                    if hi else "Total parallel resistance Rp is always smaller than the smallest resistor (5 Ω), found from 1/Rp = 1/5 + 1/10 + 1/30.",
                    "1/5 + 1/10 + 1/30 को जोड़ने पर 10/30 मिलता है — इसका व्युत्क्रम Rp कितना होगा?"
                    if hi else "Adding 1/5 + 1/10 + 1/30 gives 10/30 — what is Rp when you take the reciprocal?",
                    [len(facts) - 2, len(facts) - 1],
                )
            return _resp(
                "1/Rp = 1/5 + 1/10 + 1/30 = (6 + 3 + 1)/30 = 10/30 = 1/3, इसलिए कुल तुल्य प्रतिरोध Rp = 3 Ω है।"
                if hi else "Using 1/Rp = 1/5 + 1/10 + 1/30 = 10/30 = 1/3, the total equivalent resistance is Rp = 3 Ω.",
                "अब 12 V बैटरी से कुल धारा I = V / Rp कितनी होगी?"
                if hi else "With a 12 V battery, what total current I = V / Rp flows through the ammeter?",
                [len(facts) - 2, len(facts) - 1],
            )
        if re.search(r"total current|main current|ammeter|कुल धारा|ऐमीटर", q_low):
            return _resp(
                "12 V बैटरी और कुल प्रतिरोध Rp = 3 Ω के साथ, ऐमीटर की कुल मुख्य धारा I = 12 V / 3 Ω = 4.0 A (2.4 A + 1.2 A + 0.4 A) है।"
                if hi else "With 12 V and Rp = 3 Ω, the main ammeter current is I = 12 V / 3 Ω = 4.0 A (which equals 2.4 A + 1.2 A + 0.4 A).",
                "यदि R2 (10 Ω) को हटा दिया जाए तो क्या कुल धारा घटेगी या बढ़ेगी?"
                if hi else "If R2 (10 Ω) is disconnected, will the total current decrease or increase?",
                [len(facts) - 2, len(facts) - 1],
            )
        if re.search(r"more current|largest current|most current|r1.*current|सबसे अधिक धारा|ज़्यादा धारा", q_low):
            return _resp(
                "समांतर परिपथ में तीनों शाखाओं को पूरा 12 V मिलता है, इसलिए I = V/R के अनुसार सबसे कम प्रतिरोध R1 (5 Ω) में सबसे अधिक धारा I1 = 12/5 = 2.4 A बहती है।"
                if hi else "Every parallel branch receives the full 12 V, so by I = V/R the smallest resistor R1 (5 Ω) carries the largest current: I1 = 12 / 5 = 2.4 A.",
                "30 Ω वाले R3 में कितनी धारा बहेगी?"
                if hi else "How much current flows through the largest resistor R3 (30 Ω)?",
                [len(facts) - 2, len(facts) - 1],
            )
        if re.search(r"(?:\bremove|\bdisconnect|\bcut|\bopen|\bbreak|\bdouble\s+r|\bdouble\s+the\s+resistan|हटा|काट|खोल|दोगुना)", q_low):
            if node.role == "resistor":
                return _resp(
                    f"आप {node.label.hi} पर हैं। समांतर क्रम में हर शाखा को अलग से पूरा 12 V मिलता है, इसलिए इसे हटाने या प्रतिरोध बढ़ाने पर केवल इसी शाखा की धारा बदलेगी — बाकी समांतर शाखाएँ 12 V पर चलती रहेंगी।"
                    if hi else f"You are focused on {node.label.en}. Because each parallel branch independently receives the full 12 V, changing or disconnecting this resistor affects only its own branch without stopping the other parallel branches.",
                    "कुल ऐमीटर धारा बढ़ेगी या घटेगी?" if hi else "Will the main ammeter current increase or decrease?",
                    [0, 1, 3],
                )
            if node.id in ("battery", "plug_key", "ammeter"):
                return _resp(
                    f"सावधानी: {node.label.hi} मुख्य श्रेणी पथ में है। इसे खोलने या हटाने पर पूरा परिपथ टूट जाता है और तीनों प्रतिरोधकों में धारा शून्य हो जाती है।"
                    if hi else f"Careful: {node.label.en} sits in the main series path. Opening or removing it breaks the entire circuit, dropping current in all three resistors to zero.",
                    "यह केवल R2 को हटाने से कैसे अलग है?" if hi else "How does this differ from disconnecting just R2?",
                    [0, 1, 3],
                )
            if node.id == "voltmeter":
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

    # 4. General figure-grounded queries (refuse clearly off-topic questions like "capital of France" #11)
    off_topic_re = re.compile(
        r"capital of|president|prime minister|weather|recipe|cricket|movie|song|football|stock price|news|राजधानी|मौसम|क्रिकेट|फिल्म",
        re.IGNORECASE,
    )
    if off_topic_re.search(q_low):
        return _resp(
            "मैं केवल इस चित्र, ग्राफ या समीकरण से जुड़े प्रश्नों का उत्तर दे सकता हूँ।"
            if hi else "I can only answer questions about this figure, graph, or equation.",
            "",
            [0],
        )

    is_figure_query = any(
        w in q_low
        for w in (
            "what", "explain", "describe", "tell", "where", "how", "why", "which", "next", "previous",
            "connect", "flow", "value", "role", "summary", "this", "here", "point", "term", "equation",
            "क्या", "बताओ", "समझाओ", "कहाँ", "कैसे", "क्यों", "कौन", "अगला", "पिछला", "मान", "समीकरण",
        )
    )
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
        # Verify cited facts actually support the answer:
        # 1) Allow numbers from cited facts, the student's question, OR simple 1-step arithmetic derived from them (#9)
        # 2) Guard against known false parallel-circuit claims ("removing R2 switches off R1 and R3") (#10)
        # 3) At least 2 content tokens (or 100% if only 1) must overlap with the cited facts
        import re as _re
        cited_text = " ".join(facts[i].lower() for i in cited)
        ans_nums = set(_re.findall(r"\b\d+(?:\.\d+)?\b", answer))
        base_num_strs = set(_re.findall(r"\b\d+(?:\.\d+)?\b", cited_text + " " + req.question))
        base_vals: list[float] = []
        for s in base_num_strs:
            try:
                base_vals.append(float(s))
            except ValueError:
                pass
        allowed_vals = set(base_vals)
        for a in base_vals[:16]:
            for b in base_vals[:16]:
                allowed_vals.add(round(a + b, 3))
                allowed_vals.add(round(a - b, 3))
                allowed_vals.add(round(a * b, 3))
                if abs(b) > 1e-9:
                    allowed_vals.add(round(a / b, 3))

        def _num_supported(n_str: str) -> bool:
            if n_str in base_num_strs:
                return True
            try:
                nv = float(n_str)
            except ValueError:
                return False
            return any(abs(nv - av) <= max(0.05, 0.01 * abs(av)) for av in allowed_vals)

        unsupported_nums = {num for num in ans_nums if not _num_supported(num)}

        # Deterministic physics contradiction guard for parallel circuit (#10)
        ans_low = answer.lower()
        q_low_live = req.question.lower()
        parallel_contradiction = False
        if (
            canonical_el.id == "elec-parallel-circuit"
            and _re.search(r"\b(?:remov|disconnect|cut|break)\w*\s+(?:r[123]|resistor)", q_low_live)
            and _re.search(r"switches?\s+off|turns?\s+off|stops?\s+(?:r[123]|both|the\s+other)|shuts?\s+off|entire\s+circuit\s+(?:stops|breaks|turns\s+off)", ans_low)
        ):
            parallel_contradiction = True

        ans_tokens = set(_re.findall(r"[a-z\u0900-\u097f]{4,}", ans_low))
        fact_tokens = set(_re.findall(r"[a-z\u0900-\u097f]{4,}", cited_text))
        overlap = ans_tokens & fact_tokens
        if parallel_contradiction or unsupported_nums or (ans_tokens and fact_tokens and len(overlap) < min(2, len(ans_tokens))):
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
