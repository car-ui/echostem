import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, ShieldCheck, Sparkles, Volume2 } from 'lucide-react';
import { askSocraticTutor } from '../api/client';
import { speechEngine } from '../audio/speechEngine';
import type { LanguageCode, StemElement, TutorTurn } from '../types/stem';

interface SocraticTutorPanelProps {
  packId?: string;
  element: StemElement;
  focusedNodeId: string;
  focusedLabel: string;
  language: LanguageCode;
  onAnnounce: (msg: string) => void;
}

export const SocraticTutorPanel: React.FC<SocraticTutorPanelProps> = ({
  packId,
  element,
  focusedNodeId,
  focusedLabel,
  language,
  onAnnounce,
}) => {
  const [question, setQuestion] = useState('');
  const [turns, setTurns] = useState<TutorTurn[]>([]);
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [groundedFacts, setGroundedFacts] = useState<string[]>([]);
  const [providerBadge, setProviderBadge] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const stopListenRef = useRef<(() => void) | null>(null);

  const quickPrompts = (() => {
    const hi = language === 'hi';
    if (element.type === 'plot_series')
      return hi
        ? ['इस ग्राफ का आकार समझाओ।', 'इस बिंदु का क्या महत्व है?', 'ढाल से हमें क्या पता चलता है?']
        : ['Describe the shape of this graph.', 'Why is this point important?', 'What does the slope tell us?'];
    if (element.type === 'equation_tree')
      return hi
        ? ['इस पद का क्या अर्थ है?', 'यह पद बढ़ने पर क्या होगा?', 'इसे आसान उदाहरण से समझाओ।']
        : ['What does this term mean?', 'What happens if this term increases?', 'Explain this with a simple example.'];
    return hi
      ? ['इस भाग का मुख्य कार्य क्या है?', 'अगर इस भाग को हटा दें तो क्या होगा?', 'इसे आसान उदाहरण से समझाओ।']
      : ['What is the role of this focused part?', 'What happens if this part is removed?', 'Explain this simply with an analogy.'];
  })();

  const handleAsk = async (rawQ: string) => {
    const trimmed = rawQ.trim();
    if (!trimmed || loading) return;
    setErrorMsg(null);
    setLoading(true);
    const nextHistory: TutorTurn[] = [...turns, { role: 'user', text: trimmed }];
    setTurns(nextHistory);
    setQuestion('');

    try {
      const resp = await askSocraticTutor({
        packId,
        element,
        focusedNodeId,
        language,
        question: trimmed,
        history: turns.slice(-4),
      });
      setTurns([...nextHistory, { role: 'assistant', text: resp.spoken_text }]);
      setGroundedFacts(resp.grounded_facts_used);
      setProviderBadge(resp.provider_used);
      onAnnounce(resp.spoken_text);
      speechEngine.speak(resp.spoken_text, language, 0.5);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach tutor.';
      setErrorMsg(msg);
      onAnnounce(msg);
    } finally {
      setLoading(false);
    }
  };

  const toggleVoiceListen = () => {
    if (listening) {
      stopListenRef.current?.();
      setListening(false);
      return;
    }
    setErrorMsg(null);
    setListening(true);
    onAnnounce(language === 'hi' ? 'सुन रहा हूँ, कृपया अपना प्रश्न बोलें...' : 'Listening — speak your question now...');
    stopListenRef.current = speechEngine.listenOnce(
      language,
      (transcript) => {
        setListening(false);
        handleAsk(transcript);
      },
      (err) => {
        setListening(false);
        setErrorMsg(err);
      },
      () => setListening(false)
    );
  };

  // Global Spacebar Push-to-Talk shortcut when not inside a text input
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        toggleVoiceListen();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <section
      aria-label="Context-Locked Bilingual Socratic Voice Tutor"
      className="hc-card rounded-2xl border border-slate-700 bg-slate-900/80 p-5 shadow-xl"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-white">
            <Sparkles className="h-5 w-5 text-amber-400" aria-hidden="true" />
            Context-Locked Socratic Voice Tutor ({language === 'hi' ? 'हिंदी' : 'Indian English'})
          </h2>
          <p className="text-xs text-slate-400">
            Locked to active focus: <strong className="text-amber-300">{focusedLabel}</strong> • Press <kbd className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-200">Space</kbd> to speak
          </p>
        </div>
        {providerBadge && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs text-emerald-300 border border-emerald-500/30">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {providerBadge}
          </span>
        )}
      </div>

      {/* Quick bilingual prompt pills */}
      <div className="mt-3 flex flex-wrap gap-2">
        {quickPrompts.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => handleAsk(p)}
            className="rounded-full border border-slate-700 bg-slate-950 px-3 py-1 text-xs text-slate-200 hover:border-amber-400 hover:text-amber-200"
          >
            “{p}”
          </button>
        ))}
      </div>

      {/* Conversation History */}
      <div className="mt-3 max-h-56 space-y-2.5 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950 p-3">
        {turns.length === 0 ? (
          <p className="text-sm text-slate-400">
            {language === 'hi'
              ? 'माइक दबाएँ (या Space दबाएँ) और वर्तमान भाग के बारे में हिंदी या अंग्रेज़ी में कोई भी प्रश्न पूछें।'
              : 'Click the Mic button (or press Space) to ask a voice doubt about the focused diagram node, plot point, or math term.'}
          </p>
        ) : (
          turns.map((t, idx) => (
            <div
              key={idx}
              className={`rounded-xl px-3.5 py-2.5 text-sm ${
                t.role === 'user'
                  ? 'ml-8 bg-cyan-950/70 text-cyan-100 border border-cyan-500/30'
                  : 'mr-8 bg-slate-900 text-slate-100 border border-amber-500/30'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wide text-slate-400 mb-1">
                <span>{t.role === 'user' ? 'Learner' : 'EchoSTEM Tutor'}</span>
                {t.role === 'assistant' && (
                  <button
                    type="button"
                    onClick={() => speechEngine.speak(t.text, language, 0.5)}
                    aria-label="Replay tutor audio"
                    className="inline-flex items-center gap-1 text-amber-300 hover:text-amber-200"
                  >
                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Replay
                  </button>
                )}
              </div>
              <p className="leading-relaxed">{t.text}</p>
            </div>
          ))
        )}
      </div>

      {errorMsg && (
        <p role="alert" className="mt-2 text-xs font-medium text-rose-400">
          {errorMsg}
        </p>
      )}

      {/* Input Row */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleAsk(question);
        }}
        className="mt-3 flex gap-2"
      >
        <button
          type="button"
          onClick={toggleVoiceListen}
          aria-pressed={listening}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-bold transition ${
            listening
              ? 'bg-rose-500 text-white animate-pulse'
              : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
          }`}
        >
          {listening ? <MicOff className="h-4 w-4" aria-hidden="true" /> : <Mic className="h-4 w-4" aria-hidden="true" />}
          {listening ? 'Listening...' : 'Speak (Space)'}
        </button>

        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={
            language === 'hi'
              ? 'या यहाँ अपना प्रश्न लिखें...'
              : 'Or type your question about the focused node...'
          }
          aria-label="Ask Socratic tutor"
          className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500"
        />

        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
          {loading ? 'Thinking...' : 'Ask'}
        </button>
      </form>

      {/* Grounded Facts Transparency Proof */}
      {groundedFacts.length > 0 && (
        <details className="mt-3 rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 text-xs text-slate-400">
          <summary className="cursor-pointer font-semibold text-emerald-300">
            Verified Graph Facts Grounding This Answer ({groundedFacts.length})
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-300">
            {groundedFacts.map((f, i) => (
              <li key={i}>{f}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
};
