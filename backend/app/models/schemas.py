"""Strict Pydantic v2 schemas for EchoSTEM unified STEM representations."""
from __future__ import annotations

from typing import Literal, Optional, Union
from pydantic import BaseModel, Field, field_validator, model_validator


LanguageCode = Literal["en", "hi"]


class SourceProvenance(BaseModel):
    filename: Optional[str] = None
    page_number: Optional[int] = None
    provider: Optional[str] = None
    schema_version: str = "1.0"
    compiled_at: Optional[str] = None


class BilingualText(BaseModel):
    en: str = Field(..., min_length=1, description="Indian English clear spoken text")
    hi: str = Field(..., min_length=1, description="Natural Hindi (Devanagari) spoken text")


# ---------------------------------------------------------------------------
# 1. DiagramGraph (Circuits, Optics, Biology Pathways)
# ---------------------------------------------------------------------------
class DiagramNode(BaseModel):
    id: str = Field(..., min_length=1)
    label: BilingualText
    role: str = Field(default="component", description="Semantic category e.g. power_source, resistor, chamber, organ")
    description: BilingualText
    x: float = Field(..., ge=0.0, le=1.0, description="Normalized horizontal position (0=left, 1=right) for stereo pan")
    y: float = Field(..., ge=0.0, le=1.0, description="Normalized vertical position (0=top, 1=bottom)")
    bbox: list[float] = Field(default_factory=lambda: [0.0, 0.0, 0.1, 0.1], min_length=4, max_length=4)
    value: Optional[str] = None
    confidence: float = Field(default=0.95, ge=0.0, le=1.0)
    needs_review: bool = False
    teacher_verified: bool = False
    verified_at: Optional[str] = None

    @field_validator("bbox")
    @classmethod
    def check_bbox_bounds(cls, v: list[float]) -> list[float]:
        import math

        if any(not math.isfinite(coord) or coord < 0.0 or coord > 1.0 for coord in v):
            raise ValueError("bbox coordinates must be finite and normalized in [0, 1]")
        if v[0] > v[2] or v[1] > v[3]:
            raise ValueError("bbox must be ordered [x1, y1, x2, y2] with x1 <= x2 and y1 <= y2")
        return v


EdgeRelationType = Literal[
    "current_flow",
    "electrical_connection",
    "measures_across",
    "contains",
    "anatomical_flow",
    "structural_boundary",
    "optical_ray",
]


EdgeReviewState = Literal["unchecked", "checked", "unresolved"]


class DiagramEdge(BaseModel):
    id: Optional[str] = None
    source: str = Field(..., alias="from", min_length=1)
    target: str = Field(..., alias="to", min_length=1)
    edge_type: EdgeRelationType
    relation: BilingualText
    direction: Literal["forward", "bidirectional"] = "forward"
    review_state: EdgeReviewState = "unchecked"
    verified_at: Optional[str] = None

    model_config = {"populate_by_name": True}


class GraphValidationReport(BaseModel):
    schema_valid: bool = True
    connected_components: int = 1
    dangling_edges: int = 0
    isolated_nodes: int = 0
    low_confidence_nodes: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    warning_codes: list[str] = Field(default_factory=list)
    requires_educator_review: bool = False


class DiagramGraph(BaseModel):
    id: str
    type: Literal["diagram_graph"] = "diagram_graph"
    title: BilingualText
    figure_ref: str = ""
    summary: BilingualText
    static_alt_text: BilingualText = Field(
        ..., description="Baseline passive alt-text used in Before/Control comparison"
    )
    nodes: list[DiagramNode] = Field(..., min_length=1, max_length=80)
    edges: list[DiagramEdge] = Field(default_factory=list, max_length=160)
    revision: int = Field(default=1, ge=1)
    provenance: Optional[SourceProvenance] = None
    validation: GraphValidationReport = Field(default_factory=GraphValidationReport)

    @field_validator("nodes")
    @classmethod
    def check_unique_node_ids(cls, v: list[DiagramNode]) -> list[DiagramNode]:
        ids = [n.id for n in v]
        if len(ids) != len(set(ids)):
            raise ValueError("DiagramGraph node IDs must be unique")
        return v


# ---------------------------------------------------------------------------
# 2. PlotSeries (2D Physics / Math Coordinate Graphs)
# ---------------------------------------------------------------------------
class PlotAxis(BaseModel):
    label: BilingualText
    min_val: float = Field(..., alias="min")
    max_val: float = Field(..., alias="max")
    unit: str = ""

    model_config = {"populate_by_name": True}

    @field_validator("min_val", "max_val")
    @classmethod
    def check_finite_bound(cls, v: float) -> float:
        import math

        if not math.isfinite(v):
            raise ValueError("Axis bounds must be finite numbers")
        return v

    @field_validator("max_val")
    @classmethod
    def check_max_gt_min(cls, v: float, info) -> float:
        min_v = info.data.get("min_val")
        if min_v is not None and v <= min_v:
            raise ValueError("Axis max must be strictly greater than min")
        return v


class PlotPoint(BaseModel):
    x: float
    y: float
    landmark: Optional[BilingualText] = None
    landmark_kind: Optional[Literal["root", "vertex_min", "vertex_max", "intercept", "inflection", "linear_point"]] = None


class PlotValidationReport(BaseModel):
    schema_valid: bool = True
    monotonic_x: bool = True
    point_count: int = 0
    landmark_count: int = 0
    warnings: list[str] = Field(default_factory=list)


class PlotSeries(BaseModel):
    id: str
    type: Literal["plot_series"] = "plot_series"
    title: BilingualText
    figure_ref: str = ""
    equation_hint: str = ""
    x_axis: PlotAxis
    y_axis: PlotAxis
    points: list[PlotPoint] = Field(..., min_length=2, max_length=300)
    trend_summary: BilingualText
    static_alt_text: BilingualText
    confidence: float = Field(default=0.95, ge=0.0, le=1.0)
    needs_review: bool = False
    teacher_verified: bool = False
    verified_at: Optional[str] = None
    provenance: Optional[SourceProvenance] = None
    validation: PlotValidationReport = Field(default_factory=PlotValidationReport)


# ---------------------------------------------------------------------------
# 3. EquationTree (Hierarchical Navigable MathML / AST)
# ---------------------------------------------------------------------------
class EquationNode(BaseModel):
    id: str
    kind: str = Field(..., description="e.g. equality, fraction, numerator, denominator, sqrt, power, term, variable")
    label: BilingualText
    spoken: BilingualText
    latex_fragment: str = ""
    children: list["EquationNode"] = Field(default_factory=list)


EquationNode.model_rebuild()


class EquationValidationReport(BaseModel):
    schema_valid: bool = True
    sympy_parseable: bool = False
    visual_grounding_verified: bool = False
    sympy_expression: Optional[str] = None
    node_count: int = 0
    max_depth: int = 0
    warnings: list[str] = Field(default_factory=list)


class EquationTree(BaseModel):
    id: str
    type: Literal["equation_tree"] = "equation_tree"
    title: BilingualText
    figure_ref: str = ""
    latex: str
    sympy_raw: str = Field(default="", description="Python/SymPy-parseable expression for deterministic verification")
    summary: BilingualText
    static_alt_text: BilingualText
    confidence: float = Field(default=0.96, ge=0.0, le=1.0)
    needs_review: bool = False
    teacher_verified: bool = False
    verified_at: Optional[str] = None
    provenance: Optional[SourceProvenance] = None
    root: EquationNode
    validation: EquationValidationReport = Field(default_factory=EquationValidationReport)


StemElement = Union[DiagramGraph, PlotSeries, EquationTree]


# ---------------------------------------------------------------------------
# 4. Chapter Pack & Comprehension Quiz
# ---------------------------------------------------------------------------
class QuizOption(BaseModel):
    id: str
    text: BilingualText


class QuizQuestion(BaseModel):
    id: str
    element_id: str
    prompt: BilingualText
    options: list[QuizOption]
    correct_option_id: str
    explanation: BilingualText

    @field_validator("correct_option_id")
    @classmethod
    def check_correct_option_exists(cls, v: str, info) -> str:
        opts = info.data.get("options") or []
        if opts and v not in {o.id for o in opts}:
            raise ValueError(f"correct_option_id '{v}' not found in options")
        return v


class RawAccessibilityBaseline(BaseModel):
    screen_reader_output: str
    total_visual_elements: int
    accessible_before: int
    accessible_after: int
    before_coverage_pct: float
    after_coverage_pct: float


class ChapterPack(BaseModel):
    id: str
    subject: Literal["Physics", "Biology", "Mathematics", "Chemistry", "General STEM"]
    grade: str = "NCERT Class 10"
    chapter_number: str
    title: BilingualText
    description: BilingualText
    source_citation: str
    baseline: RawAccessibilityBaseline
    elements: list[StemElement] = Field(..., min_length=1)
    quiz_questions: list[QuizQuestion] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# 5. API Request & Response Contracts
# ---------------------------------------------------------------------------
class CompileResponse(BaseModel):
    provider_used: str
    page_number: int = 1
    raw_screen_reader_before: str
    audit_before_pct: float
    audit_after_pct: float
    self_repaired: bool = False
    is_demo_sample: bool = False
    element: StemElement
    preview_image_base64: Optional[str] = None


class NodeUpdateRequest(BaseModel):
    label_en: Optional[str] = None
    label_hi: Optional[str] = None
    description_en: Optional[str] = None
    description_hi: Optional[str] = None
    role: Optional[str] = None
    value: Optional[str] = None
    teacher_verified: bool = True
    expected_revision: Optional[int] = None


class ElementUpdateRequest(BaseModel):
    summary_en: Optional[str] = None
    summary_hi: Optional[str] = None
    equation_hint: Optional[str] = None
    latex: Optional[str] = None
    teacher_verified: bool = True


class EdgeUpdateRequest(BaseModel):
    source: Optional[str] = Field(default=None, alias="from")
    target: Optional[str] = Field(default=None, alias="to")
    edge_type: Optional[EdgeRelationType] = None
    relation_en: Optional[str] = None
    relation_hi: Optional[str] = None
    direction: Optional[Literal["forward", "bidirectional"]] = None
    review_state: Optional[EdgeReviewState] = None
    expected_revision: Optional[int] = None

    model_config = {"populate_by_name": True}


class EdgeCreateRequest(BaseModel):
    source: str = Field(..., alias="from", min_length=1)
    target: str = Field(..., alias="to", min_length=1)
    edge_type: EdgeRelationType = "electrical_connection"
    relation_en: str = Field(..., min_length=1)
    relation_hi: str = Field(..., min_length=1)
    direction: Literal["forward", "bidirectional"] = "forward"
    review_state: EdgeReviewState = "checked"
    expected_revision: Optional[int] = None

    model_config = {"populate_by_name": True}


class TutorTurn(BaseModel):
    role: Literal["user", "assistant"]
    text: str = Field(..., max_length=1000)


class CircuitState(BaseModel):
    switch_closed: bool = True
    r1_on: bool = True
    r2_on: bool = True
    r3_on: bool = True
    v: float = Field(default=12.0, gt=0.0, le=1000.0)
    r1: float = Field(default=5.0, gt=0.0, le=1_000_000.0)
    r2: float = Field(default=10.0, gt=0.0, le=1_000_000.0)
    r3: float = Field(default=30.0, gt=0.0, le=1_000_000.0)


class TutorRequest(BaseModel):
    pack_id: Optional[str] = None
    element: StemElement
    focused_node_id: str
    language: LanguageCode = "en"
    question: str = Field(..., min_length=1, max_length=600)
    mode: Literal["socratic", "direct"] = "socratic"
    history: list[TutorTurn] = Field(default_factory=list, max_length=10)
    missed_concepts: list[str] = Field(default_factory=list, max_length=10)
    circuit_state: Optional[CircuitState] = None

    @field_validator("missed_concepts")
    @classmethod
    def check_missed_concepts_len(cls, v: list[str]) -> list[str]:
        cleaned: list[str] = []
        for item in v:
            s = str(item).strip()
            if len(s) > 80:
                raise ValueError("Each missed_concepts entry must be at most 80 characters.")
            if s:
                cleaned.append(s)
        return cleaned

    @field_validator("history")
    @classmethod
    def check_history_total_size(cls, v: list[TutorTurn]) -> list[TutorTurn]:
        total = sum(len(t.text) for t in v)
        if total > 6000:
            raise ValueError(f"Conversation history exceeds 6000 characters ({total}).")
        return v


class TutorResponse(BaseModel):
    answer: str
    socratic_followup: str
    spoken_text: str
    focused_node_id: str
    language: LanguageCode
    provider_used: str
    grounded_facts_used: list[str] = Field(default_factory=list)
    cited_fact_indices: list[int] = Field(default_factory=list)
    fallback_used: bool = False


class TTSRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=1500)
    language: LanguageCode = "en"
    rate: str = Field(default="+0%", pattern=r"^[+-]?(?:[0-9]|[1-8][0-9]|90)%$")


class TTSResponse(BaseModel):
    audio_url: Optional[str] = None
    cached: bool = False
    engine: Literal["edge-tts", "browser-fallback"] = "edge-tts"
    voice: str = ""


class PageAuditDetail(BaseModel):
    page: int
    char_count: int
    image_count: int
    math_symbol_anomalies: int
    raw_excerpt: str
    inaccessible_visuals: int


class PdfAuditReport(BaseModel):
    filename: str
    total_pages: int
    total_images_detected: int
    total_math_anomalies: int
    tagged_alt_text_count: int
    before_visual_access_pct: float
    projected_echostem_access_pct: float
    pages: list[PageAuditDetail]
    summary: str


class BenchmarkRunCreate(BaseModel):
    participant_code: str = Field(
        default="P-01",
        min_length=2,
        max_length=24,
        pattern=r"^[A-Za-z0-9_-]{2,24}$",
        description="Anonymous alphanumeric tester code (no emails or names)",
    )
    pack_id: str
    mode: Literal["control_static_alt", "echostem_spatial"]
    language: LanguageCode = "en"
    total_questions: int = Field(..., ge=1)
    correct_answers: int = Field(..., ge=0)
    skipped_answers: int = Field(default=0, ge=0)
    question_set: Literal["A", "B", "all"] = "all"
    total_time_sec: float = Field(..., gt=0.0)
    cognitive_load_rating: int = Field(..., ge=1, le=5, description="1=very low effort, 5=very high mental strain")

    @field_validator("correct_answers")
    @classmethod
    def check_correct_lte_total(cls, v: int, info) -> int:
        total = info.data.get("total_questions")
        if total is not None and v > total:
            raise ValueError("correct_answers cannot exceed total_questions")
        return v

    @model_validator(mode="after")
    def check_skipped_bounds(self) -> "BenchmarkRunCreate":
        if self.skipped_answers > self.total_questions:
            raise ValueError("skipped_answers cannot exceed total_questions")
        if self.correct_answers + self.skipped_answers > self.total_questions:
            raise ValueError("correct_answers + skipped_answers cannot exceed total_questions")
        return self


class BenchmarkRunRecord(BenchmarkRunCreate):
    id: str
    accuracy_pct: float
    avg_time_per_q_sec: float
    recorded_at: str


class BenchmarkAggregate(BaseModel):
    total_runs: int
    control_runs: int
    echostem_runs: int
    control_avg_accuracy_pct: float
    echostem_avg_accuracy_pct: float
    accuracy_gain_pct: float
    control_avg_time_sec: float
    echostem_avg_time_sec: float
    time_reduction_pct: float
    control_avg_cognitive_load: float
    echostem_avg_cognitive_load: float
    paired_summary: dict = Field(default_factory=dict)
    runs: list[BenchmarkRunRecord]
