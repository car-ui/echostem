import React, { useEffect, useMemo, useState } from 'react';
import type { DiagramGraph, DiagramNode, LanguageCode } from '../types/stem';
import { spatialAudio } from '../audio/spatialAudioEngine';
import { speechEngine } from '../audio/speechEngine';
import { t } from '../i18n';
import { localizeCatalogue, shortLabel } from '../utils/format';

interface Props {
  graph: DiagramGraph;
  language: LanguageCode;
  curtainMode: boolean;
  onToggleCurtain: () => void;
  focusedNodeId: string;
  onFocusNode: (id: string) => void;
  onAnnounce: (msg: string) => void;
  onVerifyNode?: (nodeId: string, labelEn: string, labelHi: string) => Promise<void>;
}

export const DiagramExplorer: React.FC<Props> = ({
  graph, language, curtainMode, onToggleCurtain, focusedNodeId, onFocusNode, onAnnounce, onVerifyNode,
}) => {
  const [touring, setTouring] = useState(false);
  const [verifying, setVerifying] = useState(false);

  const active: DiagramNode = useMemo(
    () => graph.nodes.find((n) => n.id === focusedNodeId) || graph.nodes[0],
    [graph.nodes, focusedNodeId]
  );
  const index = Math.max(0, graph.nodes.findIndex((n) => n.id === active.id));
  const byId = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n])), [graph.nodes]);
  const outgoing = graph.edges.filter((e) => e.from === active.id);
  const incoming = graph.edges.filter((e) => e.to === active.id);
  const flagged = (n: DiagramNode) => n.needs_review && !n.teacher_verified;
  const flaggedCount = graph.nodes.filter(flagged).length;

  const speak = (node: DiagramNode) => {
    const side = node.x < 0.4 ? (language === 'hi' ? 'बाईं ओर' : 'on the left') : node.x > 0.6 ? (language === 'hi' ? 'दाईं ओर' : 'on the right') : language === 'hi' ? 'बीच में' : 'in the middle';
    const next = graph.edges.filter((e) => e.from === node.id).map((e) => byId.get(e.to)?.label[language]).filter(Boolean);
    const onward = next.length ? (language === 'hi' ? ` आगे: ${next.join(', ')}।` : ` Leads to: ${next.join(', ')}.`) : '';
    const caution = flagged(node)
      ? language === 'hi' ? ' सावधानी: इस लेबल की शिक्षक द्वारा पुष्टि बाकी है।' : ' Caution: this label has not been confirmed by an educator yet.'
      : '';
    const text = `${node.label[language]}, ${side}. ${node.description[language]}${onward}${caution}`;
    spatialAudio.playNodeEarcon(node.x, node.y, flagged(node));
    onAnnounce(text);
    speechEngine.speak(text, language, node.x);
  };

  const go = (node: DiagramNode) => {
    onFocusNode(node.id);
    speak(node);
  };

  const step = (d: number) => {
    const n = index + d;
    if (n < 0 || n >= graph.nodes.length) {
      spatialAudio.playBoundaryThud();
      onAnnounce(language === 'hi' ? 'आरेख की सीमा।' : 'Edge of the diagram.');
      return;
    }
    go(graph.nodes[n]);
  };

  const follow = (dir: 'out' | 'in') => {
    const list = dir === 'out' ? outgoing : incoming;
    if (!list.length) {
      spatialAudio.playBoundaryThud();
      onAnnounce(dir === 'out' ? (language === 'hi' ? 'आगे कोई जुड़ाव नहीं।' : 'Nothing further along.') : language === 'hi' ? 'पीछे कोई जुड़ाव नहीं।' : 'Nothing leads into this.');
      return;
    }
    const target = byId.get(dir === 'out' ? list[0].to : list[0].from);
    if (target) go(target);
  };

  const tour = async () => {
    setTouring(true);
    const intro = `${graph.title[language]}. ${graph.summary[language]}`;
    onAnnounce(intro);
    await speechEngine.speak(intro, language, 0.5);
    for (const n of graph.nodes) {
      onFocusNode(n.id);
      spatialAudio.playNodeEarcon(n.x, n.y, flagged(n));
      await speechEngine.speak(`${n.label[language]}. ${n.value || ''}`, language, n.x);
    }
    setTouring(false);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const k = e.key.toLowerCase();
      if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); follow('out'); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); follow('in'); }
      else if (k === 'r' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); speak(active); }
      else if (k === 'p' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); tour(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <section className="stack" aria-labelledby="fig-title">
      <header className="figure-head">
        <p className="eyebrow">{localizeCatalogue(graph.figure_ref, language)}</p>
        <h2 id="fig-title">{graph.title[language]}</h2>
        <p style={{ marginTop: '.4rem', maxWidth: '46rem' }}>{graph.summary[language]}</p>
      </header>

      <div className="stage">
        <div className="stage-canvas">
          {curtainMode ? (
            <div className="curtain">
              <h3>{t(language, 'curtain')}</h3>
              <p>{t(language, 'curtainHint')}.</p>
              <p style={{ opacity: 0.85 }}>{active.label[language]} · {index + 1}/{graph.nodes.length}</p>
            </div>
          ) : (
            <svg viewBox="0 0 100 100" role="img" aria-label={graph.static_alt_text[language]}>
              <defs>
                <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="4" markerHeight="4" orient="auto">
                  <path d="M0 0L10 5L0 10z" fill="currentColor" />
                </marker>
              </defs>
              {graph.edges.map((e, i) => {
                const a = byId.get(e.from), b = byId.get(e.to);
                if (!a || !b) return null;
                const on = e.from === active.id || e.to === active.id;
                return <line key={i} className={`svg-edge${on ? ' on' : ''}`} x1={a.x * 100} y1={a.y * 100} x2={b.x * 100} y2={b.y * 100} style={{ color: on ? 'var(--accent)' : 'var(--line-strong)' }} markerEnd="url(#arr)" />;
              })}
              {graph.nodes.map((n) => {
                const on = n.id === active.id;
                const yPos = n.y > 0.78 ? n.y * 100 - 5 : n.y < 0.16 ? n.y * 100 + 7.5 : n.y * 100 - 5.2;
                return (
                  <g key={n.id} onClick={() => go(n)}>
                    {on && <circle className="svg-ring" cx={n.x * 100} cy={n.y * 100} r="5.5" />}
                    <circle className={`svg-node${on ? ' on' : ''}${flagged(n) ? ' flag' : ''}`} cx={n.x * 100} cy={n.y * 100} r={on ? 3.4 : 2.6} />
                    <text className={`svg-label${on ? ' on' : ''}`} x={Math.max(12, Math.min(88, n.x * 100))} y={Math.max(5.5, Math.min(96, yPos))}>
                      {on ? n.label[language].slice(0, 32) : shortLabel(n.label[language], 17)}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>
        <div className="stage-bar">
          <span className="meta">
            {graph.nodes.length} {language === 'hi' ? 'भाग' : 'parts'} · {graph.edges.length} {language === 'hi' ? 'जुड़ाव' : 'connections'}
            {flaggedCount > 0 && ` · ${flaggedCount} ${language === 'hi' ? 'जाँच बाकी' : 'to check'}`}
          </span>
          <div className="row">
            <button type="button" className="btn btn-sm" aria-pressed={curtainMode} aria-keyshortcuts="Control+B" onClick={onToggleCurtain} title={t(language, 'curtainHint')}>
              {t(language, 'curtain')}: {curtainMode ? t(language, 'on') : t(language, 'off')}
            </button>
            <button type="button" className="btn btn-sm" aria-keyshortcuts="P" disabled={touring} onClick={tour}>{t(language, 'tour')}</button>
          </div>
        </div>
      </div>

      <div className="card focus-card">
        <div>
          <p className="eyebrow">{t(language, 'nowFocused')} · {index + 1}/{graph.nodes.length}</p>
          <h3 style={{ marginTop: '.2rem' }}>{active.label[language]}</h3>
          {active.value && <p className="meta" style={{ marginTop: '.15rem' }}>{active.value}</p>}
          <p style={{ marginTop: '.6rem' }}>{active.description[language]}</p>
          <div className="panbar" aria-hidden="true"><i style={{ left: `${active.x * 100}%` }} /></div>
          <p className="meta" style={{ fontSize: '.8rem' }}>{language === 'hi' ? 'बायाँ कान' : 'Left ear'} ← → {language === 'hi' ? 'दायाँ कान' : 'Right ear'}</p>

          {flagged(active) ? (
            <div className="note note-warn" style={{ marginTop: '.9rem' }}>
              <strong>{t(language, 'needsReview')}.</strong> {t(language, 'needsReviewBody', { pct: Math.round(active.confidence * 100) })}
              {onVerifyNode && (
                <div style={{ marginTop: '.6rem' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={verifying}
                    onClick={async () => {
                      setVerifying(true);
                      try {
                        await onVerifyNode(active.id, active.label.en, active.label.hi);
                        onAnnounce(`${active.label[language]}: ${t(language, 'verified')}`);
                      } finally {
                        setVerifying(false);
                      }
                    }}
                  >
                    {verifying ? t(language, 'verifying') : t(language, 'verify')}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <p className="meta" style={{ marginTop: '.8rem' }}>✓ {t(language, 'verified')}</p>
          )}
        </div>

        <div>
          <p className="eyebrow">{t(language, 'connectedTo')}</p>
          <div className="links">
            {outgoing.length === 0 && <p className="meta">{t(language, 'endOfBranch')}</p>}
            {outgoing.map((e, i) => {
              const target = byId.get(e.to);
              return target ? (
                <button key={i} type="button" onClick={() => go(target)}>
                  <span className="meta">{e.relation[language]}</span><br /><strong>{target.label[language]}</strong>
                </button>
              ) : null;
            })}
          </div>
          <div className="row" style={{ marginTop: '1rem' }}>
            <button type="button" className="btn btn-sm" onClick={() => step(-1)}>← {t(language, 'previous')}</button>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => step(1)}>{t(language, 'next')} →</button>
            <button type="button" className="btn btn-sm btn-quiet" aria-keyshortcuts="R" onClick={() => speak(active)}>{t(language, 'repeat')}</button>
          </div>
        </div>
      </div>
    </section>
  );
};
