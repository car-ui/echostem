import type {
  BenchmarkAggregate,
  BenchmarkRunRecord,
  ChapterPack,
  CircuitState,
  CompileResponse,
  DiagramGraph,
  LanguageCode,
  PdfAuditReport,
  StemElement,
  TutorResponse,
  TutorTurn,
} from '../types/stem';
import { cacheChapterPacks, loadCachedChapterPacks, saveSingleCachedPack } from '../storage/offlineStore';

const API_BASE = '';

function getSessionId(): string {
  try {
    const key = 'echostem_session_id';
    let sid = window.localStorage.getItem(key);
    if (!sid) {
      sid = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `sess-${Math.random().toString(36).slice(2, 12)}`;
      window.localStorage.setItem(key, sid);
    }
    return sid;
  } catch {
    return 'default';
  }
}

async function fetchWithTimeout(input: string, init: RequestInit = {}, timeoutMs = 45000): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Request timed out. Please try again.');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchHealth(): Promise<{ status: string; llm_provider: string }> {
  const res = await fetchWithTimeout(`${API_BASE}/api/health`, {}, 8000);
  if (!res.ok) throw new Error('Backend unavailable');
  return res.json();
}

export async function fetchChapterPacks(): Promise<{ packs: ChapterPack[]; fromOfflineCache: boolean }> {
  try {
    const res = await fetch(`${API_BASE}/api/packs`);
    if (!res.ok) throw new Error('Failed to load packs');
    const packs = (await res.json()) as ChapterPack[];
    await cacheChapterPacks(packs);
    return { packs, fromOfflineCache: false };
  } catch {
    const cached = await loadCachedChapterPacks();
    return { packs: cached, fromOfflineCache: true };
  }
}

export async function verifyNodeLabel(
  packId: string,
  elementId: string,
  nodeId: string,
  payload: {
    label_en?: string;
    label_hi?: string;
    description_en?: string;
    description_hi?: string;
    role?: string;
    value?: string;
    teacher_verified: boolean;
  },
  adminToken?: string
): Promise<DiagramGraph> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (adminToken?.trim()) headers['X-Admin-Token'] = adminToken.trim();
  const res = await fetch(`${API_BASE}/api/packs/${packId}/elements/${elementId}/nodes/${nodeId}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(payload),
  });
  if (res.status === 403) {
    throw new Error('Teacher sign-in required (403). Enter your sign-in code under Display & Audio → Teacher sign-in.');
  }
  if (!res.ok) throw new Error('Failed to verify node');
  const updated = (await res.json()) as DiagramGraph;
  // Refresh cached pack in background
  fetch(`${API_BASE}/api/packs/${packId}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((p) => {
      if (p) saveSingleCachedPack(p as ChapterPack);
    })
    .catch(() => {});
  return updated;
}

export async function updateDiagramEdge(
  packId: string,
  elementId: string,
  edgeIndex: number,
  payload: {
    from?: string;
    to?: string;
    edge_type?: 'current_flow' | 'electrical_connection' | 'measures_across' | 'contains' | 'anatomical_flow' | 'structural_boundary' | 'optical_ray';
    direction?: 'forward' | 'bidirectional';
    relation_en?: string;
    relation_hi?: string;
    review_state?: 'unchecked' | 'checked' | 'unresolved';
    expected_revision?: number;
  },
  adminToken?: string
): Promise<DiagramGraph> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (adminToken?.trim()) headers['X-Admin-Token'] = adminToken.trim();
  const res = await fetch(`${API_BASE}/api/packs/${packId}/elements/${elementId}/edges/${edgeIndex}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(payload),
  });
  if (res.status === 403) {
    throw new Error('Teacher sign-in required (403). Enter your sign-in code under Display & Audio → Teacher sign-in.');
  }
  if (res.status === 409) {
    throw new Error('Stale revision (409). Another reviewer updated this diagram — reload and try again.');
  }
  if (!res.ok) throw new Error('Failed to update edge');
  const updated = (await res.json()) as DiagramGraph;
  fetch(`${API_BASE}/api/packs/${packId}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((p) => {
      if (p) saveSingleCachedPack(p as ChapterPack);
    })
    .catch(() => {});
  return updated;
}

export async function createDiagramEdge(
  packId: string,
  elementId: string,
  payload: {
    from: string;
    to: string;
    edge_type: 'current_flow' | 'electrical_connection' | 'measures_across' | 'contains' | 'anatomical_flow' | 'structural_boundary' | 'optical_ray';
    direction: 'forward' | 'bidirectional';
    relation_en: string;
    relation_hi: string;
    review_state?: 'unchecked' | 'checked' | 'unresolved';
    expected_revision?: number;
  },
  adminToken?: string
): Promise<DiagramGraph> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (adminToken?.trim()) headers['X-Admin-Token'] = adminToken.trim();
  const res = await fetch(`${API_BASE}/api/packs/${packId}/elements/${elementId}/edges`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  if (res.status === 403) throw new Error('Teacher sign-in required (403). Enter your sign-in code under Display & Audio → Teacher sign-in.');
  if (res.status === 409) throw new Error('Stale revision (409). Another reviewer updated this diagram — reload and try again.');
  if (!res.ok) throw new Error('Failed to add connection');
  return (await res.json()) as DiagramGraph;
}

export async function deleteDiagramEdgeById(
  packId: string,
  elementId: string,
  edgeId: string,
  expectedRevision?: number,
  adminToken?: string
): Promise<DiagramGraph> {
  const headers: Record<string, string> = {};
  if (adminToken?.trim()) headers['X-Admin-Token'] = adminToken.trim();
  const q = typeof expectedRevision === 'number' ? `?expected_revision=${expectedRevision}` : '';
  const res = await fetch(`${API_BASE}/api/packs/${packId}/elements/${elementId}/edges/by-id/${encodeURIComponent(edgeId)}${q}`, {
    method: 'DELETE',
    headers,
  });
  if (res.status === 403) throw new Error('Teacher sign-in required (403). Enter your sign-in code under Display & Audio → Teacher sign-in.');
  if (res.status === 409) throw new Error('Stale revision (409). Another reviewer updated this diagram — reload and try again.');
  if (!res.ok) throw new Error('Failed to delete connection');
  return (await res.json()) as DiagramGraph;
}

export async function reverseDiagramEdgeById(
  packId: string,
  elementId: string,
  edgeId: string,
  expectedRevision?: number,
  adminToken?: string
): Promise<DiagramGraph> {
  const headers: Record<string, string> = {};
  if (adminToken?.trim()) headers['X-Admin-Token'] = adminToken.trim();
  const q = typeof expectedRevision === 'number' ? `?expected_revision=${expectedRevision}` : '';
  const res = await fetch(`${API_BASE}/api/packs/${packId}/elements/${elementId}/edges/by-id/${encodeURIComponent(edgeId)}/reverse${q}`, {
    method: 'POST',
    headers,
  });
  if (res.status === 403) throw new Error('Teacher sign-in required (403). Enter your sign-in code under Display & Audio → Teacher sign-in.');
  if (res.status === 409) throw new Error('Stale revision (409). Another reviewer updated this diagram — reload and try again.');
  if (!res.ok) throw new Error('Failed to reverse connection');
  return (await res.json()) as DiagramGraph;
}

export async function verifyStemElement(
  packId: string,
  elementId: string,
  payload: {
    summary_en?: string;
    summary_hi?: string;
    equation_hint?: string;
    latex?: string;
    teacher_verified: boolean;
  },
  adminToken?: string
): Promise<StemElement> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (adminToken?.trim()) headers['X-Admin-Token'] = adminToken.trim();
  const res = await fetch(`${API_BASE}/api/packs/${packId}/elements/${elementId}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(payload),
  });
  if (res.status === 403) {
    throw new Error('Teacher sign-in required (403). Enter your sign-in code under Display & Audio → Teacher sign-in.');
  }
  if (!res.ok) throw new Error('Failed to save element verification');
  const updated = (await res.json()) as StemElement;
  fetch(`${API_BASE}/api/packs/${packId}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((p) => {
      if (p) saveSingleCachedPack(p as ChapterPack);
    })
    .catch(() => {});
  return updated;
}

export async function saveCompiledElementToLibrary(element: StemElement, adminToken?: string): Promise<ChapterPack> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (adminToken?.trim()) headers['X-Admin-Token'] = adminToken.trim();
  const res = await fetch(`${API_BASE}/api/packs/compiled`, {
    method: 'POST',
    headers,
    body: JSON.stringify(element),
  });
  if (res.status === 403) {
    throw new Error('Teacher sign-in required (403). Enter your sign-in code under Display & Audio → Teacher sign-in.');
  }
  if (!res.ok) throw new Error('Failed to save compiled element');
  const pack = (await res.json()) as ChapterPack;
  saveSingleCachedPack(pack);
  return pack;
}

export async function compileUploadFile(
  file: File,
  pageNumber: number,
  targetType: 'auto' | 'diagram_graph' | 'plot_series' | 'equation_tree',
  enableCritique = false
): Promise<CompileResponse> {
  const form = new FormData();
  form.append('file', file);
  form.append('page_number', String(pageNumber));
  form.append('target_type', targetType);
  if (enableCritique) form.append('enable_critique', 'true');

  const res = await fetchWithTimeout(`${API_BASE}/api/compile`, {
    method: 'POST',
    headers: { 'X-Session-ID': getSessionId() },
    body: form,
  }, 60000);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Compilation failed' }));
    throw new Error(err.detail || 'Compilation failed');
  }
  return res.json();
}

export async function askSocraticTutor(params: {
  packId?: string;
  element: StemElement;
  focusedNodeId: string;
  language: LanguageCode;
  question: string;
  mode?: 'socratic' | 'direct';
  history: TutorTurn[];
  missedConcepts?: string[];
  circuitState?: CircuitState;
}): Promise<TutorResponse> {
  const res = await fetchWithTimeout(`${API_BASE}/api/tutor/ask`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Session-ID': getSessionId() },
    body: JSON.stringify({
      pack_id: params.packId,
      element: params.element,
      focused_node_id: params.focusedNodeId,
      language: params.language,
      question: params.question,
      mode: params.mode ?? 'socratic',
      history: params.history,
      missed_concepts: params.missedConcepts ?? [],
      circuit_state: params.circuitState,
    }),
  }, 45000);
  if (!res.ok) throw new Error('Tutor request failed');
  return res.json();
}

export async function requestNeuralTTS(
  text: string,
  language: LanguageCode,
  rate = '+0%'
): Promise<{ audio_url: string | null; engine: string; voice: string }> {
  const res = await fetch(`${API_BASE}/api/tts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, language, rate }),
  });
  if (!res.ok) throw new Error('TTS request failed');
  return res.json();
}

export async function auditPdfFile(file: File): Promise<PdfAuditReport> {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch(`${API_BASE}/api/audit/pdf`, {
    method: 'POST',
    body: form,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'PDF audit failed' }));
    throw new Error(err.detail || 'PDF audit failed');
  }
  return res.json();
}

export async function fetchBenchmarks(): Promise<BenchmarkAggregate> {
  const res = await fetch(`${API_BASE}/api/audit/benchmarks`);
  if (!res.ok) throw new Error('Failed to load benchmarks');
  return res.json();
}

export async function submitBenchmarkRun(
  payload: {
    participant_code: string;
    pack_id: string;
    mode: 'control_static_alt' | 'echostem_spatial';
    language: LanguageCode;
    total_questions: number;
    correct_answers: number;
    skipped_answers?: number;
    question_set?: 'A' | 'B' | 'all';
    total_time_sec: number;
    cognitive_load_rating: number;
  },
  adminToken?: string
): Promise<BenchmarkRunRecord> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (adminToken?.trim()) headers['X-Admin-Token'] = adminToken.trim();
  const res = await fetch(`${API_BASE}/api/audit/benchmarks`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  if (res.status === 403) {
    throw new Error('Educator token required (403). Enter your ADMIN_TOKEN under Display & Audio to record study trials.');
  }
  if (!res.ok) throw new Error('Failed to submit benchmark run');
  return res.json();
}
