import React, { useEffect, useState } from 'react';
import { auditPdfFile, fetchBenchmarks, submitBenchmarkRun } from '../api/client';
import { speechEngine } from '../audio/speechEngine';
import type { BenchmarkAggregate, ChapterPack, LanguageCode, PdfAuditReport } from '../types/stem';

interface Props {
  packs: ChapterPack[];
  language: LanguageCode;
  onAnnounce: (msg: string) => void;
}

const Bar: React.FC<{ pct: number; bad?: boolean; label: string }> = ({ pct, bad, label }) => (
  <div className={`bar${bad ? ' bad' : ''}`} role="img" aria-label={`${label}: ${pct}%`}><span style={{ width: `${Math.max(2, pct)}%` }} /></div>
);

export const AuditBenchmarkLab: React.FC<Props> = ({ packs, language, onAnnounce }) => {
  const [pdf, setPdf] = useState<File | null>(null);
  const [auditing, setAuditing] = useState(false);
  const [report, setReport] = useState<PdfAuditReport | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);

  const [packId, setPackId] = useState(packs[0]?.id || '');
  const [mode, setMode] = useState<'control_static_alt' | 'echostem_spatial'>('control_static_alt');
  const [code, setCode] = useState('Tester-01');
  const [active, setActive] = useState(false);
  const [startMs, setStartMs] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [load, setLoad] = useState(3);
  const [saving, setSaving] = useState(false);
  const [agg, setAgg] = useState<BenchmarkAggregate | null>(null);

  const pack = packs.find((p) => p.id === packId) || packs[0];
  const refresh = () => fetchBenchmarks().then(setAgg).catch(() => {});
  useEffect(() => { refresh(); }, []);
  useEffect(() => { if (!packId && packs[0]) setPackId(packs[0].id); }, [packs]);

  const runAudit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pdf) return;
    setAuditing(true);
    setAuditError(null);
    try {
      const r = await auditPdfFile(pdf);
      setReport(r);
      onAnnounce(r.summary);
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Audit failed');
    } finally {
      setAuditing(false);
    }
  };

  const finish = async () => {
    if (!pack) return;
    const qs = pack.quiz_questions;
    const secs = Math.max(1, +((Date.now() - startMs) / 1000).toFixed(1));
    const correct = qs.reduce((a, q) => a + (answers[q.id] === q.correct_option_id ? 1 : 0), 0);
    setSaving(true);
    try {
      await submitBenchmarkRun({ participant_code: code.trim() || 'P-Anon', pack_id: pack.id, mode, language, total_questions: qs.length, correct_answers: correct, total_time_sec: secs, cognitive_load_rating: load });
      setActive(false);
      await refresh();
      onAnnounce(`Recorded: ${correct} of ${qs.length} correct in ${secs} seconds.`);
    } finally {
      setSaving(false);
    }
  };

  const hasBoth = agg && agg.control_runs > 0 && agg.echostem_runs > 0;

  return (
    <div className="stack" style={{ maxWidth: '62rem' }}>
      <header>
        <p className="eyebrow">Evidence</p>
        <h2 style={{ fontSize: '1.75rem' }}>What changes for a learner</h2>
        <p style={{ marginTop: '.4rem', maxWidth: '44rem' }}>Two kinds of evidence: how inaccessible real textbook PDFs are today, and a timed comparison of answering the same questions with and without EchoSTEM.</p>
      </header>

      <section className="card stack" aria-labelledby="audit-h">
        <h3 id="audit-h" style={{ fontSize: '1.2rem' }}>1. How accessible is a textbook PDF today?</h3>
        <p className="meta">Upload an NCERT chapter. We count figures with no text description and equations a screen reader would garble.</p>
        <form className="row" onSubmit={runAudit}>
          <input type="file" accept=".pdf" aria-label="NCERT chapter PDF" onChange={(e) => setPdf(e.target.files?.[0] || null)} />
          <button type="submit" className="btn btn-primary" disabled={!pdf || auditing}>{auditing ? 'Auditing…' : 'Audit this PDF'}</button>
        </form>
        {auditError && <p role="alert" className="note note-danger">{auditError}</p>}
        {report && (
          <div className="stack">
            <p className="note">{report.summary}</p>
            <div className="grid-3">
              <div className="stat"><div className="meta">Pages</div><div className="big">{report.total_pages}</div></div>
              <div className="stat"><div className="meta">Figures without a description</div><div className="big">{report.total_images_detected}</div></div>
              <div className="stat"><div className="meta">Measured screen-reader coverage</div><div className="big">{report.before_visual_access_pct}%</div></div>
            </div>
          </div>
        )}

        <div className="table-wrap">
        <table className="data">
          <caption className="sr-only">Screen-reader coverage of the bundled chapters</caption>
          <thead><tr><th>Bundled chapter</th><th>Screen reader today</th><th>With EchoSTEM</th></tr></thead>
          <tbody>
            {packs.map((p) => (
              <tr key={p.id}>
                <td><strong>{p.title[language].split(' — ')[0]}</strong><div className="meta">{p.grade} · {p.baseline.total_visual_elements} visuals</div></td>
                <td><Bar pct={p.baseline.before_coverage_pct} bad label="Screen reader today" /><span className="meta">{p.baseline.before_coverage_pct}%</span></td>
                <td><Bar pct={p.baseline.after_coverage_pct} label="With EchoSTEM" /><span className="meta">{p.baseline.after_coverage_pct}%</span></td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        <p className="meta" style={{ fontSize: '.82rem' }}>Bundled chapters were compiled and checked by hand for this prototype. Their “today” figures come from a screen-reader pass over the original PDF pages.</p>
      </section>

      <section className="card stack" aria-labelledby="trial-h">
        <div className="row-between">
          <h3 id="trial-h" style={{ fontSize: '1.2rem' }}>2. Same questions, with and without EchoSTEM</h3>
          <a className="btn btn-sm" href="/api/audit/benchmarks/export.csv">Download results (CSV)</a>
        </div>

        {agg && (
          hasBoth ? (
            <div className="grid-3">
              <div className="stat"><div className="meta">Accuracy</div><div className="big">{agg.control_avg_accuracy_pct}% → {agg.echostem_avg_accuracy_pct}%</div><div className="meta">{agg.accuracy_gain_pct >= 0 ? '+' : ''}{agg.accuracy_gain_pct} points</div></div>
              <div className="stat"><div className="meta">Time to finish</div><div className="big">{agg.control_avg_time_sec}s → {agg.echostem_avg_time_sec}s</div><div className="meta">{agg.time_reduction_pct}% faster</div></div>
              <div className="stat"><div className="meta">Effort (1 easy – 5 hard)</div><div className="big">{agg.control_avg_cognitive_load} → {agg.echostem_avg_cognitive_load}</div><div className="meta">{agg.total_runs} trials</div></div>
            </div>
          ) : (
            <p className="note">Run at least one trial in each condition to see the comparison. So far: {agg.control_runs} without EchoSTEM, {agg.echostem_runs} with.</p>
          )
        )}

        {!active ? (
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <label className="field">Tester code (no names)<input type="text" value={code} onChange={(e) => setCode(e.target.value)} /></label>
            <label className="field">Chapter
              <select value={packId} onChange={(e) => setPackId(e.target.value)}>
                {packs.map((p) => <option key={p.id} value={p.id}>{p.chapter_number}: {p.title.en.split(' — ')[0]}</option>)}
              </select>
            </label>
            <label className="field">Condition
              <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
                <option value="control_static_alt">Without: plain alt-text only</option>
                <option value="echostem_spatial">With: EchoSTEM</option>
              </select>
            </label>
            <button type="button" className="btn btn-primary" onClick={() => { setAnswers({}); setStartMs(Date.now()); setActive(true); }}>Start timed trial</button>
          </div>
        ) : (
          pack && (
            <div className="stack">
              <div className="row-between">
                <p className="note" style={{ flex: 1 }}>{mode === 'control_static_alt' ? 'Without EchoSTEM: listen to the plain alt-text only.' : 'With EchoSTEM: use the explorer and tutor, then answer.'}</p>
                <button type="button" className="btn btn-sm" onClick={() => speechEngine.speak(pack.elements.map((el) => (mode === 'control_static_alt' ? el.static_alt_text[language] : 'summary' in el ? el.summary[language] : el.trend_summary[language])).join(' '), language, 0.5)}>Hear the {mode === 'control_static_alt' ? 'alt-text' : 'summary'}</button>
              </div>
              {pack.quiz_questions.map((q, i) => (
                <fieldset key={q.id} className="q">
                  <legend>{i + 1}. {q.prompt[language]}</legend>
                  {q.options.map((o) => (
                    <label key={o.id} className="opt">
                      <input type="radio" name={q.id} checked={answers[q.id] === o.id} onChange={() => setAnswers((a) => ({ ...a, [q.id]: o.id }))} />
                      <span>{o.text[language]}</span>
                    </label>
                  ))}
                </fieldset>
              ))}
              <div className="row-between">
                <label className="field" style={{ minWidth: '16rem' }}>How much effort was that? {load} / 5
                  <input type="range" min={1} max={5} value={load} onChange={(e) => setLoad(Number(e.target.value))} />
                </label>
                <div className="row">
                  <button type="button" className="btn" onClick={() => setActive(false)}>Cancel</button>
                  <button type="button" className="btn btn-primary" disabled={saving} onClick={finish}>{saving ? 'Saving…' : 'Submit trial'}</button>
                </div>
              </div>
            </div>
          )
        )}
      </section>
    </div>
  );
};
