import React, { useState } from 'react';
import { compileUploadFile, saveCompiledElementToLibrary } from '../api/client';
import type { ChapterPack, CompileResponse, LanguageCode, StemElement } from '../types/stem';

interface Props {
  language: LanguageCode;
  onOpenCompiledElement: (element: StemElement, savedPack?: ChapterPack) => void;
  onAnnounce: (msg: string) => void;
}

export const CompilerStudio: React.FC<Props> = ({ language, onOpenCompiledElement, onAnnounce }) => {
  const [file, setFile] = useState<File | null>(null);
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<'auto' | 'diagram_graph' | 'plot_series' | 'equation_tree'>('auto');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CompileResponse | null>(null);
  const hi = language === 'hi';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setLoading(true);
    setError(null);
    onAnnounce(hi ? 'पृष्ठ संकलित हो रहा है…' : 'Compiling the page…');
    try {
      const r = await compileUploadFile(file, page, target);
      setResult(r);
      onAnnounce(
        r.is_demo_sample
          ? hi
            ? 'डेमो नमूना दिखाया गया है। यह आपके अपलोड से नहीं पढ़ा गया।'
            : 'Demo sample shown. It was not read from your upload.'
          : hi
          ? `संकलित: ${r.element.title.hi}। ${r.audit_after_pct}% सत्यापित।`
          : `Compiled: ${r.element.title.en}. ${r.audit_after_pct}% verified.`
      );
    } catch (err) {
      const m = err instanceof Error ? err.message : hi ? 'संकलन विफल रहा' : 'Compilation failed';
      setError(m);
      onAnnounce(m);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveAndOpen = async () => {
    if (!result) return;
    setSaving(true);
    try {
      const savedPack = await saveCompiledElementToLibrary(result.element);
      onOpenCompiledElement(result.element, savedPack);
    } catch {
      onOpenCompiledElement(result.element);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="stack" style={{ maxWidth: '62rem' }}>
      <header>
        <p className="eyebrow">{hi ? 'पृष्ठ संकलित करें' : 'Compile a page'}</p>
        <h2 style={{ fontSize: '1.75rem' }}>
          {hi ? 'किसी भी पाठ्यपुस्तक पृष्ठ को सुनने योग्य बनाएँ' : 'Make any textbook page navigable by sound'}
        </h2>
        <p style={{ marginTop: '.4rem', maxWidth: '44rem' }}>
          {hi
            ? 'NCERT PDF का एक पृष्ठ या किसी आरेख की फ़ोटो अपलोड करें। हम दिखाएँगे कि स्क्रीन रीडर आज क्या बोलता है, और EchoSTEM क्या बनाता है।'
            : 'Upload one page of an NCERT PDF, or a photo of a diagram. You will see what a screen reader says today next to what EchoSTEM builds from it.'}
        </p>
      </header>

      <form className="card row" style={{ alignItems: 'flex-end' }} onSubmit={submit}>
        <label className="field" style={{ flex: '1 1 18rem' }}>
          {hi ? 'फ़ाइल (.pdf, .png, .jpg, .webp)' : 'File (.pdf, .png, .jpg, .webp)'}
          <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={(e) => setFile(e.target.files?.[0] || null)} />
        </label>
        <label className="field">
          {hi ? 'पृष्ठ' : 'Page'}
          <input type="number" min={1} value={page} style={{ width: '5.5rem' }} onChange={(e) => setPage(Math.max(1, Number(e.target.value) || 1))} />
        </label>
        <label className="field">
          {hi ? 'प्रकार' : 'Looking for'}
          <select value={target} onChange={(e) => setTarget(e.target.value as typeof target)}>
            <option value="auto">{hi ? 'स्वतः पहचानें' : 'Let EchoSTEM decide'}</option>
            <option value="diagram_graph">{hi ? 'आरेख (Diagram)' : 'A diagram'}</option>
            <option value="plot_series">{hi ? 'ग्राफ (Plot)' : 'A graph'}</option>
            <option value="equation_tree">{hi ? 'समीकरण (Equation)' : 'An equation'}</option>
          </select>
        </label>
        <button type="submit" className="btn btn-primary" disabled={!file || loading}>
          {loading ? (hi ? 'संकलन हो रहा है…' : 'Compiling…') : hi ? 'संकलित करें' : 'Compile'}
        </button>
      </form>

      {error && <p role="alert" className="note note-danger">{error}</p>}

      {result && (
        <section className="stack" aria-label={hi ? 'संकलन परिणाम' : 'Compilation result'}>
          {result.is_demo_sample && (
            <p role="alert" className="note note-warn">
              <strong>{hi ? 'यह एक डेमो नमूना है, आपका पृष्ठ नहीं।' : 'This is a demo sample, not your page.'}</strong>{' '}
              {hi
                ? 'कोई AI कुंजी सेट नहीं है, इसलिए नीचे दिया गया आउटपुट आपके अपलोड से नहीं पढ़ा गया।'
                : 'No AI key is configured, so the output below was not read from your upload.'}
            </p>
          )}

          <div className="grid-2">
            <div className="card">
              <p className="eyebrow">{hi ? 'आज, स्क्रीन रीडर के साथ' : 'Today, with a screen reader'}</p>
              <pre className="code" style={{ marginTop: '.6rem' }}>{result.raw_screen_reader_before}</pre>
              {result.preview_image_base64 && (
                <img
                  src={result.preview_image_base64}
                  alt={hi ? 'अपलोड किए गए पृष्ठ का पूर्वावलोकन' : 'Preview of the page you uploaded'}
                  style={{ marginTop: '.75rem', maxHeight: 220, width: '100%', objectFit: 'contain', background: '#fff', border: '1px solid var(--line)', borderRadius: 8 }}
                />
              )}
            </div>
            <div className="card">
              <p className="eyebrow">{hi ? 'EchoSTEM के साथ' : 'With EchoSTEM'}</p>
              <h3 style={{ marginTop: '.3rem', fontSize: '1.15rem' }}>{result.element.title[language]}</h3>
              <p className="meta" style={{ marginTop: '.3rem' }}>
                {result.is_demo_sample
                  ? hi ? 'मापा नहीं गया (डेमो नमूना)' : 'Not measured (demo sample)'
                  : hi
                  ? `संरचनात्मक रूप से जाँचा गया · स्रोत सटीकता हेतु मानव समीक्षा आवश्यक (${result.audit_after_pct}% नोड बिना चेतावनी के)`
                  : `Structurally validated · human source review still required (${result.audit_after_pct}% nodes unflagged)`}
                {result.self_repaired && (hi ? ' · जाँच विफल होने के बाद स्वतः सुधारा गया' : ' · fixed automatically after a failed check')}
              </p>
              <p className="meta" style={{ marginTop: '.2rem' }}>{hi ? 'इंजन' : 'Engine'}: {result.provider_used}</p>
              <div className="row" style={{ marginTop: '1rem' }}>
                <button type="button" className="btn btn-primary" disabled={saving} onClick={handleSaveAndOpen}>
                  {saving
                    ? hi ? 'लाइब्रेरी में सहेजा जा रहा है…' : 'Saving to library…'
                    : hi ? 'सहेजें और अन्वेषक में खोलें →' : 'Save & open in explorer →'}
                </button>
              </div>
              <details style={{ marginTop: '1rem' }}>
                <summary>{hi ? 'तकनीकी विवरण' : 'Technical details'}</summary>
                <pre className="code" style={{ marginTop: '.5rem' }}>{JSON.stringify(result.element.validation, null, 2)}</pre>
              </details>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
