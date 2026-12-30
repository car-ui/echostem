export type LanguageCode = 'en' | 'hi';

export interface CircuitState {
  switch_closed: boolean;
  r1_on: boolean;
  r2_on: boolean;
  r3_on: boolean;
  v: number;
  r1: number;
  r2: number;
  r3: number;
}

export interface BilingualText {
  en: string;
  hi: string;
}

export interface DiagramNode {
  id: string;
  label: BilingualText;
  role: string;
  description: BilingualText;
  x: number;
  y: number;
  bbox: [number, number, number, number];
  value?: string | null;
  confidence: number;
  needs_review: boolean;
  teacher_verified: boolean;
  verified_at?: string | null;
}

export interface DiagramEdge {
  from: string;
  id?: string | null;
  to: string;
  edge_type?: string;
  relation: BilingualText;
  direction: 'forward' | 'bidirectional';
  review_state?: 'unchecked' | 'checked' | 'unresolved';
  verified_at?: string | null;
}

export interface GraphValidationReport {
  schema_valid: boolean;
  connected_components: number;
  dangling_edges: number;
  isolated_nodes: number;
  low_confidence_nodes: string[];
  warnings: string[];
}

export interface SourceProvenance {
  provider?: string;
  filename?: string;
  page?: number;
}

export interface DiagramGraph {
  id: string;
  type: 'diagram_graph';
  title: BilingualText;
  figure_ref: string;
  summary: BilingualText;
  static_alt_text: BilingualText;
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  revision?: number;
  provenance?: SourceProvenance | null;
  validation: GraphValidationReport;
}

export interface PlotAxis {
  label: BilingualText;
  min: number;
  max: number;
  unit: string;
}

export interface PlotPoint {
  x: number;
  y: number;
  landmark?: BilingualText | null;
  landmark_kind?: 'root' | 'vertex_min' | 'vertex_max' | 'intercept' | 'inflection' | 'linear_point' | null;
}

export interface PlotValidationReport {
  schema_valid: boolean;
  monotonic_x: boolean;
  point_count: number;
  landmark_count: number;
  warnings: string[];
}

export interface PlotSeries {
  id: string;
  type: 'plot_series';
  title: BilingualText;
  figure_ref: string;
  equation_hint: string;
  x_axis: PlotAxis;
  y_axis: PlotAxis;
  points: PlotPoint[];
  trend_summary: BilingualText;
  static_alt_text: BilingualText;
  confidence: number;
  needs_review: boolean;
  teacher_verified?: boolean;
  verified_at?: string | null;
  provenance?: SourceProvenance | null;
  validation: PlotValidationReport;
}

export interface EquationNode {
  id: string;
  kind: string;
  label: BilingualText;
  spoken: BilingualText;
  latex_fragment: string;
  children: EquationNode[];
}

export interface EquationValidationReport {
  schema_valid: boolean;
  sympy_parseable: boolean;
  visual_grounding_verified?: boolean;
  sympy_expression?: string | null;
  node_count: number;
  max_depth: number;
  warnings: string[];
}

export interface EquationTree {
  id: string;
  type: 'equation_tree';
  title: BilingualText;
  figure_ref: string;
  latex: string;
  sympy_raw: string;
  summary: BilingualText;
  static_alt_text: BilingualText;
  confidence: number;
  needs_review: boolean;
  teacher_verified?: boolean;
  verified_at?: string | null;
  provenance?: SourceProvenance | null;
  root: EquationNode;
  validation: EquationValidationReport;
}

export type StemElement = DiagramGraph | PlotSeries | EquationTree;

export interface QuizOption {
  id: string;
  text: BilingualText;
}

export interface QuizQuestion {
  id: string;
  element_id: string;
  prompt: BilingualText;
  options: QuizOption[];
  correct_option_id: string;
  explanation: BilingualText;
}

export interface RawAccessibilityBaseline {
  screen_reader_output: string;
  total_visual_elements: number;
  accessible_before: number;
  accessible_after: number;
  before_coverage_pct: number;
  after_coverage_pct: number;
}

export interface ChapterPack {
  id: string;
  subject: string;
  grade: string;
  chapter_number: string;
  title: BilingualText;
  description: BilingualText;
  source_citation: string;
  baseline: RawAccessibilityBaseline;
  elements: StemElement[];
  quiz_questions: QuizQuestion[];
}

export interface CompileResponse {
  provider_used: string;
  page_number: number;
  raw_screen_reader_before: string;
  audit_before_pct: number;
  audit_after_pct: number;
  self_repaired: boolean;
  is_demo_sample?: boolean;
  element: StemElement;
  preview_image_base64?: string | null;
}

export interface TutorTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface TutorResponse {
  answer: string;
  socratic_followup: string;
  spoken_text: string;
  focused_node_id: string;
  language: LanguageCode;
  provider_used: string;
  grounded_facts_used: string[];
  cited_fact_indices?: number[];
  fallback_used?: boolean;
}

export interface PageAuditDetail {
  page: number;
  char_count: number;
  image_count: number;
  math_symbol_anomalies: number;
  raw_excerpt: string;
  inaccessible_visuals: number;
}

export interface PdfAuditReport {
  filename: string;
  total_pages: number;
  total_images_detected: number;
  total_math_anomalies: number;
  tagged_alt_text_count: number;
  before_visual_access_pct: number;
  projected_echostem_access_pct: number;
  pages: PageAuditDetail[];
  summary: string;
}

export interface BenchmarkRunRecord {
  id: string;
  participant_code: string;
  pack_id: string;
  mode: 'control_static_alt' | 'echostem_spatial';
  language: LanguageCode;
  total_questions: number;
  correct_answers: number;
  accuracy_pct: number;
  total_time_sec: number;
  avg_time_per_q_sec: number;
  cognitive_load_rating: number;
  recorded_at: string;
}

export interface BenchmarkAggregate {
  total_runs: number;
  control_runs: number;
  echostem_runs: number;
  control_avg_accuracy_pct: number;
  echostem_avg_accuracy_pct: number;
  accuracy_gain_pct: number;
  control_avg_time_sec: number;
  echostem_avg_time_sec: number;
  time_reduction_pct: number;
  control_avg_cognitive_load: number;
  echostem_avg_cognitive_load: number;
  runs: BenchmarkRunRecord[];
}
