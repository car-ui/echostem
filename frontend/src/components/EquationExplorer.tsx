import React, { useEffect, useMemo, useRef, useState } from 'react';
import temml from 'temml';
import type { EquationNode, EquationTree, LanguageCode } from '../types/stem';
import { spatialAudio } from '../audio/spatialAudioEngine';
import { speechEngine } from '../audio/speechEngine';
import { t } from '../i18n';
import { localizeCatalogue, prettyLatex } from '../utils/format';
import { generateMathA11y, type MathA11yResult } from '../utils/mathA11y';

interface Props {
  equation: EquationTree;
  language: LanguageCode;
  curtainMode: boolean;
  onToggleCurtain: () => void;
  focusedNodeId: string;
  onFocusNode: (id: string) => void;
  onAnnounce: (msg: string) => void;
  onVerifyElement?: (payload: { summary_en?: string; summary_hi?: string; latex?: string; teacher_verified: boolean }) => Promise<void>;
}

interface Meta { node: EquationNode; parentId: string | null; depth: number; i: number; siblings: string[] }

function index(root: EquationNode): Map<string, Meta> {
  const m = new Map<string, Meta>();
  const walk = (n: EquationNode, p: string | null, d: number, i: number, sib: string[]) => {
    m.set(n.id, { node: n, parentId: p, depth: d, i, siblings: sib });
    const ids = n.children.map((c) => c.id);
    n.children.forEach((c, k) => walk(c, n.id, d + 1, k, ids));
  };
  walk(root, null, 0, 0, [root.id]);
  return m;
}

export const EquationExplorer: React.FC<Props> = ({
  equation,
  language,
  curtainMode,
  onToggleCurtain,
  focusedNodeId,
  onFocusNode,
  onAnnounce,
  onVerifyElement,
}) => {
  const [verifying, setVerifying] = useState(false);
  const [mathA11y, setMathA11y] = useState<MathA11yResult | null>(null);
  const [copiedNemeth, setCopiedNemeth] = useState(false);
  const idx = useMemo(() => index(equation.root), [equation.root]);
  const meta = idx.get(focusedNodeId) || idx.get(equation.root.id)!;
  const active = meta.node;
  const stageRef = useRef<HTMLDivElement | null>(null);

  const crumbs = useMemo(() => {
    const out: EquationNode[] = [];
    let cur: Meta | undefined = meta;
    while (cur) { out.unshift(cur.node); cur = cur.parentId ? idx.get(cur.parentId) : undefined; }
    return out;
  }, [meta, idx]);

  const go = (id: string) => {
    const m = idx.get(id);
    if (!m) return;
    onFocusNode(id);
    spatialAudio.playTreeStep(m.depth);
    const hint = m.node.children.length
      ? language === 'hi' ? ` इसमें ${m.node.children.length} उप-भाग हैं।` : ` It has ${m.node.children.length} parts inside.`
      : '';
    const text = `${m.node.label[language]}. ${m.node.spoken[language]}.${hint}`;
    onAnnounce(text);
    speechEngine.speak(text, language, 0.5);
  };

  const inside = () => {
    if (!active.children.length) { spatialAudio.playBoundaryThud(); onAnnounce(language === 'hi' ? 'यह सबसे छोटा पद है।' : 'This is the smallest part.'); return; }
    go(active.children[0].id);
  };
  const up = () => {
    if (!meta.parentId) { spatialAudio.playBoundaryThud(); onAnnounce(language === 'hi' ? 'आप पूरे समीकरण पर हैं।' : 'You are at the whole equation.'); return; }
    go(meta.parentId);
  };
  const side = (d: number) => {
    const n = meta.i + d;
    if (n < 0 || n >= meta.siblings.length) { spatialAudio.playBoundaryThud(); onAnnounce(language === 'hi' ? 'इस दिशा में कोई और पद नहीं।' : 'No more terms that way.'); return; }
    go(meta.siblings[n]);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (document.documentElement.dataset.shortcuts === 'off') return;
      const k = e.key.toLowerCase();
      const noMod = !e.ctrlKey && !e.metaKey && !e.altKey;
      const inStage = Boolean(stageRef.current && stageRef.current.contains(document.activeElement));
      if (inStage && e.key === 'ArrowDown' && noMod) { e.preventDefault(); inside(); }
      else if (inStage && e.key === 'ArrowUp' && noMod) { e.preventDefault(); up(); }
      else if (inStage && e.key === 'ArrowRight' && noMod) { e.preventDefault(); side(1); }
      else if (inStage && e.key === 'ArrowLeft' && noMod) { e.preventDefault(); side(-1); }
      else if (k === 'r' && noMod) { e.preventDefault(); go(active.id); }
      else if (k === 'p' && noMod) { e.preventDefault(); go(equation.root.id); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const mathmlHtml = useMemo(
    () => temml.renderToString(equation.latex, { displayMode: true, throwOnError: false }),
    [equation.latex]
  );

  useEffect(() => {
    let activeReq = true;
    setMathA11y(null);
    setCopiedNemeth(false);
    generateMathA11y(mathmlHtml, language).then((res) => {
      if (activeReq && res) setMathA11y(res);
    });
    return () => { activeReq = false; };
  }, [mathmlHtml, language]);

  const renderNode = (n: EquationNode): React.ReactNode => (
    <li key={n.id}>
      <button type="button" className="tree-item" aria-current={n.id === active.id ? 'true' : undefined} onClick={() => go(n.id)}>
        <span>{n.label[language]}</span>
        {n.latex_fragment && <code>{prettyLatex(n.latex_fragment)}</code>}
      </button>
      {n.children.length > 0 && <ul className="tree">{n.children.map(renderNode)}</ul>}
    </li>
  );

  return (
    <section className="stack" aria-labelledby="fig-title">
      <header className="figure-head">
        <p className="eyebrow">{localizeCatalogue(equation.figure_ref, language)}</p>
        <h1 id="fig-title">{equation.title[language]}</h1>
        <div className="row" style={{ marginTop: '.25rem', gap: '.5rem' }}>
          <span className="meta">
            {equation.teacher_verified && equation.verified_at
              ? `✓ ${t(language, 'verified')}`
              : equation.needs_review
              ? `⚠ ${t(language, 'needsReview')}`
              : !equation.provenance?.provider
              ? `○ ${t(language, 'teamPrepared')}`
              : `○ ${t(language, 'aiUnchecked')}`}
          </span>
          {onVerifyElement && !equation.teacher_verified && (
            <button
              type="button"
              className="btn btn-sm"
              disabled={verifying}
              onClick={async () => {
                setVerifying(true);
                try {
                  await onVerifyElement({ teacher_verified: true });
                  onAnnounce(`${equation.title[language]}: ${t(language, 'verified')}`);
                } finally {
                  setVerifying(false);
                }
              }}
            >
              {verifying ? t(language, 'verifying') : t(language, 'verify')}
            </button>
          )}
        </div>
        <p style={{ marginTop: '.4rem', maxWidth: '46rem' }}>{equation.summary[language]}</p>
        {!curtainMode && (
          <div
            className="equation-line"
            role="math"
            aria-label={mathA11y?.clearspeak || equation.root.spoken[language]}
            dangerouslySetInnerHTML={{ __html: mathmlHtml }}
          />
        )}
        {mathA11y && (
          <div className="note" style={{ marginTop: '.75rem', display: 'grid', gap: '.45rem' }}>
            {mathA11y.nemeth && (
              <div className="row-between" style={{ alignItems: 'center', gap: '.6rem', flexWrap: 'wrap' }}>
                <div>
                  <span className="eyebrow" style={{ display: 'block' }}>
                    {language === 'hi' ? 'नेमेथ ब्रेल (स्वतः निर्मित · भौतिक डिस्प्ले जाँच बाकी)' : 'Nemeth Braille (auto-generated · hardware display check pending)'}
                  </span>
                  <code style={{ fontSize: '1.15rem', letterSpacing: '0.06em', color: 'var(--ink)' }} aria-label="Nemeth Braille">
                    {mathA11y.nemeth}
                  </code>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(mathA11y.nemeth);
                      setCopiedNemeth(true);
                      onAnnounce(language === 'hi' ? 'नेमेथ ब्रेल कॉपी किया गया।' : 'Nemeth Braille copied.');
                    } catch {
                      onAnnounce(language === 'hi' ? 'कॉपी नहीं हो सका।' : 'Could not copy Nemeth Braille.');
                    }
                  }}
                >
                  {copiedNemeth
                    ? (language === 'hi' ? '✓ कॉपी हुआ' : '✓ Copied')
                    : (language === 'hi' ? 'ब्रेल कॉपी' : 'Copy Braille')}
                </button>
              </div>
            )}
            {mathA11y.clearspeak && (
              <div className="row-between" style={{ alignItems: 'center', gap: '.6rem', flexWrap: 'wrap' }}>
                <span className="meta" style={{ fontSize: '.84rem', flex: 1 }}>
                  <strong>{language === 'hi' ? 'ClearSpeak (स्वतः वाचन):' : 'ClearSpeak (auto-synced):'}</strong> {mathA11y.clearspeak}
                </span>
                <button
                  type="button"
                  className="btn btn-sm btn-quiet"
                  onClick={() => {
                    onAnnounce(mathA11y.clearspeak);
                    speechEngine.speak(mathA11y.clearspeak, language, 0.5);
                  }}
                >
                  {language === 'hi' ? 'ClearSpeak सुनें' : 'Read ClearSpeak'}
                </button>
              </div>
            )}
          </div>
        )}
      </header>

      <div
        ref={stageRef}
        className="card"
        role="application"
        tabIndex={0}
        aria-label={
          language === 'hi'
            ? `${equation.title.hi}। ऊपर/नीचे तीर से स्तर बदलें, बाएँ/दाएँ से पद बदलें, P से पूरा समीकरण सुनें।`
            : `${equation.title.en}. Use Up/Down arrows for tree depth, Left/Right for sibling terms, P to read full equation.`
        }
      >
        {curtainMode ? (
          <div className="curtain" style={{ minHeight: '14rem', borderRadius: '8px' }}>
            <h3>{t(language, 'curtain')}</h3>
            <p>{t(language, 'curtainHint')}.</p>
            <p style={{ opacity: 0.85 }}>{active.label[language]}</p>
          </div>
        ) : (
          <>
            <nav className="crumbs" aria-label="Where you are in the equation">
              {crumbs.map((c, i) => (
                <React.Fragment key={c.id}>
                  {i > 0 && <span aria-hidden="true">›</span>}
                  <button type="button" aria-current={c.id === active.id ? 'true' : undefined} onClick={() => go(c.id)}>{c.label[language]}</button>
                </React.Fragment>
              ))}
            </nav>
            <ul className="tree" style={{ marginTop: '.9rem' }}>{renderNode(equation.root)}</ul>
          </>
        )}
        <div className="row-between" style={{ marginTop: '.8rem', alignItems: 'center' }}>
          <p className="meta" style={{ fontSize: '.82rem' }}>
            {equation.validation.sympy_parseable
              ? language === 'hi'
                ? '✓ SymPy द्वारा प्रतीकात्मक पद पार्स किया गया (दृश्य मिलान हेतु मानव जाँच आवश्यक)'
                : '✓ SymPy parsed the symbolic expression (structure only; visual match needs human check)'
              : language === 'hi'
              ? 'SymPy पार्सिंग उपलब्ध नहीं'
              : 'Symbolic expression not parsed'}
          </p>
          <button type="button" className="btn btn-sm" aria-pressed={curtainMode} aria-keyshortcuts="Control+B" onClick={onToggleCurtain}>
            {t(language, 'curtain')}: {curtainMode ? t(language, 'on') : t(language, 'off')}
          </button>
        </div>
      </div>

      <div className="card focus-card">
        <div>
          <p className="eyebrow">{t(language, 'nowFocused')}</p>
          <h3 style={{ marginTop: '.2rem' }}>{active.label[language]}</h3>
          <p style={{ marginTop: '.6rem' }}>{active.spoken[language]}</p>
        </div>
        <div className="row" style={{ alignContent: 'flex-start' }}>
          <button type="button" className="btn btn-sm" onClick={up}>↑ {t(language, 'parent')}</button>
          <button type="button" className="btn btn-sm btn-primary" onClick={inside}>↓ {t(language, 'drillIn')}</button>
          <button type="button" className="btn btn-sm" onClick={() => side(-1)}>← {t(language, 'prevTerm')}</button>
          <button type="button" className="btn btn-sm" onClick={() => side(1)}>{t(language, 'nextTerm')} →</button>
          <button type="button" className="btn btn-sm btn-quiet" aria-keyshortcuts="P" onClick={() => go(equation.root.id)}>{t(language, 'readFull')}</button>
        </div>
      </div>
    </section>
  );
};
