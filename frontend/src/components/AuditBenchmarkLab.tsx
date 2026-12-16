import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  Clock,
  Download,
  FileSearch,
  Play,
  Volume2,
} from 'lucide-react';
import { auditPdfFile, fetchBenchmarks, submitBenchmarkRun } from '../api/client';
import { speechEngine } from '../audio/speechEngine';
import type {
  BenchmarkAggregate,
  ChapterPack,
  LanguageCode,
  PdfAuditReport,
} from '../types/stem';

interface AuditBenchmarkLabProps {
  packs: ChapterPack[];
  language: LanguageCode;
  onAnnounce: (msg: string) => void;
}

export const AuditBenchmarkLab: React.FC<AuditBenchmarkLabProps> = ({
  packs,
  language,
  onAnnounce,
}) => {
  // Section A: PDF Access Audit
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [auditing, setAuditing] = useState(false);
  const [auditReport, setAuditReport] = useState<PdfAuditReport | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);

  // Section B: Controlled Before-vs-After Comprehension Runner
  const [selectedPackId, setSelectedPackId] = useState<string>(packs[0]?.id || 'ncert-10-electricity');
  const [mode, setMode] = useState<'control_static_alt' | 'echostem_spatial'>('control_static_alt');
  const [participantCode, setParticipantCode] = useState('Tester-01');
  const [quizActive, setQuizActive] = useState(false);
  const [startTimeMs, setStartTimeMs] = useState<number>(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [cognitiveLoad, setCognitiveLoad] = useState<number>(3);
  const [savingRun, setSavingRun] = useState(false);
  const [aggregate, setAggregate] = useState<BenchmarkAggregate | null>(null);

  const selectedPack = packs.find((p) => p.id === selectedPackId) || packs[0];

  const loadBenchmarks = async () => {
    try {
      const agg = await fetchBenchmarks();
      setAggregate(agg);
    } catch {
      // Offline mode
    }
  };

  useEffect(() => {
    loadBenchmarks();
  }, []);

  const handleRunPdfAudit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pdfFile) return;
    setAuditing(true);
    setAuditError(null);
    try {
      const report = await auditPdfFile(pdfFile);
      setAuditReport(report);
      onAnnounce(report.summary);
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'PDF audit failed');
    } finally {
      setAuditing(false);
    }
  };

  const startQuiz = () => {
    setAnswers({});
    setStartTimeMs(Date.now());
    setQuizActive(true);
    onAnnounce(
      mode === 'control_static_alt'
        ? 'Started Control Session using only static alt-text.'
        : 'Started EchoSTEM Treatment Session using spatial graph and bilingual audio.'
    );
  };

  const finishQuiz = async () => {
    if (!selectedPack) return;
    const questions = selectedPack.quiz_questions;
    const elapsedSec = Math.max(1, Number(((Date.now() - startTimeMs) / 1000).toFixed(1)));
    const correct = questions.reduce(
      (acc, q) => acc + (answers[q.id] === q.correct_option_id ? 1 : 0),
      0
    );

    setSavingRun(true);
    try {
      await submitBenchmarkRun({
        participant_code: participantCode.trim() || 'P-Anon',
        pack_id: selectedPack.id,
        mode,
        language,
        total_questions: questions.length,
        correct_answers: correct,
        total_time_sec: elapsedSec,
        cognitive_load_rating: cognitiveLoad,
      });
      setQuizActive(false);
      await loadBenchmarks();
      onAnnounce(`Recorded benchmark: ${correct} of ${questions.length} correct in ${elapsedSec} seconds.`);
    } finally {
      setSavingRun(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* SECTION A: AUTOMATED PDF ACCESSIBILITY AUDIT */}
      <section className="hc-card rounded-2xl border border-slate-700 bg-slate-900/80 p-6 shadow-xl">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-500/20 px-3 py-1 text-xs font-bold text-cyan-300 border border-cyan-500/30">
              <FileSearch className="h-3.5 w-3.5" aria-hidden="true" />
              Automated NCERT / DIKSHA PDF Access Auditor
            </span>
            <h2 className="mt-2 text-2xl font-bold text-white">
              Measure Raw Textbook Accessibility (Before vs. After)
            </h2>
            <p className="mt-1 text-sm text-slate-300">
              Drop any real NCERT/DIKSHA chapter PDF to inspect embedded untagged figures, missing PDF Alt tags, and garbled math anomalies.
            </p>
          </div>
        </div>

        <form onSubmit={handleRunPdfAudit} className="mt-4 flex flex-wrap items-center gap-3">
          <input
            type="file"
            accept=".pdf"
            aria-label="Upload NCERT chapter PDF for accessibility audit"
            onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
            className="flex-1 min-w-64 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200 file:mr-3 file:rounded-lg file:border-0 file:bg-cyan-500 file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-slate-950"
          />
          <button
            type="submit"
            disabled={!pdfFile || auditing}
            className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
          >
            <FileSearch className="h-4 w-4" aria-hidden="true" />
            {auditing ? 'Auditing PDF...' : 'Run PDF Audit'}
          </button>
        </form>

        {auditError && (
          <p role="alert" className="mt-3 text-sm text-rose-300">
            {auditError}
          </p>
        )}

        {/* Golden NCERT Built-in Baseline Summary */}
        <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-3">
          {packs.map((p) => (
            <div key={p.id} className="rounded-xl border border-slate-800 bg-slate-950 p-4">
              <p className="text-xs font-semibold text-cyan-300">{p.grade} • {p.chapter_number}</p>
              <h3 className="mt-1 text-sm font-bold text-white">{p.title[language]}</h3>
              <div className="mt-3 space-y-2 text-xs">
                <div>
                  <div className="flex justify-between text-rose-300">
                    <span>Before (Raw PDF Screen Reader)</span>
                    <span className="font-bold">{p.baseline.before_coverage_pct}%</span>
                  </div>
                  <div className="mt-1 h-2 w-full rounded-full bg-slate-800">
                    <div className="h-2 rounded-full bg-rose-500" style={{ width: `${Math.max(4, p.baseline.before_coverage_pct)}%` }} />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-emerald-300">
                    <span>After (EchoSTEM Compiled)</span>
                    <span className="font-bold">{p.baseline.after_coverage_pct}%</span>
                  </div>
                  <div className="mt-1 h-2 w-full rounded-full bg-slate-800">
                    <div className="h-2 rounded-full bg-emerald-400" style={{ width: `${p.baseline.after_coverage_pct}%` }} />
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {auditReport && (
          <div className="mt-5 rounded-xl border border-cyan-500/40 bg-slate-950 p-4 space-y-4">
            <p className="text-sm font-semibold text-white">{auditReport.summary}</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-center">
              <div className="rounded-lg bg-slate-900 p-3 border border-slate-800">
                <p className="text-xs text-slate-400">Pages Audited</p>
                <p className="text-xl font-bold text-white">{auditReport.total_pages}</p>
              </div>
              <div className="rounded-lg bg-slate-900 p-3 border border-slate-800">
                <p className="text-xs text-slate-400">Untagged Figures</p>
                <p className="text-xl font-bold text-amber-300">{auditReport.total_images_detected}</p>
              </div>
              <div className="rounded-lg bg-slate-900 p-3 border border-slate-800">
                <p className="text-xs text-slate-400">Before Access</p>
                <p className="text-xl font-bold text-rose-400">{auditReport.before_visual_access_pct}%</p>
              </div>
              <div className="rounded-lg bg-slate-900 p-3 border border-slate-800">
                <p className="text-xs text-slate-400">After EchoSTEM</p>
                <p className="text-xl font-bold text-emerald-400">{auditReport.projected_echostem_access_pct}%</p>
              </div>
            </div>

            <div className="max-h-48 overflow-y-auto space-y-1.5 text-xs">
              {auditReport.pages.map((pg) => (
                <div key={pg.page} className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
                  <span className="font-bold text-cyan-300">Page {pg.page}:</span>{' '}
                  <span className="text-amber-300">{pg.image_count} visual(s), {pg.math_symbol_anomalies} math anomaly(ies)</span>{' '}
                  — <span className="text-slate-400">{pg.raw_excerpt}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* SECTION B: CONTROLLED BEFORE-VS-AFTER COMPREHENSION LAB */}
      <section className="hc-card rounded-2xl border border-slate-700 bg-slate-900/80 p-6 shadow-xl">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-bold text-emerald-300 border border-emerald-500/30">
              <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
              Controlled Comprehension Benchmark Lab (For PPT & Video Evidence)
            </span>
            <h2 className="mt-2 text-2xl font-bold text-white">
              Before (Static Alt-Text) vs. After (EchoSTEM Spatial Audio)
            </h2>
            <p className="mt-1 text-sm text-slate-300">
              Run matched screen-reader-only trials on real NCERT Class 10 questions to record objective Accuracy %, Time-to-Solve, and Cognitive Load (1–5).
            </p>
          </div>

          <a
            href="/api/audit/benchmarks/export.csv"
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-100 hover:bg-slate-700 border border-slate-600"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Export CSV for PPT
          </a>
        </div>

        {/* Aggregate Metrics Cards */}
        {aggregate && (
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
              <p className="text-xs text-slate-400">Comprehension Accuracy</p>
              <div className="mt-2 flex items-baseline gap-3">
                <span className="text-sm text-rose-300">Before: {aggregate.control_avg_accuracy_pct}%</span>
                <span className="text-2xl font-bold text-emerald-400">After: {aggregate.echostem_avg_accuracy_pct}%</span>
              </div>
              <p className="mt-1 text-xs font-semibold text-amber-300">
                Gain: {aggregate.accuracy_gain_pct >= 0 ? '+' : ''}{aggregate.accuracy_gain_pct}% ({aggregate.total_runs} recorded trial(s))
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
              <p className="text-xs text-slate-400">Average Solve Time</p>
              <div className="mt-2 flex items-baseline gap-3">
                <span className="text-sm text-rose-300">Before: {aggregate.control_avg_time_sec}s</span>
                <span className="text-2xl font-bold text-cyan-300">After: {aggregate.echostem_avg_time_sec}s</span>
              </div>
              <p className="mt-1 text-xs font-semibold text-emerald-300">
                Speedup: {aggregate.time_reduction_pct}% faster
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
              <p className="text-xs text-slate-400">Cognitive Load (1=Easy, 5=High Strain)</p>
              <div className="mt-2 flex items-baseline gap-3">
                <span className="text-sm text-rose-300">Before: {aggregate.control_avg_cognitive_load}/5</span>
                <span className="text-2xl font-bold text-violet-300">After: {aggregate.echostem_avg_cognitive_load}/5</span>
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Control trials: {aggregate.control_runs} • EchoSTEM trials: {aggregate.echostem_runs}
              </p>
            </div>
          </div>
        )}

        {/* Trial Setup / Runner */}
        {!quizActive ? (
          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-4 items-end rounded-xl border border-slate-800 bg-slate-950 p-4">
            <div>
              <label htmlFor="bench-code" className="block text-xs font-semibold text-slate-300 mb-1">
                Anonymous Tester Code (Zero PII)
              </label>
              <input
                id="bench-code"
                type="text"
                value={participantCode}
                onChange={(e) => setParticipantCode(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
              />
            </div>

            <div>
              <label htmlFor="bench-pack" className="block text-xs font-semibold text-slate-300 mb-1">
                NCERT Chapter
              </label>
              <select
                id="bench-pack"
                value={selectedPackId}
                onChange={(e) => setSelectedPackId(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
              >
                {packs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.chapter_number}: {p.title.en.length > 40 ? p.title.en.slice(0, 39) + '…' : p.title.en}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="bench-mode" className="block text-xs font-semibold text-slate-300 mb-1">
                Condition
              </label>
              <select
                id="bench-mode"
                value={mode}
                onChange={(e) => setMode(e.target.value as typeof mode)}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
              >
                <option value="control_static_alt">BEFORE: Control (Static Alt-Text)</option>
                <option value="echostem_spatial">AFTER: EchoSTEM (Spatial Audio + Tutor)</option>
              </select>
            </div>

            <button
              type="button"
              onClick={startQuiz}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-300"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              Start Timed Trial
            </button>
          </div>
        ) : (
          selectedPack && (
            <div className="mt-5 space-y-4 rounded-xl border border-amber-400/50 bg-slate-950 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-2 text-sm font-bold text-amber-300">
                  <Clock className="h-4 w-4" aria-hidden="true" />
                  Trial In Progress — {mode === 'control_static_alt' ? 'BEFORE (Control Static Alt-Text)' : 'AFTER (EchoSTEM Mode)'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const text =
                      mode === 'control_static_alt'
                        ? selectedPack.elements.map((el) => el.static_alt_text[language]).join(' ')
                        : selectedPack.elements
                            .map((el) => ('summary' in el ? el.summary[language] : el.trend_summary[language]))
                            .join(' ');
                    speechEngine.speak(text, language, 0.5);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
                >
                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Hear {mode === 'control_static_alt' ? 'Static Alt-Text' : 'EchoSTEM Structured Summary'}
                </button>
              </div>

              {selectedPack.quiz_questions.map((q, qIdx) => (
                <fieldset key={q.id} className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
                  <legend className="text-sm font-bold text-white px-1">
                    Q{qIdx + 1}. {q.prompt[language]}
                  </legend>
                  <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {q.options.map((opt) => (
                      <label
                        key={opt.id}
                        className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm ${
                          answers[q.id] === opt.id
                            ? 'border-amber-400 bg-amber-400/15 text-amber-100 font-semibold'
                            : 'border-slate-700 bg-slate-950 text-slate-200 hover:bg-slate-800'
                        }`}
                      >
                        <input
                          type="radio"
                          name={q.id}
                          value={opt.id}
                          checked={answers[q.id] === opt.id}
                          onChange={() => setAnswers((prev) => ({ ...prev, [q.id]: opt.id }))}
                          className="accent-amber-400"
                        />
                        {opt.text[language]}
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))}

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-800 pt-4">
                <div className="flex items-center gap-3 text-sm">
                  <label htmlFor="cog-load" className="font-semibold text-slate-200">
                    Mental Effort / Cognitive Load (1 Easy – 5 Hard):
                  </label>
                  <input
                    id="cog-load"
                    type="range"
                    min={1}
                    max={5}
                    value={cognitiveLoad}
                    onChange={(e) => setCognitiveLoad(Number(e.target.value))}
                    className="accent-amber-400"
                  />
                  <span className="font-bold text-amber-300">{cognitiveLoad}/5</span>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setQuizActive(false)}
                    className="rounded-xl bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={savingRun}
                    onClick={finishQuiz}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-400 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-emerald-300"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    {savingRun ? 'Saving...' : 'Submit & Record Metric'}
                  </button>
                </div>
              </div>
            </div>
          )
        )}
      </section>
    </div>
  );
};
