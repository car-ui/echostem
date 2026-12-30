import React, { useEffect, useRef, useState } from 'react';
import { askSocraticTutor } from '../api/client';
import { speechEngine } from '../audio/speechEngine';
import { t } from '../i18n';
import type { CircuitState, LanguageCode, StemElement, TutorTurn } from '../types/stem';

interface Props {
  packId?: string;
  element: StemElement;
  focusedNodeId: string;
  focusedLabel: string;
  language: LanguageCode;
  circuitState?: CircuitState;
  onAnnounce: (msg: string) => void;
}

export const SocraticTutorPanel: React.FC<Props> = ({ packId, element, focusedNodeId, focusedLabel, language, circuitState, onAnnounce }) => {
  const [question, setQuestion] = useState('');
  const [turns, setTurns] = useState<(TutorTurn & { id: string })[]>([]);
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [facts, setFacts] = useState<string[]>([]);
  const [fallbackUsed, setFallbackUsed] = useState(false);
  const [mode, setMode] = useState<'socratic' | 'direct'>('socratic');
  const [error, setError] = useState<string | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const reqSeqRef = useRef(0);

  const elRev = element.type === 'diagram_graph' ? (element.revision ?? 1) : 1;
  const ctxKey = `${element.id}|v${elRev}|${language}|${focusedNodeId}|${JSON.stringify(circuitState ?? null)}`;

  useEffect(() => {
    reqSeqRef.current++;
    speechEngine.stop();
    setTurns([]);
    setFacts([]);
    setLoading(false);
  }, [ctxKey]);

  const hi = language === 'hi';
  const prompts =
    element.type === 'plot_series'
      ? hi ? ['इस ग्राफ का आकार समझाओ।', 'इस बिंदु का क्या महत्व है?', 'सरल शब्दों में समझाओ।'] : ['Describe the shape of this graph.', 'Why does this point matter?', 'Explain in simpler words.']
      : element.type === 'equation_tree'
      ? hi ? ['इस पद का क्या अर्थ है?', 'यह पद बढ़ने पर क्या होगा?', 'सरल शब्दों में समझाओ।'] : ['What does this term mean?', 'What happens if this term gets bigger?', 'Explain in simpler words.']
      : hi ? ['इस भाग का काम क्या है?', 'अगर इसे हटा दें तो क्या होगा?', 'सरल शब्दों में समझाओ।'] : ['What does this part do?', 'What happens if it is removed?', 'Explain in simpler words.'];

  const ask = async (raw: string) => {
    const q = raw.trim();
    if (!q || loading) return;
    const reqId = ++reqSeqRef.current;
    speechEngine.stop();
    setError(null);
    setLoading(true);
    const userTurn = { id: `u-${Date.now()}`, role: 'user' as const, text: q };
    const next = [...turns, userTurn];
    setTurns(next);
    setQuestion('');
    try {
      let missedConcepts: string[] = [];
      try {
        const rawMissed = localStorage.getItem('echostem-missed-ideas');
        if (rawMissed) missedConcepts = JSON.parse(rawMissed);
      } catch {
        missedConcepts = [];
      }
      const r = await askSocraticTutor({
        packId,
        element,
        focusedNodeId,
        language,
        question: q,
        mode,
        history: turns.slice(-4).map(({ role, text }) => ({ role, text })),
        missedConcepts,
        circuitState,
      });
      if (reqSeqRef.current !== reqId) return; // Discard stale in-flight response from older context/revision
      setTurns([...next, { id: `a-${Date.now()}`, role: 'assistant', text: r.spoken_text }]);
      setFacts(r.grounded_facts_used);
      setFallbackUsed(Boolean(r.fallback_used));
      onAnnounce(r.spoken_text);
      speechEngine.speak(r.spoken_text, language, 0.5);
    } catch (e) {
      if (reqSeqRef.current !== reqId) return;
      setError(e instanceof Error ? e.message : 'Tutor unavailable.');
    } finally {
      if (reqSeqRef.current === reqId) setLoading(false);
    }
  };

  const toggleMic = () => {
    if (listening) { stopRef.current?.(); setListening(false); return; }
    setError(null);
    setListening(true);
    onAnnounce(t(language, 'listening'));
    stopRef.current = speechEngine.listenOnce(
      language,
      (tr) => {
        setListening(false);
        setQuestion(tr);
        onAnnounce(
          hi
            ? `सुना गया: ${tr}। भेजने के लिए पूछें दबाएँ।`
            : `Captured: ${tr}. Edit if needed and press Ask to send.`
        );
      },
      (m) => { setListening(false); setError(m); },
      () => setListening(false)
    );
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      if (['INPUT', 'TEXTAREA', 'BUTTON', 'SELECT', 'SUMMARY', 'DETAILS', 'A'].includes(tag || '')) return;
      if (el?.getAttribute('role') === 'button') return;
      if (document.documentElement.dataset.shortcuts === 'off') return;
      if (e.code === 'Space' && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); toggleMic(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <section className="card stack" aria-labelledby="tutor-h">
      <div className="row-between" style={{ alignItems: 'flex-start', gap: '.75rem', flexWrap: 'wrap' }}>
        <div>
          <h2 id="tutor-h" style={{ fontSize: '1.25rem' }}>{t(language, 'tutorTitle')}</h2>
          <p className="meta">{t(language, 'tutorScope')} <strong>{focusedLabel}</strong></p>
        </div>
        <div className="seg" role="group" aria-label={hi ? 'उत्तर शैली' : 'Answer style'}>
          <button type="button" aria-pressed={mode === 'socratic'} onClick={() => setMode('socratic')}>
            {hi ? 'गाइडेड' : 'Socratic'}
          </button>
          <button type="button" aria-pressed={mode === 'direct'} onClick={() => setMode('direct')}>
            {hi ? 'सीधा उत्तर' : 'Just tell me'}
          </button>
        </div>
      </div>

      {fallbackUsed && (
        <p className="note note-warn" role="status">
          {hi
            ? 'लाइव AI ट्यूटर उपलब्ध नहीं था — इस चित्र के लिए सहेजे गए तथ्यों पर आधारित उत्तर दिखाया गया है।'
            : 'Live AI tutor was unavailable — showing an answer using only the facts saved for this figure.'}
        </p>
      )}

      <div className="chips">
        {prompts.map((p) => <button key={p} type="button" className="chip" onClick={() => ask(p)}>{p}</button>)}
      </div>

      {turns.length > 0 && (
        <div className="stack" aria-live="polite">
          {turns.map((m) => (
            <div key={m.id} className={`msg ${m.role === 'user' ? 'user' : 'bot'}`}>
              <div className="who">{m.role === 'user' ? (hi ? 'आप' : 'You') : (hi ? 'ट्यूटर' : 'Tutor')}</div>
              <p>{m.text}</p>
              {m.role === 'assistant' && (
                <button type="button" className="btn btn-sm btn-quiet" style={{ padding: 0, marginTop: '.25rem' }} onClick={() => speechEngine.speak(m.text, language, 0.5)}>{t(language, 'replay')}</button>
              )}
            </div>
          ))}
        </div>
      )}

      {error && <p role="alert" className="note note-danger">{error}</p>}

      <form className="row" onSubmit={(e) => { e.preventDefault(); ask(question); }}>
        <button type="button" className={`btn${listening ? ' btn-primary' : ''}`} aria-pressed={listening} onClick={toggleMic}>
          {listening ? t(language, 'listening') : t(language, 'speak')}
        </button>
        <label className="sr-only" htmlFor="q">{t(language, 'tutorTitle')}</label>
        <input id="q" type="text" style={{ flex: 1, minWidth: '14rem' }} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder={t(language, 'placeholder')} />
        <button type="submit" className="btn btn-primary" disabled={loading || !question.trim()}>{loading ? t(language, 'thinking') : t(language, 'ask')}</button>
      </form>

      {facts.length > 0 && (
        <details>
          <summary>{t(language, 'grounding')} ({facts.length})</summary>
          <ul style={{ margin: '.5rem 0 0 1.1rem', fontSize: '.88rem', color: 'var(--muted)' }}>{facts.map((f, i) => <li key={i}>{f}</li>)}</ul>
        </details>
      )}
    </section>
  );
};
