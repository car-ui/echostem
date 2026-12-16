import React, { useState } from 'react';
import { compileUploadFile } from '../api/client';
import type { CompileResponse, LanguageCode, StemElement } from '../types/stem';

interface Props {
  language: LanguageCode;
  onOpenCompiledElement: (element: StemElement) => void;
  onAnnounce: (msg: string) => void;
}

export const CompilerStudio: React.FC<Props> = ({ language, onOpenCompiledElement, onAnnounce }) => {
  const [file, setFile] = useState<File | null>(null);
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<'auto' | 'diagram_graph' | 'plot_series' | 'equation_tree'>('auto');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CompileResponse | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setLoading(true);
    setError(null);
    onAnnounce('Compiling the page…');
    try {
      const r = await compileUploadFile(file, page, target);
      setResult(r);
      onAnnounce(r.is_demo_sample ? 'Demo sample shown. It was not read from your upload.' : `Compiled: ${r.element.title[language]}. ${r.audit_after_pct}% verified.`);
    } catch (err) {
      const m = err instanceof Error ? err.message : 'Compilation failed';
      setError(m);
      onAnnounce(m);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="stack" style={{ maxWidth: '62rem' }}>
      <header>
        <p className="eyebrow">{language === 'hi' ? 'पृष्ठ संकलित करें' : 'Compile a page'}</p>
        <h2 style={{ fontSize: '1.75rem' }}>{language === 'hi' ? 'किसी भी पाठ्यपुस्तक पृष्ठ को सुनने योग्य बनाएँ' : 'Make any textbook page navigable by sound'}</h2>
        <p style={{ marginTop: '.4rem', maxWidth: '44rem' }}>
          {language === 'hi'
            ? 'NCERT PDF का एक पृष्ठ या किसी आरेख की फ़ोटो अपलोड करें। हम दिखाएँगे कि स्क्रीन रीडर आज क्या बोलता है, और EchoSTEM क्या बनाता है।'
            : 'Upload one page of an NCERT PDF, or a photo of a diagram. You will see what a screen reader says today next to what EchoSTEM builds from it.'}
        </p>
      </header>

      <form className="card row" style={{ alignItems: 'flex-end' }} onSubmit={submit}>
        <label className="field" style={{ flex: '1 1 18rem' }}>
          File (.pdf, .png, .jpg, .webp)
          <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={(e) => setFile(e.target.files?.[0] || null)} />
        </label>
        <label className="field">
          Page
          <input type="number" min={1} value={page} style={{ width: '5.5rem' }} onChange={(e) => setPage(Math.max(1, Number(e.target.value) || 1))} />
        </label>
        <label className="field">
          Looking for
          <select value={target} onChange={(e) => setTarget(e.target.value as typeof target)}>
            <option value="auto">Let EchoSTEM decide</option>
            <option value="diagram_graph">A diagram</option>
            <option value="plot_series">A graph</option>
            <option value="equation_tree">An equation</option>
          </select>
        </label>
        <button type="submit" className="btn btn-primary" disabled={!file || loading}>{loading ? 'Compiling…' : 'Compile'}</button>
      </form>

      {error && <p role="alert" className="note note-danger">{error}</p>}

      {result && (
        <section className="stack" aria-label="Compilation result">
          {result.is_demo_sample && (
            <p role="alert" className="note note-warn">
              <strong>This is a demo sample, not your page.</strong> No AI key is configured, so the output below was not read from your upload.
              Add <code>GEMINI_API_KEY</code> to <code>.env</code> and restart the backend to compile real pages.
            </p>
          )}

          <div className="grid-2">
            <div className="card">
              <p className="eyebrow">Today, with a screen reader</p>
              <pre className="code" style={{ marginTop: '.6rem' }}>{result.raw_screen_reader_before}</pre>
              {result.preview_image_base64 && (
                <img src={result.preview_image_base64} alt="Preview of the page you uploaded" style={{ marginTop: '.75rem', maxHeight: 220, width: '100%', objectFit: 'contain', background: '#fff', border: '1px solid var(--line)', borderRadius: 8 }} />
              )}
            </div>
            <div className="card">
              <p className="eyebrow">With EchoSTEM</p>
              <h3 style={{ marginTop: '.3rem', fontSize: '1.15rem' }}>{result.element.title[language]}</h3>
              <p className="meta" style={{ marginTop: '.3rem' }}>
                {result.is_demo_sample ? 'Not measured (demo sample)' : `${result.audit_after_pct}% of this visual is verified`}
                {result.self_repaired && ' · fixed automatically after a failed check'}
              </p>
              <p className="meta" style={{ marginTop: '.2rem' }}>Engine: {result.provider_used}</p>
              <button type="button" className="btn btn-primary" style={{ marginTop: '1rem' }} onClick={() => onOpenCompiledElement(result.element)}>Open in the explorer →</button>
              <details style={{ marginTop: '1rem' }}>
                <summary>Technical details</summary>
                <pre className="code" style={{ marginTop: '.5rem' }}>{JSON.stringify(result.element.validation, null, 2)}</pre>
              </details>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
