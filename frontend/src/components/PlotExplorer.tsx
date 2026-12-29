import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { LanguageCode, PlotSeries } from '../types/stem';
import { spatialAudio } from '../audio/spatialAudioEngine';
import { speechEngine } from '../audio/speechEngine';
import { t } from '../i18n';
import { localizeCatalogue, prettyLatex, toBrailleCurve } from '../utils/format';

interface Props {
  plot: PlotSeries;
  language: LanguageCode;
  curtainMode: boolean;
  onToggleCurtain: () => void;
  focusedPointIdx: number;
  onFocusPoint: (i: number) => void;
  onAnnounce: (msg: string) => void;
  onVerifyElement?: (payload: { summary_en?: string; summary_hi?: string; equation_hint?: string; teacher_verified: boolean }) => Promise<void>;
}

export const PlotExplorer: React.FC<Props> = ({ plot, language, curtainMode, onToggleCurtain, focusedPointIdx, onFocusPoint, onAnnounce, onVerifyElement }) => {
  const [sweeping, setSweeping] = useState(false);
  const sweepCancelledRef = useRef(false);
  const touchStartXRef = useRef<number | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [verifying, setVerifying] = useState(false);
  const idx = Math.max(0, Math.min(focusedPointIdx, plot.points.length - 1));
  const pt = plot.points[idx];
  const marks = useMemo(() => plot.points.map((p, i) => (p.landmark ? i : -1)).filter((i) => i >= 0), [plot.points]);
  const { minIdx, maxIdx } = useMemo(() => {
    let mn = 0;
    let mxI = 0;
    for (let i = 1; i < plot.points.length; i++) {
      if (plot.points[i].y < plot.points[mn].y) mn = i;
      if (plot.points[i].y > plot.points[mxI].y) mxI = i;
    }
    return { minIdx: mn, maxIdx: mxI };
  }, [plot.points]);
  const [jumpOpen, setJumpOpen] = useState(false);
  const xs = plot.x_axis, ys = plot.y_axis;
  const xSpan = Math.max(1e-6, xs.max - xs.min), ySpan = Math.max(1e-6, ys.max - ys.min);
  const mx = (x: number) => 12 + ((x - xs.min) / xSpan) * 82;
  const my = (y: number) => 84 - ((y - ys.min) / ySpan) * 70;
  const hz = Math.round(spatialAudio.yToFreq(pt.y, ys.min, ys.max));

  const speakPoint = (i: number) => {
    const p = plot.points[i];
    spatialAudio.playPlotPoint(plot, p);
    const xu = xs.unit ? ` ${xs.unit}` : '', yu = ys.unit ? ` ${ys.unit}` : '';
    const text = language === 'hi'
      ? `बिंदु ${i + 1}: ${xs.label.hi} = ${p.x}${xu}, ${ys.label.hi} = ${p.y}${yu}।${p.landmark ? ' ' + p.landmark.hi : ''}`
      : `Point ${i + 1}: ${xs.label.en} = ${p.x}${xu}, ${ys.label.en} = ${p.y}${yu}.${p.landmark ? ' ' + p.landmark.en : ''}`;
    onAnnounce(text);
    speechEngine.speak(text, language, (p.x - xs.min) / xSpan);
  };

  const step = (d: number) => {
    const n = idx + d;
    if (n < 0 || n >= plot.points.length) {
      spatialAudio.playBoundaryThud();
      onAnnounce(language === 'hi' ? 'वक्र का छोर।' : 'End of the curve.');
      return;
    }
    onFocusPoint(n);
    speakPoint(n);
  };

  const jump = (d: 1 | -1) => {
    if (!marks.length) return;
    const n = d === 1 ? marks.find((i) => i > idx) ?? marks[0] : [...marks].reverse().find((i) => i < idx) ?? marks[marks.length - 1];
    onFocusPoint(n);
    speakPoint(n);
  };

  useEffect(() => {
    return () => {
      sweepCancelledRef.current = true;
      spatialAudio.stopSweep();
      speechEngine.stop();
    };
  }, [plot.id]);

  const sweep = async () => {
    if (sweeping) {
      sweepCancelledRef.current = true;
      spatialAudio.stopSweep();
      speechEngine.stop();
      setSweeping(false);
      return;
    }
    sweepCancelledRef.current = false;
    setSweeping(true);
    onAnnounce(plot.trend_summary[language]);
    await spatialAudio.playPlotSweep(plot, (i) => onFocusPoint(i));
    setSweeping(false);
    if (!sweepCancelledRef.current) {
      speechEngine.speak(plot.trend_summary[language], language, 0.5);
    }
  };

  const jumpToExtreme = (kind: 'min' | 'max') => {
    const target = kind === 'min' ? minIdx : maxIdx;
    const p = plot.points[target];
    onFocusPoint(target);
    spatialAudio.playPlotPoint(plot, p);
    const xu = xs.unit ? ` ${xs.unit}` : '', yu = ys.unit ? ` ${ys.unit}` : '';
    const prefix = kind === 'min' ? (language === 'hi' ? 'न्यूनतम मान' : 'Minimum') : (language === 'hi' ? 'अधिकतम मान' : 'Maximum');
    const text = language === 'hi'
      ? `${prefix}: बिंदु ${target + 1}, ${xs.label.hi} = ${p.x}${xu}, ${ys.label.hi} = ${p.y}${yu}।`
      : `${prefix}: Point ${target + 1}, ${xs.label.en} = ${p.x}${xu}, ${ys.label.en} = ${p.y}${yu}.`;
    onAnnounce(text);
    speechEngine.speak(text, language, (p.x - xs.min) / xSpan);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape' && jumpOpen) { e.preventDefault(); setJumpOpen(false); return; }
      if (document.documentElement.dataset.shortcuts === 'off') return;
      const k = e.key.toLowerCase();
      const noMod = !e.ctrlKey && !e.metaKey && !e.altKey;
      const inStage = Boolean(stageRef.current && stageRef.current.contains(document.activeElement));
      if (inStage && e.key === 'ArrowRight' && noMod) { e.preventDefault(); step(1); }
      else if (inStage && e.key === 'ArrowLeft' && noMod) { e.preventDefault(); step(-1); }
      else if (inStage && e.key === 'ArrowDown' && noMod) { e.preventDefault(); jump(1); }
      else if (inStage && e.key === 'ArrowUp' && noMod) { e.preventDefault(); jump(-1); }
      else if (inStage && e.key === 'Home' && noMod) { e.preventDefault(); onFocusPoint(0); speakPoint(0); }
      else if (inStage && e.key === 'End' && noMod) { const last = plot.points.length - 1; e.preventDefault(); onFocusPoint(last); speakPoint(last); }
      else if (e.key === '[' && noMod) { e.preventDefault(); jumpToExtreme('min'); }
      else if (e.key === ']' && noMod) { e.preventDefault(); jumpToExtreme('max'); }
      else if (k === 'o' && noMod) { e.preventDefault(); setJumpOpen((o) => !o); }
      else if (k === 'p' && noMod) { e.preventDefault(); sweep(); }
      else if (k === 'r' && noMod) { e.preventDefault(); speakPoint(idx); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const zeroY = ys.min <= 0 && ys.max >= 0 ? my(0) : null;
  const zeroX = xs.min <= 0 && xs.max >= 0 ? mx(0) : null;

  return (
    <section className="stack" aria-labelledby="fig-title">
      <header className="figure-head">
        <p className="eyebrow">{localizeCatalogue(plot.figure_ref, language)}{plot.equation_hint ? ` · ${prettyLatex(plot.equation_hint)}` : ''}</p>
        <h1 id="fig-title">{plot.title[language]}</h1>
        <div className="row" style={{ marginTop: '.25rem', gap: '.5rem' }}>
          <span className="meta">
            {plot.teacher_verified && plot.verified_at
              ? `✓ ${t(language, 'verified')}`
              : plot.needs_review
              ? `⚠ ${t(language, 'needsReview')}`
              : !plot.provenance?.provider
              ? `○ ${t(language, 'teamPrepared')}`
              : `○ ${t(language, 'aiUnchecked')}`}
          </span>
          {onVerifyElement && !plot.teacher_verified && (
            <button
              type="button"
              className="btn btn-sm"
              disabled={verifying}
              onClick={async () => {
                setVerifying(true);
                try {
                  await onVerifyElement({ teacher_verified: true });
                  onAnnounce(`${plot.title[language]}: ${t(language, 'verified')}`);
                } finally {
                  setVerifying(false);
                }
              }}
            >
              {verifying ? t(language, 'verifying') : t(language, 'verify')}
            </button>
          )}
        </div>
        <p style={{ marginTop: '.4rem', maxWidth: '46rem' }}>{plot.trend_summary[language]}</p>
      </header>

      <div
        ref={stageRef}
        className="stage"
        role="application"
        tabIndex={0}
        aria-label={
          language === 'hi'
            ? `${plot.title.hi}। बाएँ/दाएँ तीर से बिंदु बदलें, ऊपर/नीचे से विशेष बिंदु, P से वक्र सुनें।`
            : `${plot.title.en}. Use Left/Right arrows for points, Up/Down for landmarks, P to play curve.`
        }
      >
        <div
          className="stage-canvas"
          onTouchStart={(e) => { touchStartXRef.current = e.touches[0]?.clientX ?? null; }}
          onTouchEnd={(e) => {
            if (touchStartXRef.current === null) return;
            const dx = (e.changedTouches[0]?.clientX ?? touchStartXRef.current) - touchStartXRef.current;
            touchStartXRef.current = null;
            if (Math.abs(dx) > 42) step(dx < 0 ? 1 : -1);
          }}
        >
          {curtainMode ? (
            <div className="curtain">
              <h3>{t(language, 'curtain')}</h3>
              <p>{t(language, 'curtainHint')}.</p>
              <p style={{ opacity: 0.85 }}>({pt.x}, {pt.y}) · {hz} Hz</p>
            </div>
          ) : (
            <svg viewBox="0 0 100 100" role="img" aria-label={plot.static_alt_text[language]}>
              <line className="svg-axis" x1="12" y1="84" x2="94" y2="84" />
              <line className="svg-axis" x1="12" y1="14" x2="12" y2="84" />
              {zeroY !== null && <line className="svg-grid" x1="12" y1={zeroY} x2="94" y2={zeroY} />}
              {zeroX !== null && <line className="svg-grid" x1={zeroX} y1="14" x2={zeroX} y2="84" />}
              {[0, 0.25, 0.5, 0.75, 1].map((f) => {
                const xv = +(xs.min + f * xSpan).toFixed(xSpan < 1 ? 2 : 1);
                const yv = +(ys.min + f * ySpan).toFixed(ySpan < 1 ? 2 : 1);
                return (
                  <g key={f}>
                    <line className="svg-grid" x1={12 + f * 82} y1="84" x2={12 + f * 82} y2="86" />
                    <text className="svg-text" x={12 + f * 82} y="89.5" textAnchor="middle">{xv}</text>
                    <line className="svg-grid" x1="10" y1={84 - f * 70} x2="12" y2={84 - f * 70} />
                    <text className="svg-text" x="9.2" y={84 - f * 70 + 1} textAnchor="end">{yv}</text>
                  </g>
                );
              })}
              <polyline className="svg-curve" points={plot.points.map((p) => `${mx(p.x)},${my(p.y)}`).join(' ')} />
              {plot.points.map((p, i) => (
                <circle
                  key={`${p.x}-${p.y}-${i}`}
                  className={`svg-dot${p.landmark ? ' mark' : ''}${i === idx ? ' on' : ''}`}
                  cx={mx(p.x)}
                  cy={my(p.y)}
                  r={i === idx ? 2.6 : p.landmark ? 1.9 : 1.2}
                  onClick={() => { onFocusPoint(i); speakPoint(i); }}
                />
              ))}
              <text className="svg-text" x="53" y="95" textAnchor="middle">{xs.label[language]}{xs.unit ? ` (${xs.unit})` : ''}</text>
              <text className="svg-text" x="4" y="49" textAnchor="middle" transform="rotate(-90 4 49)">{ys.label[language]}{ys.unit ? ` (${ys.unit})` : ''}</text>
            </svg>
          )}
        </div>
        <div className="stage-bar">
          <div className="row" style={{ gap: '.35rem' }}>
            <button type="button" className="btn btn-sm" onClick={() => step(-1)} aria-label={t(language, 'previous')}>← {t(language, 'previous')}</button>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => step(1)} aria-label={t(language, 'next')}>{t(language, 'next')} →</button>
            <button type="button" className="btn btn-sm" aria-keyshortcuts="R" onClick={() => speakPoint(idx)}>{t(language, 'repeat')}</button>
          </div>
          <span className="meta">
            {language === 'hi' ? 'पिच' : 'Pitch'}: {hz} Hz
            {pt.y < 0 ? (language === 'hi' ? ' · ऋणात्मक (हल्का हश ध्वनि)' : ' · negative y (soft hush)') : ''}
          </span>
          <div className="row">
            <span className="meta" title={language === 'hi' ? 'मोटा आकार पूर्वावलोकन (4-स्तरीय ब्रेल)' : 'Rough shape preview (4-level Braille)'} aria-label={language === 'hi' ? 'मोटा आकार पूर्वावलोकन (4-स्तरीय ब्रेल)' : 'Rough shape preview (4-level Braille)'} style={{ fontSize: '1.05rem', letterSpacing: '0.06em', color: 'var(--ink)' }}>
              {toBrailleCurve(plot.points, ys.min, ys.max)}
            </span>
            <button type="button" className="btn btn-sm" aria-pressed={curtainMode} aria-keyshortcuts="Control+B" onClick={onToggleCurtain}>{t(language, 'curtain')}: {curtainMode ? t(language, 'on') : t(language, 'off')}</button>
            <button type="button" className="btn btn-sm btn-primary" aria-keyshortcuts="P" onClick={sweep}>{sweeping ? t(language, 'stopSweep') : t(language, 'sweep')}</button>
          </div>
        </div>
      </div>

      <div className="card focus-card">
        <div>
          <p className="eyebrow">{t(language, 'nowFocused')} · {idx + 1}/{plot.points.length}</p>
          <h3 style={{ marginTop: '.2rem' }}>{xs.label[language]} = {pt.x}{xs.unit && ` ${xs.unit}`}, {ys.label[language]} = {pt.y}{ys.unit && ` ${ys.unit}`}</h3>
          {pt.landmark ? <p className="note note-ok" style={{ marginTop: '.7rem' }}>{pt.landmark[language]}</p> : <p className="meta" style={{ marginTop: '.6rem' }}>{language === 'hi' ? 'कोई विशेष चिह्न नहीं।' : 'No special landmark here.'}</p>}
        </div>
        <div>
          <p className="eyebrow">{language === 'hi' ? 'महत्वपूर्ण बिंदु' : 'Landmarks'}</p>
          <div className="chips" style={{ marginTop: '.5rem' }}>
            {marks.map((i) => (
              <button key={i} type="button" className="chip" aria-current={i === idx ? 'true' : undefined} style={i === idx ? { borderColor: 'var(--accent)', background: 'var(--accent-soft)' } : undefined} onClick={() => { onFocusPoint(i); speakPoint(i); }}>
                ({plot.points[i].x}, {plot.points[i].y})
              </button>
            ))}
          </div>
          <div className="row" style={{ marginTop: '1rem' }}>
            <button type="button" className="btn btn-sm" onClick={() => step(-1)}>← {t(language, 'previous')}</button>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => step(1)}>{t(language, 'next')} →</button>
            <button type="button" className="btn btn-sm" aria-keyshortcuts="[" onClick={() => jumpToExtreme('min')}>{language === 'hi' ? 'न्यूनतम' : 'Min'}</button>
            <button type="button" className="btn btn-sm" aria-keyshortcuts="]" onClick={() => jumpToExtreme('max')}>{language === 'hi' ? 'अधिकतम' : 'Max'}</button>
            <button type="button" className="btn btn-sm" aria-expanded={jumpOpen} aria-keyshortcuts="O" onClick={() => setJumpOpen((o) => !o)}>{language === 'hi' ? 'सूची' : 'Jump list'}</button>
            <button type="button" className="btn btn-sm btn-quiet" aria-keyshortcuts="R" onClick={() => speakPoint(idx)}>{t(language, 'repeat')}</button>
          </div>
          {jumpOpen && (
            <div className="chips" role="region" aria-label={language === 'hi' ? 'बिंदु सूची' : 'Point jump list'} style={{ marginTop: '.75rem' }}>
              {plot.points.map((p, i) => (
                <button
                  key={`jp-${i}`}
                  type="button"
                  className="chip"
                  aria-current={i === idx ? 'true' : undefined}
                  onClick={() => { onFocusPoint(i); speakPoint(i); setJumpOpen(false); }}
                >
                  #{i + 1} ({p.x}, {p.y}){p.landmark ? ' ★' : ''}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <details className="card">
        <summary style={{ cursor: 'pointer', fontWeight: 500 }}>
          {language === 'hi' ? `बिंदु तालिका (${plot.points.length} बिंदु)` : `Data table (${plot.points.length} plotted points)`}
        </summary>
        <div className="table-wrap" style={{ marginTop: '.75rem' }}>
          <table className="data">
            <thead>
              <tr>
                <th>#</th>
                <th>{xs.label[language]}{xs.unit ? ` (${xs.unit})` : ''}</th>
                <th>{ys.label[language]}{ys.unit ? ` (${ys.unit})` : ''}</th>
                <th>{language === 'hi' ? 'विशेष बिंदु' : 'Landmark'}</th>
              </tr>
            </thead>
            <tbody>
              {plot.points.map((p, i) => (
                <tr key={`row-${p.x}-${p.y}-${i}`} aria-current={i === idx ? 'true' : undefined}>
                  <td>{i + 1}</td>
                  <td>{p.x}</td>
                  <td>{p.y}</td>
                  <td>{p.landmark ? p.landmark[language] : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
};
