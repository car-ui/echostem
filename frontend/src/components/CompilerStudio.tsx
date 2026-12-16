import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRightCircle,
  CheckCircle2,
  Cpu,
  FileUp,
  Layers,
  ShieldCheck,
} from 'lucide-react';
import { compileUploadFile } from '../api/client';
import type { CompileResponse, LanguageCode, StemElement } from '../types/stem';

interface CompilerStudioProps {
  language: LanguageCode;
  onOpenCompiledElement: (element: StemElement) => void;
  onAnnounce: (msg: string) => void;
}

export const CompilerStudio: React.FC<CompilerStudioProps> = ({
  language,
  onOpenCompiledElement,
  onAnnounce,
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [pageNumber, setPageNumber] = useState<number>(1);
  const [targetType, setTargetType] = useState<'auto' | 'diagram_graph' | 'plot_series' | 'equation_tree'>('auto');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CompileResponse | null>(null);

  const handleCompile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setLoading(true);
    setError(null);
    onAnnounce('Compiling STEM textbook page into verified spatial graph...');

    try {
      const resp = await compileUploadFile(file, pageNumber, targetType);
      setResult(resp);
      onAnnounce(
        resp.is_demo_sample
          ? 'Demo sample shown. It was not read from your upload because no API key is configured.'
          : `Compiled ${resp.element.title[language]}. ${resp.audit_after_pct}% of this visual is verified and navigable.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Compilation failed';
      setError(msg);
      onAnnounce(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="hc-card rounded-2xl border border-slate-700 bg-slate-900/80 p-6 shadow-xl">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 px-3 py-1 text-xs font-bold text-amber-300 border border-amber-400/30">
              <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
              Multimodal Visual-to-Semantic-Graph Compiler
            </span>
            <h2 className="mt-2 text-2xl font-bold text-white">
              Live NCERT PDF / Textbook Photo Compiler & Verification Studio
            </h2>
            <p className="mt-1 max-w-3xl text-sm text-slate-300">
              Upload any NCERT/DIKSHA PDF page or photo of a circuit, biology diagram, coordinate graph, or equation.
              EchoSTEM compares raw screen-reader extraction (Before) against our SymPy/NetworkX-verified interactive output (After).
            </p>
          </div>
        </div>

        <form onSubmit={handleCompile} className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-12 items-end">
          <div className="md:col-span-5">
            <label htmlFor="compile-file" className="block text-xs font-semibold uppercase tracking-wide text-slate-300 mb-1.5">
              Upload Textbook PDF or Diagram Image (.pdf, .png, .jpg)
            </label>
            <input
              id="compile-file"
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="block w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200 file:mr-3 file:rounded-lg file:border-0 file:bg-cyan-500 file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-slate-950"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="compile-page" className="block text-xs font-semibold uppercase tracking-wide text-slate-300 mb-1.5">
              PDF Page #
            </label>
            <input
              id="compile-page"
              type="number"
              min={1}
              value={pageNumber}
              onChange={(e) => setPageNumber(Math.max(1, Number(e.target.value) || 1))}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white"
            />
          </div>

          <div className="md:col-span-3">
            <label htmlFor="compile-type" className="block text-xs font-semibold uppercase tracking-wide text-slate-300 mb-1.5">
              Target Structure
            </label>
            <select
              id="compile-type"
              value={targetType}
              onChange={(e) => setTargetType(e.target.value as typeof targetType)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white"
            >
              <option value="auto">Auto-Detect STEM Visual</option>
              <option value="diagram_graph">Diagram Scene Graph</option>
              <option value="plot_series">2D Coordinate Plot</option>
              <option value="equation_tree">MathML / Equation AST</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={!file || loading}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
            >
              <FileUp className="h-4 w-4" aria-hidden="true" />
              {loading ? 'Compiling...' : 'Compile'}
            </button>
          </div>
        </form>

        {error && (
          <p role="alert" className="mt-3 rounded-xl border border-rose-500/40 bg-rose-950/50 p-3 text-sm text-rose-200">
            {error}
          </p>
        )}
      </section>

      {result && (
        <section className="hc-card rounded-2xl border border-slate-700 bg-slate-900/80 p-6 shadow-xl space-y-5">
          {result.is_demo_sample && (
            <p role="alert" className="rounded-xl border border-amber-500/50 bg-amber-950/50 p-3 text-sm text-amber-100">
              <strong>Demo sample:</strong> no LLM API key is configured, so this output was NOT read from your upload.
              Add <code>GEMINI_API_KEY</code> to <code>.env</code> and restart the backend for real compilation.
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div>
              <p className="text-xs font-mono text-slate-400">Engine: {result.provider_used}</p>
              <h3 className="mt-1 text-xl font-bold text-white">{result.element.title[language]}</h3>
              <div className="mt-2 flex flex-wrap gap-2 text-xs">
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2.5 py-0.5 text-rose-200 border border-rose-500/30">
                  Before Coverage: {result.audit_before_pct}%
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-emerald-200 border border-emerald-500/30">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  After EchoSTEM: {result.audit_after_pct}%
                </span>
                {result.self_repaired && (
                  <span className="rounded-full bg-cyan-500/20 px-2.5 py-0.5 text-cyan-200 border border-cyan-500/30">
                    Self-Repaired via Validation Gate
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onOpenCompiledElement(result.element)}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-400 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-300"
            >
              Launch in Spatial-Audio Explorer
              <ArrowRightCircle className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* BEFORE: Raw Screen Reader Output */}
            <div className="rounded-xl border border-rose-500/30 bg-slate-950 p-4">
              <h4 className="flex items-center gap-2 text-sm font-bold text-rose-300">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                BEFORE — Standard Screen Reader (NVDA / TalkBack)
              </h4>
              <pre className="mt-3 max-h-56 overflow-auto whitespace-pre-wrap rounded-lg bg-black/60 p-3 font-mono text-xs text-rose-200/90 border border-rose-900/50">
                {result.raw_screen_reader_before}
              </pre>
              {result.preview_image_base64 && (
                <img
                  src={result.preview_image_base64}
                  alt="Uploaded textbook page preview"
                  className="mt-3 max-h-52 w-full rounded-lg border border-slate-800 object-contain bg-white"
                />
              )}
            </div>

            {/* AFTER: Verified Structured Representation */}
            <div className="rounded-xl border border-emerald-500/30 bg-slate-950 p-4">
              <h4 className="flex items-center gap-2 text-sm font-bold text-emerald-300">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                AFTER — EchoSTEM Verified Representation ({result.element.type})
              </h4>

              <div className="mt-3 rounded-lg bg-slate-900 p-3 text-xs text-slate-200 border border-slate-800">
                <p className="font-semibold text-cyan-300 flex items-center gap-1.5">
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  Deterministic Verification Gate Summary
                </p>
                <pre className="mt-2 overflow-auto font-mono text-[11px] text-emerald-200">
                  {JSON.stringify(result.element.validation, null, 2)}
                </pre>
              </div>

              <details className="mt-3 rounded-lg border border-slate-800 bg-black/50 p-3 text-xs">
                <summary className="cursor-pointer font-semibold text-slate-300">
                  Inspect Compiled Bilingual JSON Schema
                </summary>
                <pre className="mt-2 max-h-64 overflow-auto font-mono text-[11px] text-slate-300">
                  {JSON.stringify(result.element, null, 2)}
                </pre>
              </details>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
