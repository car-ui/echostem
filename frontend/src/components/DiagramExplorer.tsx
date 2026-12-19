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
  onVerifyNode?: (
    nodeId: string,
    labelEn: string,
    labelHi: string,
    descEn?: string,
    descHi?: string
  ) => Promise<void>;
}

export const DiagramExplorer: React.FC<Props> = ({
  graph, language, curtainMode, onToggleCurtain, focusedNodeId, onFocusNode, onAnnounce, onVerifyNode,
}) => {
  const [touring, setTouring] = useState(false);
  const [branchIdx, setBranchIdx] = useState<number>(-1);
  const [verifying, setVerifying] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editEn, setEditEn] = useState('');
  const [editHi, setEditHi] = useState('');
  const [editDescEn, setEditDescEn] = useState('');
  const [editDescHi, setEditDescHi] = useState('');

  const active: DiagramNode = useMemo(
    () => graph.nodes.find((n) => n.id === focusedNodeId) || graph.nodes[0],
    [graph.nodes, focusedNodeId]
  );

  useEffect(() => {
    setEditing(false);
    setBranchIdx(-1);
    setEditEn(active.label.en);
    setEditHi(active.label.hi);
    setEditDescEn(active.description.en);
    setEditDescHi(active.description.hi);
  }, [active.id, active.label.en, active.label.hi, active.description.en, active.description.hi]);
  const index = Math.max(0, graph.nodes.findIndex((n) => n.id === active.id));
  const byId = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n])), [graph.nodes]);
  const outgoing = graph.edges.filter((e) => e.from === active.id);
  const incoming = graph.edges.filter((e) => e.to === active.id);
  const flagged = (n: DiagramNode) => n.needs_review && !n.teacher_verified;
  const flaggedCount = graph.nodes.filter(flagged).length;

  const edgeTypeLabel = (et?: string) => {
    if (!et) return '';
    return et.replace(/_/g, ' ');
  };

  const speak = (node: DiagramNode) => {
    const xSide = node.x < 0.4 ? (language === 'hi' ? 'बाएँ' : 'left') : node.x > 0.6 ? (language === 'hi' ? 'दाएँ' : 'right') : language === 'hi' ? 'मध्य' : 'center';
    const ySide = node.y < 0.33 ? (language === 'hi' ? 'ऊपर' : 'top') : node.y > 0.66 ? (language === 'hi' ? 'नीचे' : 'bottom') : language === 'hi' ? 'बीच' : 'middle';
    const side = `${ySide} ${xSide}`;
    const next = graph.edges
      .filter((e) => e.from === node.id)
      .map((e) => {
        const tgt = byId.get(e.to)?.label[language];
        if (!tgt) return '';
        const et = edgeTypeLabel(e.edge_type);
        return et ? `${et}: ${tgt}` : tgt;
      })
      .filter(Boolean);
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
    if (dir === 'out' && list.length > 1) {
      const nextIdx = (branchIdx + 1) % list.length;
      setBranchIdx(nextIdx);
      const edge = list[nextIdx];
      const tgt = byId.get(edge.to);
      if (tgt) {
        const msg = t(language, 'branchHint', {
          idx: nextIdx + 1,
          total: list.length,
          label: `${tgt.label[language]} (${edgeTypeLabel(edge.edge_type)})`,
        });
        spatialAudio.playNodeEarcon(tgt.x, tgt.y, flagged(tgt));
        onAnnounce(msg);
        speechEngine.speak(msg, language, tgt.x);
      }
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
      else if (e.key === 'Enter' && branchIdx >= 0 && branchIdx < outgoing.length && tag !== 'BUTTON' && tag !== 'A') {
        e.preventDefault();
        const tgt = byId.get(outgoing[branchIdx].to);
        if (tgt) go(tgt);
      }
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

      <div
        className="stage"
        role="application"
        tabIndex={0}
        aria-label={
          language === 'hi'
            ? `${graph.title.hi}। तीर कुंजियों से नेविगेट करें, R से दोहराएँ, P से निर्देशित भ्रमण।`
            : `${graph.title.en}. Use arrow keys to navigate, R to repeat, P for guided tour.`
        }
      >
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
                const isNonFlow = e.edge_type === 'measures_across' || e.edge_type === 'structural_boundary';
                return (
                  <line
                    key={i}
                    className={`svg-edge${on ? ' on' : ''}`}
                    x1={a.x * 100}
                    y1={a.y * 100}
                    x2={b.x * 100}
                    y2={b.y * 100}
                    strokeDasharray={isNonFlow ? '2 1.5' : undefined}
                    style={{ color: on ? 'var(--accent)' : 'var(--line-strong)' }}
                    markerStart={!isNonFlow && e.direction === 'bidirectional' ? 'url(#arr)' : undefined}
                    markerEnd={!isNonFlow ? 'url(#arr)' : undefined}
                  />
                );
              })}
              {graph.nodes.map((n) => {
                const on = n.id === active.id;
                const yPos = n.y < 0.14 ? 4.2 : n.y > 0.78 ? n.y * 100 - 5 : n.y * 100 - 5.2;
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
              {onVerifyNode && !editing && (
                <div className="row" style={{ marginTop: '.6rem' }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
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
                  <button type="button" className="btn btn-sm" onClick={() => setEditing(true)}>
                    {language === 'hi' ? 'लेबल संपादित करें' : 'Edit label'}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="row" style={{ marginTop: '.8rem' }}>
              <span className="meta">✓ {t(language, 'verified')}</span>
              {onVerifyNode && !editing && (
                <button type="button" className="btn btn-sm btn-quiet" onClick={() => setEditing(true)}>
                  {language === 'hi' ? 'संपादित करें' : 'Edit'}
                </button>
              )}
            </div>
          )}

          {onVerifyNode && editing && (
            <form
              className="stack"
              style={{ marginTop: '.8rem', padding: '.8rem', border: '1px solid var(--line-strong)', borderRadius: '8px', background: 'var(--surface-2)' }}
              onSubmit={async (e) => {
                e.preventDefault();
                setVerifying(true);
                setEditError(null);
                try {
                  await onVerifyNode(active.id, editEn.trim() || active.label.en, editHi.trim() || active.label.hi, editDescEn.trim(), editDescHi.trim());
                  setEditing(false);
                  onAnnounce(`${editEn}: ${t(language, 'verified')}`);
                } catch (err) {
                  const msg = err instanceof Error ? err.message : (language === 'hi' ? 'सहेजने में त्रुटि आई।' : 'Could not save changes.');
                  setEditError(msg);
                } finally {
                  setVerifying(false);
                }
              }}
            >
              {editError && <p role="alert" className="note note-danger">{editError}</p>}
              <label className="field">
                {language === 'hi' ? 'अंग्रेज़ी लेबल (English)' : 'Label (English)'}
                <input type="text" value={editEn} onChange={(e) => setEditEn(e.target.value)} />
              </label>
              <label className="field">
                {language === 'hi' ? 'हिंदी लेबल (Hindi)' : 'Label (Hindi)'}
                <input type="text" value={editHi} onChange={(e) => setEditHi(e.target.value)} />
              </label>
              <label className="field">
                {language === 'hi' ? 'विवरण (English)' : 'Description (English)'}
                <input type="text" value={editDescEn} onChange={(e) => setEditDescEn(e.target.value)} />
              </label>
              <label className="field">
                {language === 'hi' ? 'विवरण (Hindi)' : 'Description (Hindi)'}
                <input type="text" value={editDescHi} onChange={(e) => setEditDescHi(e.target.value)} />
              </label>
              <div className="row">
                <button type="submit" className="btn btn-sm btn-primary" disabled={verifying}>
                  {verifying ? t(language, 'verifying') : language === 'hi' ? 'सहेजें व पुष्टि करें' : 'Save & verify'}
                </button>
                <button type="button" className="btn btn-sm" onClick={() => setEditing(false)}>
                  {language === 'hi' ? 'रद्द करें' : 'Cancel'}
                </button>
              </div>
            </form>
          )}
        </div>

        <div>
          <p className="eyebrow">{t(language, 'connectedTo')}</p>
          <div className="links">
            {outgoing.length === 0 && <p className="meta">{t(language, 'endOfBranch')}</p>}
            {outgoing.map((e) => {
              const target = byId.get(e.to);
              return target ? (
                <button key={`out-${e.from}-${e.to}`} type="button" onClick={() => go(target)}>
                  <span className="meta">{e.relation[language]}</span><br /><strong>{target.label[language]}</strong>
                </button>
              ) : null;
            })}
          </div>
          {incoming.length > 0 && (
            <>
              <p className="eyebrow" style={{ marginTop: '.9rem' }}>{language === 'hi' ? 'पीछे से जुड़ा हुआ' : 'Comes from'}</p>
              <div className="links">
                {incoming.map((e) => {
                  const src = byId.get(e.from);
                  return src ? (
                    <button key={`in-${e.from}-${e.to}`} type="button" onClick={() => go(src)}>
                      <strong>{src.label[language]}</strong> <span className="meta">({e.relation[language]})</span>
                    </button>
                  ) : null;
                })}
              </div>
            </>
          )}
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
