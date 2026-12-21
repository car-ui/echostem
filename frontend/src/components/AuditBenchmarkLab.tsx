import React, { useEffect, useState } from 'react';
import { auditPdfFile, fetchBenchmarks, submitBenchmarkRun } from '../api/client';
import { speechEngine } from '../audio/speechEngine';
import type { BenchmarkAggregate, ChapterPack, LanguageCode, PdfAuditReport } from '../types/stem';
import { localizeCatalogue } from '../utils/format';

interface Props {
  packs: ChapterPack[];
  language: LanguageCode;
  onAnnounce: (msg: string) => void;
}

const Bar: React.FC<{ pct: number; bad?: boolean; label: string }> = ({ pct, bad, label }) => (
  <div className={`bar${bad ? ' bad' : ''}`} role="img" aria-label={`${label}: ${pct}%`}>
    <span style={{ width: `${Math.max(2, pct)}%` }} />
  </div>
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

  const hi = language === 'hi';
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
      setAuditError(err instanceof Error ? err.message : hi ? 'ऑडिट विफल रहा' : 'Audit failed');
    } finally {
      setAuditing(false);
    }
  };

  const finish = async () => {
    if (!pack || pack.quiz_questions.length === 0) return;
    const qs = pack.quiz_questions;
    const secs = Math.max(1, +((Date.now() - startMs) / 1000).toFixed(1));
    const correct = qs.reduce((a, q) => a + (answers[q.id] === q.correct_option_id ? 1 : 0), 0);
    setSaving(true);
    try {
      await submitBenchmarkRun({
        participant_code: code.trim() || 'P-Anon',
        pack_id: pack.id,
        mode,
        language,
        total_questions: qs.length,
        correct_answers: correct,
        total_time_sec: secs,
        cognitive_load_rating: load,
      });
      setActive(false);
      await refresh();
      onAnnounce(
        hi
          ? `दर्ज किया गया: ${qs.length} में से ${correct} सही, ${secs} सेकंड में।`
          : `Recorded: ${correct} of ${qs.length} correct in ${secs} seconds.`
      );
    } finally {
      setSaving(false);
    }
  };

  const hasBoth = agg && agg.control_runs > 0 && agg.echostem_runs > 0;
  const quizPacks = packs.filter((p) => p.quiz_questions.length > 0);

  return (
    <div className="stack" style={{ maxWidth: '62rem' }}>
      <header>
        <p className="eyebrow">{hi ? 'प्रमाण' : 'Evidence'}</p>
        <h2 style={{ fontSize: '1.75rem' }}>
          {hi ? 'छात्र के लिए क्या बदलता है' : 'What changes for a learner'}
        </h2>
        <p style={{ marginTop: '.4rem', maxWidth: '44rem' }}>
          {hi
            ? 'दो तरह के प्रमाण: आज की पाठ्यपुस्तक PDF कितनी अगम्य हैं, और EchoSTEM के साथ बनाम बिना एक ही प्रश्न हल करने की समयबद्ध तुलना।'
            : 'Two kinds of evidence: how inaccessible real textbook PDFs are today, and a timed comparison of answering the same questions with and without EchoSTEM.'}
        </p>
      </header>

      <section className="card stack" aria-labelledby="audit-h">
        <h3 id="audit-h" style={{ fontSize: '1.2rem' }}>
          {hi ? '1. PDF दृश्य सुगम्यता ट्राइएज (Triage)' : '1. PDF Visual Accessibility Triage'}
        </h3>
        <p className="meta">
          {hi
            ? 'एक NCERT अध्याय PDF अपलोड करें। हम बिना /Alt टैग वाले चित्र और संभावित गणित-पठन विसंगतियाँ गिनते हैं (यह स्क्रीन-रीडर प्रॉक्सी जाँच है)।'
            : 'Upload an NCERT chapter PDF. Counts untagged figures and math-pattern anomalies as a triage proxy before per-page compilation.'}
        </p>
        <form className="row" onSubmit={runAudit}>
          <input type="file" accept=".pdf" aria-label={hi ? 'NCERT अध्याय PDF' : 'NCERT chapter PDF'} onChange={(e) => setPdf(e.target.files?.[0] || null)} />
          <button type="submit" className="btn btn-primary" disabled={!pdf || auditing}>
            {auditing ? (hi ? 'जाँच हो रही है…' : 'Auditing…') : hi ? 'PDF ऑडिट करें' : 'Audit this PDF'}
          </button>
        </form>
        {auditError && <p role="alert" className="note note-danger">{auditError}</p>}
        {report && (
          <div className="stack">
            <p className="note">{report.summary}</p>
            <div className="grid-3">
              <div className="stat"><div className="meta">{hi ? 'पृष्ठ' : 'Pages'}</div><div className="big">{report.total_pages}</div></div>
              <div className="stat"><div className="meta">{hi ? 'बिना विवरण वाले चित्र' : 'Figures without a description'}</div><div className="big">{report.total_images_detected}</div></div>
              <div className="stat"><div className="meta">{hi ? 'PDF /Alt टैग मिले' : 'PDF /Alt tags detected'}</div><div className="big">{report.tagged_alt_text_count}</div></div>
            </div>
            <p className="meta" style={{ fontSize: '.83rem' }}>
              {hi
                ? 'स्क्रीन-रीडर परीक्षण पूर्ण: नहीं · दृश्य सटीकता समीक्षा: लंबित (यह केवल अनुमानित ट्राइएज स्कैन है)'
                : 'Screen-reader testing completed: No · Source correctness reviewed: Pending (heuristic triage scan only)'}
            </p>
          </div>
        )}

        <div className="table-wrap">
          <table className="data">
            <caption className="sr-only">{hi ? 'शामिल अध्यायों का स्क्रीन-रीडर कवरेज' : 'Screen-reader coverage of the bundled chapters'}</caption>
            <thead>
              <tr>
                <th>{hi ? 'शामिल अध्याय' : 'Bundled chapter'}</th>
                <th>{hi ? 'आज स्क्रीन रीडर' : 'Screen reader today'}</th>
                <th>{hi ? 'EchoSTEM के साथ' : 'With EchoSTEM'}</th>
              </tr>
            </thead>
            <tbody>
              {packs.map((p) => (
                <tr key={p.id}>
                  <td>
                    <strong>{p.title[language].split(' — ')[0]}</strong>
                    <div className="meta">{localizeCatalogue(p.grade, language)} · {p.baseline.total_visual_elements} {hi ? 'दृश्य' : 'visuals'}</div>
                  </td>
                  <td><Bar pct={p.baseline.before_coverage_pct} bad label={hi ? 'आज स्क्रीन रीडर' : 'Screen reader today'} /><span className="meta">{p.baseline.before_coverage_pct}%</span></td>
                  <td><Bar pct={p.baseline.after_coverage_pct} label={hi ? 'EchoSTEM के साथ' : 'With EchoSTEM'} /><span className="meta">{p.baseline.after_coverage_pct}%</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="meta" style={{ fontSize: '.82rem' }}>
          {hi
            ? 'शामिल अध्याय इस प्रोटोटाइप के लिए संकलित और जाँचे गए हैं। उनके “आज” के आँकड़े मूल PDF पृष्ठों के टेक्स्ट-लेयर निष्कर्षण पर आधारित हैं (NVDA/TalkBack परीक्षण लंबित)।'
            : 'Bundled chapters were authored and checked for this prototype. Their “today” baseline strings reflect raw untagged PDF text extraction (live NVDA/TalkBack testing pending).'}
        </p>
      </section>

      <section className="card stack" aria-labelledby="trial-h">
        <div className="row-between">
          <div>
            <h3 id="trial-h" style={{ fontSize: '1.2rem' }}>
              {hi ? '2. प्रोटोटाइप कार्य तुलना (प्रारंभिक)' : '2. Formative Task Comparison (Uncontrolled Prototype)'}
            </h3>
            <p className="meta" style={{ marginTop: '.2rem' }}>
              {hi
                ? 'प्रोटोटाइप परीक्षण हेतु; अंतिम प्रभाव दावों के लिए दृष्टिबाधित छात्रों के साथ वास्तविक उपयोगिता अध्ययन आवश्यक है।'
                : 'For structured prototype testing; real learner trials with blind/low-vision students are required before claiming comprehension impact.'}
            </p>
          </div>
          <a className="btn btn-sm" href="/api/audit/benchmarks/export.csv">
            {hi ? 'परिणाम डाउनलोड करें (CSV)' : 'Download results (CSV)'}
          </a>
        </div>

        {agg && (
          hasBoth ? (
            <div className="grid-3">
              <div className="stat"><div className="meta">{hi ? 'सटीकता' : 'Accuracy'}</div><div className="big">{agg.control_avg_accuracy_pct}% → {agg.echostem_avg_accuracy_pct}%</div><div className="meta">{agg.accuracy_gain_pct >= 0 ? '+' : ''}{agg.accuracy_gain_pct} {hi ? 'अंक' : 'points'}</div></div>
              <div className="stat"><div className="meta">{hi ? 'हल करने का समय' : 'Time to finish'}</div><div className="big">{agg.control_avg_time_sec}s → {agg.echostem_avg_time_sec}s</div><div className="meta">{agg.time_reduction_pct}% {hi ? 'तेज़' : 'faster'}</div></div>
              <div className="stat"><div className="meta">{hi ? 'मानसिक प्रयास (1 आसान – 5 कठिन)' : 'Effort (1 easy – 5 hard)'}</div><div className="big">{agg.control_avg_cognitive_load} → {agg.echostem_avg_cognitive_load}</div><div className="meta">{agg.total_runs} {hi ? 'परीक्षण' : 'trials'}</div></div>
            </div>
          ) : (
            <p className="note">
              {hi
                ? `तुलना देखने के लिए दोनों स्थितियों में कम से कम एक परीक्षण चलाएँ। अब तक: बिना EchoSTEM ${agg.control_runs}, साथ ${agg.echostem_runs}।`
                : `Run at least one trial in each condition to see the comparison. So far: ${agg.control_runs} without EchoSTEM, ${agg.echostem_runs} with.`}
            </p>
          )
        )}

        {!active ? (
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <label className="field">
              {hi ? 'परीक्षक कोड (नाम नहीं)' : 'Tester code (no names)'}
              <input type="text" value={code} onChange={(e) => setCode(e.target.value)} />
            </label>
            <label className="field">
              {hi ? 'अध्याय' : 'Chapter'}
              <select value={packId} onChange={(e) => setPackId(e.target.value)}>
                {quizPacks.map((p) => (
                  <option key={p.id} value={p.id}>
                    {localizeCatalogue(p.chapter_number, language)}: {p.title[language].split(' — ')[0]}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              {hi ? 'स्थिति' : 'Condition'}
              <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
                <option value="control_static_alt">{hi ? 'बिना: केवल सामान्य ऑल्ट-टेक्स्ट' : 'Without: plain alt-text only'}</option>
                <option value="echostem_spatial">{hi ? 'साथ: EchoSTEM' : 'With: EchoSTEM'}</option>
              </select>
            </label>
            <button type="button" className="btn btn-primary" onClick={() => { setAnswers({}); setStartMs(Date.now()); setActive(true); }}>
              {hi ? 'समयबद्ध परीक्षण शुरू करें' : 'Start timed trial'}
            </button>
          </div>
        ) : (
          pack && (
            <div className="stack">
              <div className="row-between">
                <p className="note" style={{ flex: 1 }}>
                  {mode === 'control_static_alt'
                    ? hi ? 'बिना EchoSTEM: केवल सामान्य ऑल्ट-टेक्स्ट सुनें।' : 'Without EchoSTEM: listen to the plain alt-text only.'
                    : hi ? 'EchoSTEM के साथ: अन्वेषक और ट्यूटर का उपयोग करें, फिर उत्तर दें।' : 'With EchoSTEM: use the explorer and tutor, then answer.'}
                </p>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    speechEngine.speak(
                      pack.elements
                        .map((el) => (mode === 'control_static_alt' ? el.static_alt_text[language] : 'summary' in el ? el.summary[language] : el.trend_summary[language]))
                        .join(' '),
                      language,
                      0.5
                    )
                  }
                >
                  {mode === 'control_static_alt'
                    ? hi ? 'ऑल्ट-टेक्स्ट सुनें' : 'Hear the alt-text'
                    : hi ? 'सारांश सुनें' : 'Hear the summary'}
                </button>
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
                <label className="field" style={{ minWidth: '16rem' }}>
                  {hi ? `इसमें कितना प्रयास लगा? ${load} / 5` : `How much effort was that? ${load} / 5`}
                  <input type="range" min={1} max={5} value={load} onChange={(e) => setLoad(Number(e.target.value))} />
                </label>
                <div className="row">
                  <span className="meta" style={{ fontSize: '.84rem' }}>
                    {Object.keys(answers).length}/{pack.quiz_questions.length}{' '}
                    {hi ? 'उत्तरित' : 'answered'}
                  </span>
                  <button type="button" className="btn" onClick={() => setActive(false)}>{hi ? 'रद्द करें' : 'Cancel'}</button>
                  <button type="button" className="btn btn-primary" disabled={saving} onClick={finish}>
                    {saving ? (hi ? 'सहेज रहे हैं…' : 'Saving…') : hi ? 'परीक्षण जमा करें' : 'Submit trial'}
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
