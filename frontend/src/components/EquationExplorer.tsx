import React, { useEffect, useMemo } from 'react';
import type { EquationNode, EquationTree, LanguageCode } from '../types/stem';
import { spatialAudio } from '../audio/spatialAudioEngine';
import { speechEngine } from '../audio/speechEngine';
import { t } from '../i18n';
import { localizeCatalogue, prettyLatex } from '../utils/format';

interface Props {
  equation: EquationTree;
  language: LanguageCode;
  curtainMode: boolean;
  onToggleCurtain: () => void;
  focusedNodeId: string;
  onFocusNode: (id: string) => void;
  onAnnounce: (msg: string) => void;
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
}) => {
  const idx = useMemo(() => index(equation.root), [equation.root]);
  const meta = idx.get(focusedNodeId) || idx.get(equation.root.id)!;
  const active = meta.node;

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
      const k = e.key.toLowerCase();
      if (e.key === 'ArrowDown') { e.preventDefault(); inside(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); up(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); side(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); side(-1); }
      else if (k === 'r' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); go(active.id); }
      else if (k === 'p' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); go(equation.root.id); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const renderMathMLNode = (n: EquationNode): React.ReactNode => {
    const frag = prettyLatex(n.latex_fragment || n.label[language]);
    if (n.kind === 'fraction' && n.children.length >= 2) {
      return (
        <mfrac key={n.id}>
          <mrow>{renderMathMLNode(n.children[0])}</mrow>
          <mrow>{renderMathMLNode(n.children[1])}</mrow>
        </mfrac>
      );
    }
    if (n.kind === 'sqrt' && n.children.length >= 1) {
      return <msqrt key={n.id}>{n.children.map(renderMathMLNode)}</msqrt>;
    }
    if (n.kind === 'equality' && n.children.length >= 2) {
      return (
        <mrow key={n.id}>
          {renderMathMLNode(n.children[0])}
          <mo>=</mo>
          {n.children.slice(1).map(renderMathMLNode)}
        </mrow>
      );
    }
    if (n.children.length > 0) {
      return <mrow key={n.id}>{n.children.map(renderMathMLNode)}</mrow>;
    }
    if (/^\d+(\.\d+)?$/.test(frag.trim())) return <mn key={n.id}>{frag}</mn>;
    if (/^[+\-=±×÷/]+$/.test(frag.trim())) return <mo key={n.id}>{frag}</mo>;
    return <mi key={n.id}>{frag}</mi>;
  };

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
        <h2 id="fig-title">{equation.title[language]}</h2>
        <p style={{ marginTop: '.4rem', maxWidth: '46rem' }}>{equation.summary[language]}</p>
        {!curtainMode && (
          <div className="equation-line" role="math" aria-label={equation.root.spoken[language]}>
            {equation.id === 'math-quad-formula' ? (
              <math display="block">
                <mi>x</mi>
                <mo>=</mo>
                <mfrac>
                  <mrow>
                    <mo>−</mo><mi>b</mi><mo>±</mo>
                    <msqrt><msup><mi>b</mi><mn>2</mn></msup><mo>−</mo><mn>4</mn><mi>a</mi><mi>c</mi></msqrt>
                  </mrow>
                  <mrow><mn>2</mn><mi>a</mi></mrow>
                </mfrac>
              </math>
            ) : equation.id === 'elec-parallel-eq' ? (
              <math display="block">
                <mfrac><mn>1</mn><msub><mi>R</mi><mi>p</mi></msub></mfrac>
                <mo>=</mo>
                <mfrac><mn>1</mn><msub><mi>R</mi><mn>1</mn></msub></mfrac>
                <mo>+</mo>
                <mfrac><mn>1</mn><msub><mi>R</mi><mn>2</mn></msub></mfrac>
                <mo>+</mo>
                <mfrac><mn>1</mn><msub><mi>R</mi><mn>3</mn></msub></mfrac>
              </math>
            ) : (
              <math display="block">{renderMathMLNode(equation.root)}</math>
            )}
          </div>
        )}
      </header>

      <div className="card">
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
