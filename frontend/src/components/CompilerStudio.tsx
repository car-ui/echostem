import React, { useState } from 'react';
import { Camera, FileUp, Info } from 'lucide-react';
import { compileUploadFile, saveCompiledElementToLibrary } from '../api/client';
import type { ChapterPack, CompileResponse, LanguageCode, StemElement } from '../types/stem';

interface Props {
  language: LanguageCode;
  adminToken?: string;
  onOpenCompiledElement: (element: StemElement, savedPack?: ChapterPack) => void;
  onAnnounce: (msg: string) => void;
}

export const CompilerStudio: React.FC<Props> = ({ language, adminToken, onOpenCompiledElement, onAnnounce }) => {
  const [file, setFile] = useState<File | null>(null);
  const [page, setPage] = useState(1);
  const [target, setTarget] = useState<'auto' | 'diagram_graph' | 'plot_series' | 'equation_tree'>('auto');
  const [enableCritique, setEnableCritique] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CompileResponse | null>(null);
  const [resultMeta, setResultMeta] = useState<{ fileName: string; fileSize: number; page: number; target: string } | null>(null);
  const hi = language === 'hi';

  const currentFileMatch = Boolean(
    file && resultMeta && resultMeta.fileName === file.name && resultMeta.fileSize === file.size && resultMeta.page === page && resultMeta.target === target
  );

  const selectFile = (nextFile: File | null) => {
    setFile(nextFile);
    setResult(null);
    setResultMeta(null);
    setError(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setLoading(true);
    setError(null);
    setResult(null);
    setResultMeta(null);
    onAnnounce(hi ? 'पृष्ठ संकलित हो रहा है…' : 'Compiling the page…');
    try {
      const r = await compileUploadFile(file, page, target, enableCritique);
      setResult(r);
      setResultMeta({ fileName: file.name, fileSize: file.size, page, target });
      onAnnounce(
        r.is_demo_sample
          ? hi
            ? 'डेमो नमूना दिखाया गया है। यह आपके अपलोड से नहीं पढ़ा गया।'
            : 'Demo sample shown. It was not read from your upload.'
          : hi
          ? `संकलित: ${r.element.title.hi}। संरचनात्मक जाँच पूर्ण (मानव स्रोत समीक्षा आवश्यक)।`
          : `Compiled: ${r.element.title.en}. Structural check passed — human source review required.`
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
    if (!result || !currentFileMatch) return;
    setSaving(true);
    try {
      const savedPack = await saveCompiledElementToLibrary(result.element, adminToken);
      onOpenCompiledElement(result.element, savedPack);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const isAuth = msg.includes('403') || msg.toLowerCase().includes('sign-in');
      onAnnounce(
        isAuth
          ? hi
            ? 'सहेजने के लिए शिक्षक साइन-इन कोड आवश्यक — अस्थायी रूप से खोला गया (बंद करने पर हट जाएगा)।'
            : 'Teacher sign-in required to save — opened temporarily (disappears when you close the page).'
          : hi
          ? 'नेटवर्क त्रुटि: सहेजा नहीं जा सका — अस्थायी रूप से खोला गया (बंद करने पर हट जाएगा)।'
          : 'Network error: not saved — opened temporarily (disappears when you close the page).'
      );
      onOpenCompiledElement(result.element);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="stack">
      <header>
        <p className="eyebrow">{hi ? 'पृष्ठ संकलित करें' : 'Compile a page'}</p>
        <h1 style={{ fontSize: '1.75rem' }}>
          {hi ? 'चयनित STEM आरेखों, ग्राफ़ और समीकरणों को सुनने योग्य बनाएँ' : 'Compile selected STEM diagrams, graphs & equations'}
        </h1>
        <p style={{ marginTop: '.4rem', maxWidth: '44rem' }}>
          {hi
            ? 'NCERT PDF का एक पृष्ठ या किसी आरेख की फ़ोटो अपलोड करें। हम दिखाएँगे कि स्क्रीन रीडर आज क्या बोलता है, और EchoSTEM क्या बनाता है।'
            : 'Upload one page of an NCERT PDF, or a photo of a diagram. You will see what a screen reader says today next to what EchoSTEM builds from it.'}
        </p>
      </header>

      <form className="card stack" onSubmit={submit}>
        <div className="dropzone">
          <div className="row-between" style={{ alignItems: 'center', gap: '.75rem', flexWrap: 'wrap' }}>
            <div>
              <p className="eyebrow">{hi ? 'फ़ाइल (.pdf, .png, .jpg, .webp)' : 'File (.pdf, .png, .jpg, .webp)'}</p>
              <p className="meta" style={{ marginTop: '.15rem', fontSize: '.84rem' }}>
                {hi ? 'एक NCERT पृष्ठ चुनें या आरेख की फ़ोटो लें।' : 'Pick one NCERT page or take a photo of a diagram.'}
              </p>
            </div>
            <div className="row" style={{ gap: '.5rem' }}>
              <label className="btn btn-sm file-btn" style={{ cursor: 'pointer' }}>
                <FileUp size={14} aria-hidden="true" />
                {hi ? 'PDF या चित्र चुनें' : 'Choose file'}
                <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" className="sr-only" onChange={(e) => selectFile(e.target.files?.[0] || null)} />
              </label>
              <label className="btn btn-sm file-btn" style={{ cursor: 'pointer' }}>
                <Camera size={14} aria-hidden="true" />
                {hi ? 'फ़ोटो खींचें' : 'Take photo'}
                <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => selectFile(e.target.files?.[0] || null)} />
              </label>
            </div>
          </div>
          {file && (
            <div style={{ marginTop: '.65rem' }}>
              <span className="file-pill">{file.name} · {Math.max(1, Math.round(file.size / 1024))} KB</span>
            </div>
          )}
        </div>
        <div className="row" style={{ alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: '.85rem' }}>
          <div className="row" style={{ alignItems: 'flex-end', gap: '.75rem' }}>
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
          </div>
          <div className="row" style={{ gap: '.85rem', alignItems: 'center' }}>
            <label className="meta" style={{ display: 'inline-flex', alignItems: 'center', gap: '.4rem', fontSize: '.84rem', cursor: 'pointer' }}>
              <input type="checkbox" checked={enableCritique} onChange={(e) => setEnableCritique(e.target.checked)} />
              {hi ? 'दूसरी-बार AI जाँच चलाएँ (अधिक सटीकता, थोड़ा धीमा)' : 'Second-pass AI critique'}
            </label>
            <button type="submit" className="btn btn-primary" disabled={!file || loading}>
              {loading ? (hi ? 'संकलन (आमतौर पर 15 सेकंड से कम)…' : 'Compiling (usually under 15s)…') : hi ? 'संकलित करें' : 'Compile'}
            </button>
          </div>
        </div>
      </form>

      {error && (
        <p
          role="alert"
          className={error.toLowerCase().startsWith('abstained:') ? 'note note-warn' : 'note note-danger'}
          style={{ display: 'flex', alignItems: 'flex-start', gap: '.55rem' }}
        >
          <Info size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: '.18rem' }} />
          <span>{error}</span>
        </p>
      )}

      {result && (
        <section className="stack" aria-label={hi ? 'संकलन परिणाम' : 'Compilation result'}>
          {resultMeta && (
            <p className="meta" style={{ fontSize: '.84rem' }}>
              {hi ? `स्रोत: ${resultMeta.fileName} · पृष्ठ ${resultMeta.page}` : `Source: ${resultMeta.fileName} · Page ${resultMeta.page}`}
            </p>
          )}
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
              <p className="eyebrow">
                {hi ? 'अनुमानित कच्चा स्क्रीन-रीडर पाठ (लाइव रिकॉर्डिंग नहीं)' : 'Simulated raw extraction (not a live NVDA/TalkBack recording)'}
              </p>
              <pre className="code" style={{ marginTop: '.6rem' }}>{result.raw_screen_reader_before}</pre>
              {result.preview_image_base64 && (
                <div style={{ marginTop: '.75rem', textAlign: 'center', background: '#fff', border: '1px solid var(--line)', borderRadius: 8, padding: '4px' }}>
                  <div style={{ position: 'relative', display: 'inline-block', maxWidth: '100%', lineHeight: 0 }}>
                    <img
                      src={result.preview_image_base64}
                      alt={hi ? 'अपलोड किए गए पृष्ठ का पूर्वावलोकन' : 'Preview of the page you uploaded'}
                      style={{ display: 'block', width: 'auto', maxWidth: '100%', maxHeight: 320, height: 'auto' }}
                    />
                  </div>
                </div>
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
