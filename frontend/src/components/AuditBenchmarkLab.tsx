import React, { useEffect, useState } from 'react';
import { auditPdfFile, fetchBenchmarks, submitBenchmarkRun } from '../api/client';
import { speechEngine } from '../audio/speechEngine';
import type { BenchmarkAggregate, ChapterPack, LanguageCode, PdfAuditReport } from '../types/stem';
import { localizeCatalogue } from '../utils/format';

interface Props {
  packs: ChapterPack[];
  language: LanguageCode;
  adminToken?: string;
  onOpenExplorer?: (packId: string) => void;
  onAnnounce: (msg: string) => void;
}

const TRIAL_STORAGE_KEY = 'echostem_active_trial';

function makeRandomCode(): string {
  return `L-${Math.floor(1000 + Math.random() * 9000)}`;
}

const Bar: React.FC<{ pct: number; bad?: boolean; label: string }> = ({ pct, bad, label }) => (
  <div className={`bar${bad ? ' bad' : ''}`} role="img" aria-label={`${label}: ${pct}%`}>
    <span style={{ width: `${Math.max(2, pct)}%` }} />
  </div>
);

export const AuditBenchmarkLab: React.FC<Props> = ({ packs, language, adminToken, onOpenExplorer, onAnnounce }) => {
  const savedTrial = (() => {
    try {
      const raw = window.sessionStorage.getItem(TRIAL_STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  })();

  const [pdf, setPdf] = useState<File | null>(null);
  const [auditing, setAuditing] = useState(false);
  const [report, setReport] = useState<PdfAuditReport | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);

  const [packId, setPackId] = useState<string>(savedTrial?.packId || packs[0]?.id || '');
  const [mode, setMode] = useState<'control_static_alt' | 'echostem_spatial'>(savedTrial?.mode || 'control_static_alt');
  const [questionSet, setQuestionSet] = useState<'A' | 'B' | 'all'>(savedTrial?.questionSet || 'A');
  const [code, setCode] = useState<string>(savedTrial?.code || makeRandomCode);
  const [active, setActive] = useState<boolean>(Boolean(savedTrial?.active));
  const [startMs, setStartMs] = useState<number>(savedTrial?.startMs || 0);
  const [answers, setAnswers] = useState<Record<string, string>>(savedTrial?.answers || {});
  const [load, setLoad] = useState<number>(savedTrial?.load || 3);
  const [saving, setSaving] = useState(false);
  const [trialError, setTrialError] = useState<string | null>(null);
  const [agg, setAgg] = useState<BenchmarkAggregate | null>(null);

  useEffect(() => {
    try {
      if (active) {
        window.sessionStorage.setItem(
          TRIAL_STORAGE_KEY,
          JSON.stringify({ active, startMs, answers, packId, mode, questionSet, code, load })
        );
      } else {
        window.sessionStorage.removeItem(TRIAL_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, [active, startMs, answers, packId, mode, questionSet, code, load]);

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

  const activeQuestions = (() => {
    if (!pack) return [];
    const qs = pack.quiz_questions;
    if (questionSet === 'all' || qs.length < 4) return qs;
    const half = Math.ceil(qs.length / 2);
    return questionSet === 'A' ? qs.slice(0, half) : qs.slice(half);
  })();

  const finish = async () => {
    if (!pack || activeQuestions.length === 0) return;
    const qs = activeQuestions;
    const secs = Math.max(1, +((Date.now() - startMs) / 1000).toFixed(1));
    const skipped = qs.reduce((a, q) => a + (answers[q.id] === '__idk__' ? 1 : 0), 0);
    const correct = qs.reduce((a, q) => a + (answers[q.id] === q.correct_option_id ? 1 : 0), 0);
    setSaving(true);
    setTrialError(null);
    try {
      await submitBenchmarkRun({
        participant_code: code.trim() || makeRandomCode(),
        pack_id: pack.id,
        mode,
        language,
        total_questions: qs.length,
        correct_answers: correct,
        skipped_answers: skipped,
        question_set: questionSet,
        total_time_sec: secs,
        cognitive_load_rating: load,
      }, adminToken);
      setActive(false);
      await refresh();
      onAnnounce(
        hi
          ? `दर्ज किया गया: ${qs.length} में से ${correct} सही (${skipped} छोड़े गए), ${secs} सेकंड में।`
          : `Recorded: ${correct} of ${qs.length} correct (${skipped} skipped) in ${secs} seconds.`
      );
    } catch (err) {
      const msg = err instanceof Error
        ? err.message
        : (hi ? 'परीक्षण सहेजा नहीं जा सका। कृपया शिक्षक टोकन जाँचें।' : 'Could not save trial. Check the educator token in Display & Audio.');
      setTrialError(msg);
      onAnnounce(msg);
      speechEngine.speak(msg, language, 0.5);
    } finally {
      setSaving(false);
    }
  };

  const hasBoth = agg && agg.control_runs > 0 && agg.echostem_runs > 0;
  const quizPacks = packs.filter((p) => p.quiz_questions.length > 0);

  return (
    <div className="stack">
      <header>
        <p className="eyebrow">{hi ? 'प्रमाण' : 'Evidence'}</p>
        <h1 style={{ fontSize: '1.75rem' }}>
          {hi ? 'छात्र के लिए क्या बदलता है' : 'What changes for a learner'}
        </h1>
        <p style={{ marginTop: '.4rem', maxWidth: '44rem' }}>
          {hi
            ? 'दो तरह के प्रमाण: आज की पाठ्यपुस्तक PDF कितनी अगम्य हैं, और EchoSTEM के साथ बनाम बिना एक ही प्रश्न हल करने की समयबद्ध तुलना।'
            : 'Two kinds of evidence: how inaccessible real textbook PDFs are today, and a timed comparison of answering the same questions with and without EchoSTEM.'}
        </p>
      </header>

      <section className="card stack" aria-labelledby="audit-h">
        <h2 id="audit-h" style={{ fontSize: '1.2rem' }}>
          {hi ? '1. PDF दृश्य सुगम्यता ट्राइएज (Triage)' : '1. PDF Visual Accessibility Triage'}
        </h2>
        <p className="meta">
          {hi
            ? 'एक NCERT अध्याय PDF अपलोड करें। हम बिना /Alt टैग वाले चित्र और संभावित गणित-पठन विसंगतियाँ गिनते हैं (यह स्क्रीन-रीडर प्रॉक्सी जाँच है)।'
            : 'Upload an NCERT chapter PDF. Counts untagged figures and math-pattern anomalies as a triage proxy before per-page compilation.'}
        </p>
        <form className="dropzone row" style={{ justifyContent: 'space-between', alignItems: 'center' }} onSubmit={runAudit}>
          <div className="row" style={{ gap: '.6rem' }}>
            <label className="btn btn-sm file-btn" style={{ cursor: 'pointer' }}>
              {hi ? 'PDF चुनें' : 'Choose PDF'}
              <input type="file" accept=".pdf" className="sr-only" aria-label={hi ? 'NCERT अध्याय PDF' : 'NCERT chapter PDF'} onChange={(e) => setPdf(e.target.files?.[0] || null)} />
            </label>
            {pdf ? (
              <span className="file-pill">{pdf.name} · {Math.max(1, Math.round(pdf.size / 1024))} KB</span>
            ) : (
              <span className="meta" style={{ fontSize: '.84rem' }}>{hi ? 'कोई PDF नहीं चुनी गई' : 'No PDF selected'}</span>
            )}
          </div>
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

        <div className="table-wrap" tabIndex={0} role="region" aria-label={hi ? 'अध्याय आधारभूत तालिका' : 'Bundled chapter baseline table'}>
          <table className="data">
            <caption className="sr-only">{hi ? 'शामिल अध्यायों का स्क्रीन-रीडर कवरेज' : 'Screen-reader coverage of the bundled chapters'}</caption>
            <thead>
              <tr>
                <th>{hi ? 'शामिल अध्याय' : 'Bundled chapter'}</th>
                <th>{hi ? 'आज स्क्रीन रीडर' : 'Screen reader today'}</th>
                <th>{hi ? 'शामिल प्रोटोटाइप' : 'Bundled prototype'}</th>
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
                  <td>
                    <span className="meta">
                      {p.baseline.accessible_after}/{p.baseline.total_visual_elements}{' '}
                      {hi ? 'तैयार दृश्य (मापा हुआ स्क्रीन-रीडर लाभ नहीं)' : 'authored visuals (not measured access)'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="meta" style={{ fontSize: '.82rem' }}>
          {hi
            ? 'शामिल अध्याय इस प्रोटोटाइप के लिए टीम द्वारा तैयार किए गए हैं (शिक्षक समीक्षा लंबित)। उनके “आज” के आँकड़े मूल PDF पृष्ठों के टेक्स्ट-लेयर निष्कर्षण पर आधारित हैं (NVDA/TalkBack परीक्षण लंबित)।'
            : 'Bundled chapters were authored by the team (teacher review pending). Their “today” baseline strings reflect raw untagged PDF text extraction (live NVDA/TalkBack testing pending).'}
        </p>
      </section>

      <section className="card stack" aria-labelledby="trial-h">
        <div className="row-between">
          <div>
            <h2 id="trial-h" style={{ fontSize: '1.2rem' }}>
              {hi ? '2. प्रोटोटाइप कार्य तुलना (प्रारंभिक)' : '2. Formative Task Comparison (Uncontrolled Prototype)'}
            </h2>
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
              <input
                type="text"
                value={code}
                onChange={(e) => {
                  const val = e.target.value;
                  setCode(val);
                  // Auto-counterbalance initial condition by last character parity (#23)
                  const last = val.trim().slice(-1);
                  if (last) {
                    setMode(last.charCodeAt(0) % 2 === 0 ? 'echostem_spatial' : 'control_static_alt');
                  }
                }}
              />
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
            <label className="field">
              {hi ? 'प्रश्न सेट' : 'Question set'}
              <select value={questionSet} onChange={(e) => setQuestionSet(e.target.value as typeof questionSet)}>
                <option value="A">{hi ? 'सेट A (प्रथम भाग)' : 'Set A (matched)'}</option>
                <option value="B">{hi ? 'सेट B (द्वितीय भाग)' : 'Set B (matched)'}</option>
                <option value="all">{hi ? 'सभी प्रश्न' : 'All questions'}</option>
              </select>
            </label>
            <button type="button" className="btn btn-primary" onClick={() => { setTrialError(null); setAnswers({}); setStartMs(Date.now()); setActive(true); }}>
              {hi ? 'समयबद्ध परीक्षण शुरू करें' : 'Start timed trial'}
            </button>
            {!adminToken && (
              <p className="note note-warn" role="status" style={{ width: '100%' }}>
                {hi
                  ? 'ध्यान दें: परीक्षण सहेजने के लिए ऊपर "Display & Audio → शिक्षक टोकन" में एडमिन टोकन डालना आवश्यक है।'
                  : 'Note: Enter the educator token under Display & Audio before starting so your trial can be saved.'}
              </p>
            )}
          </div>
        ) : (
          pack && (
            <div className="stack">
              <div className="row-between" style={{ flexWrap: 'wrap', gap: '.5rem' }}>
                <p className="note" style={{ flex: 1 }}>
                  {mode === 'control_static_alt'
                    ? hi ? 'बिना EchoSTEM: केवल सामान्य ऑल्ट-टेक्स्ट सुनें।' : 'Without EchoSTEM: listen to the plain alt-text only.'
                    : hi ? 'EchoSTEM के साथ: अन्वेषक खोलें (टाइमर चलता रहेगा), फिर लौटकर उत्तर दें।' : 'With EchoSTEM: open the Explorer (timer stays running), then return to answer.'}
                </p>
                <div className="row">
                  {mode === 'echostem_spatial' && onOpenExplorer && (
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => onOpenExplorer(pack.id)}>
                      {hi ? 'अन्वेषक में खोलें →' : 'Open in Explorer →'}
                    </button>
                  )}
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
              </div>
              {activeQuestions.map((q, i) => (
                <fieldset key={q.id} className="q">
                  <legend>{i + 1}. {q.prompt[language]}</legend>
                  {q.options.map((o) => (
                    <label key={o.id} className="opt">
                      <input type="radio" name={q.id} checked={answers[q.id] === o.id} onChange={() => setAnswers((a) => ({ ...a, [q.id]: o.id }))} />
                      <span>{o.text[language]}</span>
                    </label>
                  ))}
                  <label className="opt">
                    <input type="radio" name={q.id} checked={answers[q.id] === '__idk__'} onChange={() => setAnswers((a) => ({ ...a, [q.id]: '__idk__' }))} />
                    <span>{hi ? 'मुझे नहीं पता / छोड़ें' : "I don't know / Skip"}</span>
                  </label>
                </fieldset>
              ))}
              {trialError && (
                <p role="alert" className="note note-danger">
                  {trialError}
                </p>
              )}
              <div className="row-between">
                <label className="field" style={{ minWidth: '16rem' }}>
                  {hi ? `इसमें कितना प्रयास लगा? ${load} / 5` : `How much effort was that? ${load} / 5`}
                  <input type="range" min={1} max={5} value={load} onChange={(e) => setLoad(Number(e.target.value))} />
                </label>
                <div className="row">
                  <span className="meta" style={{ fontSize: '.84rem' }}>
                    {Object.keys(answers).length}/{activeQuestions.length}{' '}
                    {hi ? 'चयनित' : 'selected'}
                  </span>
                  <button type="button" className="btn" onClick={() => setActive(false)}>{hi ? 'रद्द करें' : 'Cancel'}</button>
                  <button type="button" className="btn btn-primary" disabled={saving || Object.keys(answers).length < activeQuestions.length} onClick={finish}>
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
