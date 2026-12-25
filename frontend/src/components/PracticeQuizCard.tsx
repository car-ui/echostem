import React, { useState } from 'react';
import { speechEngine } from '../audio/speechEngine';
import type { LanguageCode, QuizQuestion } from '../types/stem';

interface Props {
  questions: QuizQuestion[];
  language: LanguageCode;
  onAnnounce: (msg: string) => void;
}

export const PracticeQuizCard: React.FC<Props> = ({ questions, language, onAnnounce }) => {
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [attempts, setAttempts] = useState<Record<string, number>>({});
  if (questions.length === 0) return null;
  const hi = language === 'hi';

  return (
    <section className="card stack" aria-labelledby="practice-h">
      <div>
        <h2 id="practice-h" style={{ fontSize: '1.2rem' }}>
          {hi ? 'अभ्यास प्रश्न (तुरंत बोलकर जाँच)' : 'Practice questions (spoken feedback)'}
        </h2>
        <p className="meta" style={{ marginTop: '.2rem' }}>
          {hi
            ? 'इस आरेख या ग्राफ की समझ जाँचने के लिए उत्तर चुनें और जाँचें।'
            : 'Check your understanding of this figure with immediate spoken feedback.'}
        </p>
      </div>
      {questions.map((q, idx) => {
        const chosen = selected[q.id];
        const isChecked = Boolean(checked[q.id]);
        const isCorrect = chosen === q.correct_option_id;
        return (
          <fieldset key={q.id} className="q">
            <legend>{idx + 1}. {q.prompt[language]}</legend>
            {q.options.map((o) => (
              <label key={o.id} className="opt">
                <input
                  type="radio"
                  name={`practice-${q.id}`}
                  checked={chosen === o.id}
                  onChange={() => {
                    setSelected((s) => ({ ...s, [q.id]: o.id }));
                    setChecked((c) => ({ ...c, [q.id]: false }));
                  }}
                />
                <span>{o.text[language]}</span>
              </label>
            ))}
            <div className="row" style={{ marginTop: '.5rem' }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => speechEngine.speak(`${q.prompt[language]} ${q.options.map((o) => o.text[language]).join('. ')}`, language, 0.5)}
              >
                {hi ? 'प्रश्न सुनें' : 'Read question'}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={!chosen}
                onClick={() => {
                  const prevAttempts = attempts[q.id] || 0;
                  const nextAttempts = prevAttempts + 1;
                  setAttempts((a) => ({ ...a, [q.id]: nextAttempts }));
                  setChecked((c) => ({ ...c, [q.id]: true }));
                  let msg: string;
                  if (isCorrect) {
                    msg = `${hi ? 'सही उत्तर!' : 'Correct!'} ${q.explanation[language]}`;
                  } else if (nextAttempts === 1) {
                    msg = hi
                      ? 'अभी सही नहीं है — एक बार फिर कोशिश करें। ऊपर दिए गए चित्र विवरण को फिर सुनें या ट्यूटर से संकेत माँगें।'
                      : 'Not quite — try once more. Re-read the focused part above or ask the tutor for a hint.';
                  } else {
                    msg = `${hi ? 'सही समझ:' : 'Explanation:'} ${q.explanation[language]}`;
                  }
                  onAnnounce(msg);
                  speechEngine.speak(msg, language, 0.5);
                }}
              >
                {hi ? 'उत्तर जाँचें' : 'Check answer'}
              </button>
            </div>
            {isChecked && (
              <p className={`note ${isCorrect ? '' : 'note-warn'}`} role="status" style={{ marginTop: '.5rem' }}>
                {isCorrect ? (
                  <><strong>{hi ? 'सही!' : 'Correct!'}</strong> {q.explanation[language]}</>
                ) : (attempts[q.id] || 0) === 1 ? (
                  <><strong>{hi ? 'संकेत:' : 'Hint:'}</strong> {hi ? 'अभी सही नहीं है — एक बार फिर प्रयास करें। चित्र के चुने हुए भाग या ट्यूटर की मदद लें।' : 'Not quite yet — try once more. Check the focused part above or ask the tutor for a hint.'}</>
                ) : (
                  <><strong>{hi ? 'सुधार:' : 'Explanation:'}</strong> {q.explanation[language]}</>
                )}
              </p>
            )}
          </fieldset>
        );
      })}
    </section>
  );
};
