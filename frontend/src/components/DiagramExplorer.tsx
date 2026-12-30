import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { CircuitState, DiagramGraph, DiagramNode, LanguageCode } from '../types/stem';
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
    descHi?: string,
    role?: string,
    value?: string
  ) => Promise<void>;
  onCreateEdge?: (payload: {
    from: string;
    to: string;
    edge_type: 'current_flow' | 'electrical_connection' | 'measures_across' | 'contains' | 'anatomical_flow' | 'structural_boundary' | 'optical_ray';
    direction: 'forward' | 'bidirectional';
    relation_en: string;
    relation_hi: string;
    review_state?: 'unchecked' | 'checked' | 'unresolved';
    expected_revision?: number;
  }) => Promise<DiagramGraph>;
  onUpdateEdge?: (
    edgeIndex: number,
    payload: {
      from?: string;
      to?: string;
      edge_type: 'current_flow' | 'electrical_connection' | 'measures_across' | 'contains' | 'anatomical_flow' | 'structural_boundary' | 'optical_ray';
      direction: 'forward' | 'bidirectional';
      relation_en: string;
      relation_hi: string;
      review_state?: 'unchecked' | 'checked' | 'unresolved';
      expected_revision?: number;
    }
  ) => Promise<DiagramGraph>;
  onReverseEdge?: (edgeId: string, expectedRevision?: number) => Promise<DiagramGraph>;
  onDeleteEdge?: (edgeId: string, expectedRevision?: number) => Promise<DiagramGraph>;
  onReloadGraph?: () => Promise<DiagramGraph | null>;
  onCircuitStateChange?: (next: CircuitState) => void;
}

const EDGE_TYPE_HI: Record<string, string> = {
  electrical_connection: 'विद्युत जुड़ाव',
  current_flow: 'धारा प्रवाह',
  measures_across: 'पार्श्वक्रम माप',
  contains: 'समाहित',
  anatomical_flow: 'शारीरिक प्रवाह',
  structural_boundary: 'संरचनात्मक सीमा',
  optical_ray: 'प्रकाश किरण',
};

export const DiagramExplorer: React.FC<Props> = ({
  graph, language, curtainMode, onToggleCurtain, focusedNodeId, onFocusNode, onAnnounce, onVerifyNode, onCreateEdge, onUpdateEdge, onReverseEdge, onDeleteEdge, onReloadGraph, onCircuitStateChange,
}) => {
  const [touring, setTouring] = useState(false);
  const [tourPaused, setTourPaused] = useState(false);
  const [jumpOpen, setJumpOpen] = useState(false);
  // PhET-inspired live state voicing for the bundled NCERT parallel circuit (Fig 11.7)
  const [switchClosed, setSwitchClosed] = useState(true);
  const [branchOn, setBranchOn] = useState<{ r1: boolean; r2: boolean; r3: boolean }>({ r1: true, r2: true, r3: true });
  const tourCancelRef = useRef(false);
  const tourPausedRef = useRef(false);
  const tourRunningRef = useRef(false);
  const touchStartXRef = useRef<number | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const [branchIdx, setBranchIdx] = useState<number>(-1);
  const [lastJunctionId, setLastJunctionId] = useState<string | null>(null);
  const [teacherMode, setTeacherMode] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editEdgeIdx, setEditEdgeIdx] = useState<number | null>(null);
  const [addingEdge, setAddingEdge] = useState(false);
  const [editStartRev, setEditStartRev] = useState<number | undefined>(undefined);
  const [edgeBusy, setEdgeBusy] = useState(false);
  const [conflictDiff, setConflictDiff] = useState<string | null>(null);
  const [deletedUndo, setDeletedUndo] = useState<{
    from: string;
    to: string;
    edge_type: 'current_flow' | 'electrical_connection' | 'measures_across' | 'contains' | 'anatomical_flow' | 'structural_boundary' | 'optical_ray';
    direction: 'forward' | 'bidirectional';
    relation_en: string;
    relation_hi: string;
    review_state: 'unchecked' | 'checked' | 'unresolved';
    label: string;
  } | null>(null);
  const [edgeType, setEdgeType] = useState<'current_flow' | 'electrical_connection' | 'measures_across' | 'contains' | 'anatomical_flow' | 'structural_boundary' | 'optical_ray'>('electrical_connection');
  const [edgeDir, setEdgeDir] = useState<'forward' | 'bidirectional'>('forward');
  const [edgeFrom, setEdgeFrom] = useState('');
  const [edgeTo, setEdgeTo] = useState('');
  const [edgeReviewState, setEdgeReviewState] = useState<'unchecked' | 'checked' | 'unresolved'>('checked');
  const [edgeRelEn, setEdgeRelEn] = useState('');
  const [edgeRelHi, setEdgeRelHi] = useState('');
  const [edgeErr, setEdgeErr] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [editEn, setEditEn] = useState('');
  const [editHi, setEditHi] = useState('');
  const [editDescEn, setEditDescEn] = useState('');
  const [editDescHi, setEditDescHi] = useState('');
  const [editRole, setEditRole] = useState('');
  const [editValue, setEditValue] = useState('');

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
    setEditRole(active.role || '');
    setEditValue(active.value || '');
  }, [active.id, active.label.en, active.label.hi, active.description.en, active.description.hi, active.role, active.value]);
  const index = Math.max(0, graph.nodes.findIndex((n) => n.id === active.id));
  const byId = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n])), [graph.nodes]);
  const outgoing = graph.edges.filter((e) => e.from === active.id || (e.direction === 'bidirectional' && e.to === active.id));
  const incoming = graph.edges.filter((e) => e.to === active.id || (e.direction === 'bidirectional' && e.from === active.id));
  const flagged = (n: DiagramNode) => n.needs_review && !n.teacher_verified;
  const flaggedCount = graph.nodes.filter(flagged).length;

  const statusLabel = (n: DiagramNode) => {
    if (n.teacher_verified && n.verified_at) return t(language, 'verified');
    if (n.needs_review) return t(language, 'needsReview');
    if (!graph.provenance?.provider) return t(language, 'teamPrepared');
    return t(language, 'aiUnchecked');
  };

  const edgeTypeLabel = (et?: string) => {
    if (!et) return '';
    if (language === 'hi') return EDGE_TYPE_HI[et] || et.replace(/_/g, ' ');
    return et.replace(/_/g, ' ');
  };

  // Progressive disclosure (best practice for screen readers):
  // - verbose=false (arrow stepping): short, punchy label + value + position (+ caution only if flagged)
  // - verbose=true (R / Read again): full description, connections, and review status
  const speak = (node: DiagramNode, verbose = false) => {
    const xSide = node.x < 0.4 ? (language === 'hi' ? 'बाएँ' : 'left') : node.x > 0.6 ? (language === 'hi' ? 'दाएँ' : 'right') : language === 'hi' ? 'मध्य' : 'center';
    const ySide = node.y < 0.33 ? (language === 'hi' ? 'ऊपर' : 'top') : node.y > 0.66 ? (language === 'hi' ? 'नीचे' : 'bottom') : language === 'hi' ? 'बीच' : 'middle';
    const side = `${ySide} ${xSide}`;
    let text: string;
    if (!verbose) {
      const val = node.value ? `, ${node.value}` : '';
      const caution = flagged(node) ? ` ${t(language, 'needsReview')}.` : '';
      text = `${node.label[language]}${val}, ${side}.${caution}`;
    } else {
      const fwd: string[] = [];
      const bidir: string[] = [];
      graph.edges
        .filter((e) => e.from === node.id || (e.direction === 'bidirectional' && e.to === node.id))
        .forEach((e) => {
          const otherId = e.from === node.id ? e.to : e.from;
          const tgt = byId.get(otherId)?.label[language];
          if (!tgt) return;
          const et = edgeTypeLabel(e.edge_type);
          const unres = e.review_state === 'unresolved'
            ? (language === 'hi' ? ' [अस्पष्ट — समीक्षा लंबित]' : ' [unresolved — awaiting teacher review]')
            : e.review_state === 'unchecked'
            ? (language === 'hi' ? ' [अजाँचा]' : ' [unchecked]')
            : '';
          const item = (et ? `${et}: ${tgt}` : tgt) + unres;
          if (e.direction === 'bidirectional') bidir.push(item);
          else fwd.push(item);
        });
      const onward = fwd.length ? (language === 'hi' ? ` आगे: ${fwd.join(', ')}।` : ` Leads to: ${fwd.join(', ')}.`) : '';
      const connected = bidir.length ? (language === 'hi' ? ` जुड़ाव: ${bidir.join(', ')}।` : ` Connected to: ${bidir.join(', ')}.`) : '';
      const statusSpoken = ` ${statusLabel(node)}.`;
      text = `${node.label[language]}, ${side}. ${node.description[language]}${onward}${connected}${statusSpoken}`;
    }
    spatialAudio.playNodeEarcon(node.x, node.y, flagged(node));
    onAnnounce(text);
    speechEngine.speak(text, language, node.x);
  };

  const go = (node: DiagramNode, fromJunctionId?: string) => {
    if (fromJunctionId) setLastJunctionId(fromJunctionId);
    setBranchIdx(-1);
    onFocusNode(node.id);
    speak(node, false);
  };

  // Olli-inspired overview-first concise structure summary
  const speakGist = () => {
    const hi = language === 'hi';
    const checkPart = flaggedCount > 0
      ? (hi ? `, ${flaggedCount} की शिक्षक जाँच बाकी` : `, ${flaggedCount} flagged for review`)
      : '';
    const msg = hi
      ? `${graph.title.hi}: ${graph.nodes.length} भाग, ${graph.edges.length} जुड़ाव${checkPart}। दायाँ तीर दबाएँ या O से पूरी भाग सूची खोलें।`
      : `${graph.title.en}: ${graph.nodes.length} parts, ${graph.edges.length} connections${checkPart}. Press Right arrow to step or O for the full parts list.`;
    onAnnounce(msg);
    speechEngine.speak(msg, language, 0.5);
  };

  const announceCircuitChange = (nextClosed: boolean, nextBranch: { r1: boolean; r2: boolean; r3: boolean }, actionLabel: string) => {
    const v = 12;
    const i1 = nextClosed && nextBranch.r1 ? v / 5 : 0;
    const i2 = nextClosed && nextBranch.r2 ? v / 10 : 0;
    const i3 = nextClosed && nextBranch.r3 ? v / 30 : 0;
    const total = i1 + i2 + i3;
    const g = (nextBranch.r1 ? 1 / 5 : 0) + (nextBranch.r2 ? 1 / 10 : 0) + (nextBranch.r3 ? 1 / 30 : 0);
    // Separate branch network Rp across X-Y from open source switch! (Dec 30 Page 2)
    const rpText = g === 0
      ? (language === 'hi' ? 'खुला (कोई शाखा जुड़ी नहीं)' : 'open (no branches connected)')
      : `${(1 / g).toFixed(2)} Ω`;
    const swNote = !nextClosed && g > 0
      ? (language === 'hi' ? ' (मुख्य स्विच खुला: स्रोत से धारा 0 A, X–Y शाखा नेटवर्क अभी भी जुड़ा है)' : ' (main switch open: source current 0 A, X–Y branch network still connected)')
      : '';
    onCircuitStateChange?.({
      switch_closed: nextClosed,
      r1_on: nextBranch.r1,
      r2_on: nextBranch.r2,
      r3_on: nextBranch.r3,
      v,
      r1: 5,
      r2: 10,
      r3: 30,
    });
    const msg = language === 'hi'
      ? `${actionLabel}। स्रोत धारा I = ${total.toFixed(2)} A, X–Y पर तुल्य प्रतिरोध Rp = ${rpText}${swNote}। शाखा धाराएँ: R1 = ${i1.toFixed(2)} A, R2 = ${i2.toFixed(2)} A, R3 = ${i3.toFixed(2)} A।`
      : `${actionLabel}. Source current I = ${total.toFixed(2)} A, equivalent resistance Rp across X–Y = ${rpText}${swNote}. Branches: R1 = ${i1.toFixed(2)} A, R2 = ${i2.toFixed(2)} A, R3 = ${i3.toFixed(2)} A.`;
    onAnnounce(msg);
    speechEngine.speak(msg, language, 0.5);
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

  const stopTour = () => {
    tourCancelRef.current = true;
    tourPausedRef.current = false;
    tourRunningRef.current = false;
    speechEngine.stop();
    setTourPaused(false);
    setTouring(false);
  };

  const togglePauseTour = () => {
    const next = !tourPausedRef.current;
    tourPausedRef.current = next;
    setTourPaused(next);
    if (next) speechEngine.stop();
  };

  useEffect(() => {
    return () => {
      tourCancelRef.current = true;
      tourPausedRef.current = false;
      tourRunningRef.current = false;
      speechEngine.stop();
    };
  }, [graph.id]);

  const waitWhilePaused = async () => {
    while (tourPausedRef.current && !tourCancelRef.current) {
      await new Promise((res) => window.setTimeout(res, 150));
    }
  };

  const tour = async () => {
    if (tourRunningRef.current) return;
    tourRunningRef.current = true;
    tourCancelRef.current = false;
    tourPausedRef.current = false;
    setTourPaused(false);
    setTouring(true);
    try {
      const intro = `${graph.title[language]}. ${graph.summary[language]}`;
      onAnnounce(intro);
      if (speechEngine.enabled) {
        await speechEngine.speak(intro, language, 0.5);
      } else {
        await new Promise((res) => window.setTimeout(res, 1600));
      }
      for (const n of graph.nodes) {
        await waitWhilePaused();
        if (tourCancelRef.current) break;
        onFocusNode(n.id);
        const stepMsg = `${n.label[language]}. ${n.value || ''} ${statusLabel(n)}`.trim();
        onAnnounce(stepMsg);
        spatialAudio.playNodeEarcon(n.x, n.y, flagged(n));
        if (speechEngine.enabled) {
          await speechEngine.speak(stepMsg, language, n.x);
        } else {
          // Give screen readers time to announce without overlapping
          await new Promise((res) => window.setTimeout(res, 2400));
        }
      }
    } finally {
      tourRunningRef.current = false;
      tourPausedRef.current = false;
      setTourPaused(false);
      setTouring(false);
    }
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
      const inExplorer = Boolean(sectionRef.current && sectionRef.current.contains(document.activeElement));
      if (inStage && e.key === 'ArrowRight' && noMod) { e.preventDefault(); step(1); }
      else if (inStage && e.key === 'ArrowLeft' && noMod) { e.preventDefault(); step(-1); }
      else if (inStage && e.key === 'ArrowDown' && noMod) { e.preventDefault(); follow('out'); }
      else if (inStage && e.key === 'ArrowUp' && noMod) { e.preventDefault(); follow('in'); }
      else if (inStage && e.key === 'Home' && noMod && graph.nodes.length) { e.preventDefault(); go(graph.nodes[0]); }
      else if (inStage && e.key === 'End' && noMod && graph.nodes.length) { e.preventDefault(); go(graph.nodes[graph.nodes.length - 1]); }
      else if (inExplorer && k === 'o' && noMod) { e.preventDefault(); setJumpOpen((o) => !o); }
      else if (inExplorer && k === 'g' && noMod) { e.preventDefault(); speakGist(); }
      else if (inExplorer && e.key === 'Enter' && branchIdx >= 0 && branchIdx < outgoing.length && tag !== 'BUTTON' && tag !== 'A') {
        e.preventDefault();
        const edge = outgoing[branchIdx];
        const tgt = byId.get(edge.from === active.id ? edge.to : edge.from);
        if (tgt) go(tgt);
      }
      else if (inExplorer && k === 'r' && noMod) { e.preventDefault(); speak(active, true); }
      else if (inExplorer && k === 'p' && noMod) { e.preventDefault(); if (touring) stopTour(); else tour(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <section ref={sectionRef} className="stack" aria-labelledby="fig-title">
      <header className="figure-head">
        <p className="eyebrow">{localizeCatalogue(graph.figure_ref, language)}</p>
        <h1 id="fig-title">{graph.title[language]}</h1>
        <p style={{ marginTop: '.6rem', maxWidth: '66ch', lineHeight: 1.65 }}>{graph.summary[language]}</p>
      </header>

      <div
        ref={stageRef}
        className="stage"
        role="application"
        tabIndex={0}
        aria-label={
          language === 'hi'
            ? `${graph.title.hi}। तीर कुंजियों से नेविगेट करें, R से दोहराएँ, P से निर्देशित भ्रमण।`
            : `${graph.title.en}. Use arrow keys to navigate, R to repeat, P for guided tour.`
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
              <p style={{ opacity: 0.85 }}>{active.label[language]} · {index + 1}/{graph.nodes.length}</p>
            </div>
          ) : (
            <svg viewBox="-10 -10 170 124" role="group" aria-label={graph.static_alt_text[language]}>
              <defs>
                <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="4.2" markerHeight="4.2" orient="auto">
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
                    x1={a.x * 150}
                    y1={a.y * 100}
                    x2={b.x * 150}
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
                const cx = n.x * 150;
                const cy = n.y * 100;
                const yPos =
                  n.y < 0.14
                    ? cy - 5.4
                    : n.y > 0.78
                    ? (n.x < 0.25 ? cy + 7.4 : cy - 5.4)
                    : cy - 5.4;
                const xPos = n.y > 0.78 && n.x < 0.25 ? Math.max(12, cx) : Math.max(12, Math.min(138, cx));
                return (
                  <g
                    key={n.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`${n.label[language]}${n.value ? ', ' + n.value : ''} — ${statusLabel(n)}`}
                    aria-pressed={on}
                    onClick={() => go(n)}
                    onKeyDown={(ev) => {
                      if (ev.key === 'Enter' || ev.key === ' ') {
                        ev.preventDefault();
                        go(n);
                      }
                    }}
                    style={{ cursor: 'pointer', outline: 'none' }}
                  >
                    {on && <circle className="svg-ring pulse-ring" cx={cx} cy={cy} r="6.4" />}
                    <circle className={`svg-node${on ? ' on' : ''}${flagged(n) ? ' flag' : ''}`} cx={cx} cy={cy} r={on ? 4.0 : 3.2} />
                    <text className={`svg-label${on ? ' on' : ''}`} x={xPos} y={yPos}>
                      {shortLabel(n.label[language], on ? 16 : 14)}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>
        <div className="stage-bar">
          <div className="row" style={{ gap: '.35rem' }}>
            <button type="button" className="btn btn-sm" onClick={() => step(-1)} aria-label={t(language, 'previous')}>← {t(language, 'previous')}</button>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => step(1)} aria-label={t(language, 'next')}>{t(language, 'next')} →</button>
            <button type="button" className="btn btn-sm" aria-keyshortcuts="R" onClick={() => speak(active, true)}>{language === 'hi' ? 'विवरण' : 'Details'}</button>
          </div>
          <span className="meta">
            {graph.nodes.length} {language === 'hi' ? 'भाग' : 'parts'} · {graph.edges.length} {language === 'hi' ? 'जुड़ाव' : 'connections'}
            {flaggedCount > 0 && ` · ${flaggedCount} ${language === 'hi' ? 'जाँच बाकी' : 'to check'}`}
          </span>
          <div className="row">
            <button
              type="button"
              className="btn btn-sm"
              aria-keyshortcuts="G"
              onClick={speakGist}
            >
              {language === 'hi' ? 'संक्षिप्त सार' : 'Overview'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              aria-expanded={jumpOpen}
              aria-keyshortcuts="O"
              onClick={() => setJumpOpen((o) => !o)}
            >
              {language === 'hi' ? 'भाग सूची' : 'Parts list'}
            </button>
            <button type="button" className="btn btn-sm" aria-pressed={curtainMode} aria-keyshortcuts="Control+B" onClick={onToggleCurtain} title={t(language, 'curtainHint')}>
              {t(language, 'curtain')}: {curtainMode ? t(language, 'on') : t(language, 'off')}
            </button>
            {touring && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={togglePauseTour}
              >
                {tourPaused
                  ? (language === 'hi' ? 'जारी रखें' : 'Resume')
                  : (language === 'hi' ? 'रोकें (विराम)' : 'Pause')}
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm"
              aria-keyshortcuts="P"
              onClick={touring ? stopTour : tour}
            >
              {touring ? (language === 'hi' ? 'भ्रमण रोकें' : 'Stop tour') : t(language, 'tour')}
            </button>
          </div>
        </div>
        {jumpOpen && (
          <div className="chips" role="region" aria-label={language === 'hi' ? 'आरेख भाग सूची' : 'Diagram parts jump list'} style={{ padding: '.75rem 1rem', borderTop: '1px solid var(--line)', background: 'var(--surface)' }}>
            {graph.nodes.map((n, i) => (
              <button
                key={`jn-${n.id}`}
                type="button"
                className="chip"
                aria-current={n.id === active.id ? 'true' : undefined}
                onClick={() => { go(n); setJumpOpen(false); }}
              >
                {i + 1}. {n.label[language]}{n.value ? ` (${n.value})` : ''}
              </button>
            ))}
          </div>
        )}
      </div>

      {graph.id === 'elec-parallel-circuit' && (() => {
        const v = 12;
        const i1 = switchClosed && branchOn.r1 ? v / 5 : 0;
        const i2 = switchClosed && branchOn.r2 ? v / 10 : 0;
        const i3 = switchClosed && branchOn.r3 ? v / 30 : 0;
        const total = i1 + i2 + i3;
        const g = (branchOn.r1 ? 1 / 5 : 0) + (branchOn.r2 ? 1 / 10 : 0) + (branchOn.r3 ? 1 / 30 : 0);
        // Separate branch network Rp across X-Y from open source switch (Dec 30 Page 2)
        const rp = g === 0 ? 'open' : `${(1 / g).toFixed(2)} Ω`;
        const hi = language === 'hi';
        return (
          <section className="card stack" aria-label={hi ? 'इंटरएक्टिव परिपथ परीक्षण' : 'Interactive what-if circuit check'}>
            <div className="row-between" style={{ alignItems: 'center', flexWrap: 'wrap', gap: '.5rem' }}>
              <div>
                <p className="eyebrow">{hi ? 'क्या होगा यदि… (चित्र 11.7 · 12 V पार्श्वक्रम मॉडल)' : 'What-if circuit lab (Fig 11.7 · 12 V parallel model)'}</p>
                <p className="meta" aria-live="polite" style={{ marginTop: '.2rem' }}>
                  {hi
                    ? `स्रोत धारा I = ${total.toFixed(2)} A · X–Y पर Rp = ${rp} · R1: ${i1.toFixed(2)} A · R2: ${i2.toFixed(2)} A · R3: ${i3.toFixed(2)} A${!switchClosed && g > 0 ? ' (स्विच खुला — स्रोत धारा 0, नेटवर्क जुड़ा है)' : ''}`
                    : `Source I = ${total.toFixed(2)} A · Rp across X–Y = ${rp} · R1: ${i1.toFixed(2)} A · R2: ${i2.toFixed(2)} A · R3: ${i3.toFixed(2)} A${!switchClosed && g > 0 ? ' (switch open — source 0 A, X–Y network connected)' : ''}`}
                </p>
              </div>
              <div className="row" style={{ gap: '.4rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`btn btn-sm${switchClosed ? ' btn-primary' : ''}`}
                  aria-pressed={switchClosed}
                  onClick={() => {
                    const next = !switchClosed;
                    setSwitchClosed(next);
                    announceCircuitChange(next, branchOn, next ? (hi ? 'कुंजी K बंद की गई' : 'Switch K closed') : (hi ? 'कुंजी K खोली गई' : 'Switch K opened'));
                  }}
                >
                  {hi ? `कुंजी K: ${switchClosed ? 'बंद' : 'खुली'}` : `Switch K: ${switchClosed ? 'Closed' : 'Open'}`}
                </button>
                {([
                  ['r1', 'R1 (5 Ω)'],
                  ['r2', 'R2 (10 Ω)'],
                  ['r3', 'R3 (30 Ω)'],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={`btn btn-sm${branchOn[key] ? '' : ' btn-quiet'}`}
                    aria-pressed={branchOn[key]}
                    onClick={() => {
                      const next = { ...branchOn, [key]: !branchOn[key] };
                      setBranchOn(next);
                      const verb = next[key]
                        ? (hi ? `${label} फिर जोड़ा गया` : `${label} reconnected`)
                        : (hi ? `${label} हटाया गया` : `${label} disconnected`);
                      announceCircuitChange(switchClosed, next, verb);
                    }}
                  >
                    {label}: {branchOn[key] ? (hi ? 'जुड़ा' : 'On') : (hi ? 'हटाया' : 'Off')}
                  </button>
                ))}
                <button
                  type="button"
                  className="btn btn-sm btn-quiet"
                  onClick={() => {
                    const reset = { r1: true, r2: true, r3: true };
                    setSwitchClosed(true);
                    setBranchOn(reset);
                    announceCircuitChange(true, reset, hi ? 'परिपथ रीसेट किया गया' : 'Circuit reset');
                  }}
                >
                  {hi ? 'रीसेट' : 'Reset'}
                </button>
              </div>
            </div>
          </section>
        );
      })()}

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
                        await onVerifyNode(active.id, active.label.en, active.label.hi, active.description.en, active.description.hi, active.role, active.value ?? undefined);
                        onAnnounce(`${active.label[language]}: ${t(language, 'verified')}`);
                      } finally {
                        setVerifying(false);
                      }
                    }}
                  >
                    {verifying ? t(language, 'verifying') : t(language, 'verify')}
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => setEditing(true)}>
                    {language === 'hi' ? 'संपादित करें' : 'Edit'}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="row" style={{ marginTop: '.8rem', flexWrap: 'wrap' }}>
              <span className="meta">
                {active.teacher_verified && active.verified_at
                  ? `✓ ${t(language, 'verified')}`
                  : !graph.provenance?.provider
                  ? `○ ${t(language, 'teamPrepared')}`
                  : `○ ${t(language, 'aiUnchecked')}`}
              </span>
              {onVerifyNode && !editing && (
                <button
                  type="button"
                  className="btn btn-sm btn-quiet"
                  aria-pressed={teacherMode}
                  onClick={() => setTeacherMode((m) => !m)}
                >
                  {teacherMode
                    ? (language === 'hi' ? 'शिक्षक उपकरण बंद करें' : 'Hide teacher tools')
                    : (language === 'hi' ? 'शिक्षक उपकरण' : 'Teacher tools')}
                  {typeof graph.revision === 'number' && ` · v${graph.revision}`}
                </button>
              )}
              {teacherMode && onVerifyNode && !active.teacher_verified && !editing && (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={verifying}
                  onClick={async () => {
                    setVerifying(true);
                    try {
                      await onVerifyNode(active.id, active.label.en, active.label.hi, active.description.en, active.description.hi, active.role, active.value ?? undefined);
                      onAnnounce(`${active.label[language]}: ${t(language, 'verified')}`);
                    } finally {
                      setVerifying(false);
                    }
                  }}
                >
                  {verifying ? t(language, 'verifying') : t(language, 'verify')}
                </button>
              )}
              {teacherMode && onVerifyNode && !editing && (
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
                  await onVerifyNode(
                    active.id,
                    editEn.trim() || active.label.en,
                    editHi.trim() || active.label.hi,
                    editDescEn.trim(),
                    editDescHi.trim(),
                    editRole.trim() || active.role,
                    editValue.trim()
                  );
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
                {language === 'hi' ? 'भूमिका (Role)' : 'Component role'}
                <input type="text" value={editRole} onChange={(e) => setEditRole(e.target.value)} />
              </label>
              <label className="field">
                {language === 'hi' ? 'मान (Value, जैसे 12 V / 5 Ω)' : 'Value (e.g. 12 V / 5 Ω)'}
                <input type="text" value={editValue} onChange={(e) => setEditValue(e.target.value)} />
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
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: '.35rem', flexWrap: 'wrap', gap: '.4rem' }}>
            <p className="eyebrow" style={{ margin: 0 }}>{t(language, 'connectedTo')}</p>
            {teacherMode && onCreateEdge && (
              <button
                type="button"
                className="btn btn-sm btn-quiet"
                onClick={() => {
                  if (addingEdge) {
                    setAddingEdge(false);
                  } else {
                    const other = graph.nodes.find((n) => n.id !== active.id);
                    setAddingEdge(true);
                    setEditEdgeIdx(null);
                    setEditStartRev(graph.revision);
                    setEdgeFrom(active.id);
                    setEdgeTo(other?.id || active.id);
                    setEdgeType('electrical_connection');
                    setEdgeDir('forward');
                    setEdgeReviewState('unchecked');
                    setEdgeRelEn('');
                    setEdgeRelHi('');
                    setEdgeErr(null);
                  }
                }}
              >
                {addingEdge
                  ? (language === 'hi' ? 'रद्द करें' : 'Cancel')
                  : (language === 'hi' ? '+ जुड़ाव जोड़ें' : '+ Add connection')}
              </button>
            )}
          </div>
          {deletedUndo && onCreateEdge && (
            <div role="status" className="note" style={{ marginBottom: '.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
              <span>
                {language === 'hi'
                  ? `हटाया गया जुड़ाव: ${deletedUndo.label}`
                  : `Removed connection: ${deletedUndo.label}`}
              </span>
              <div className="row" style={{ gap: '.35rem' }}>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={edgeBusy}
                  onClick={async () => {
                    if (edgeBusy) return;
                    setEdgeBusy(true);
                    try {
                      const updated = await onCreateEdge({
                        from: deletedUndo.from,
                        to: deletedUndo.to,
                        edge_type: deletedUndo.edge_type,
                        direction: deletedUndo.direction,
                        relation_en: deletedUndo.relation_en,
                        relation_hi: deletedUndo.relation_hi,
                        review_state: deletedUndo.review_state,
                        expected_revision: graph.revision,
                      });
                      setDeletedUndo(null);
                      onAnnounce(
                        language === 'hi'
                          ? `हटाया गया जुड़ाव वापस जोड़ा गया (संस्करण v${updated.revision})।`
                          : `Deleted connection restored (v${updated.revision}).`
                      );
                    } catch (err) {
                      onAnnounce(err instanceof Error ? err.message : 'Could not restore connection.');
                    } finally {
                      setEdgeBusy(false);
                    }
                  }}
                >
                  {language === 'hi' ? 'पूर्ववत करें (Undo)' : 'Undo delete'}
                </button>
                <button type="button" className="btn btn-sm btn-quiet" onClick={() => setDeletedUndo(null)}>
                  {language === 'hi' ? 'बंद करें' : 'Dismiss'}
                </button>
              </div>
            </div>
          )}
          {addingEdge && onCreateEdge && (
            <form
              className="stack"
              style={{ padding: '.6rem', marginBottom: '.5rem', border: '1px solid var(--line-strong)', borderRadius: '8px', background: 'var(--surface-2)', gap: '.4rem' }}
              onSubmit={async (ev) => {
                ev.preventDefault();
                if (edgeBusy) return;
                if (!edgeFrom || !edgeTo || edgeFrom === edgeTo) {
                  setEdgeErr(language === 'hi' ? 'प्रारंभ और अंतिम बिंदु अलग-अलग होने चाहिए।' : 'From and To nodes must be different.');
                  return;
                }
                setEdgeBusy(true);
                setEdgeErr(null);
                try {
                  const updated = await onCreateEdge({
                    from: edgeFrom,
                    to: edgeTo,
                    edge_type: edgeType,
                    direction: edgeDir,
                    relation_en: edgeRelEn.trim() || 'connects to',
                    relation_hi: edgeRelHi.trim() || 'से जुड़ता है',
                    review_state: edgeReviewState,
                    expected_revision: editStartRev ?? graph.revision,
                  });
                  setAddingEdge(false);
                  onAnnounce(
                    language === 'hi'
                      ? `नया जुड़ाव जोड़ा गया (संस्करण v${updated.revision})।`
                      : `Connection added (v${updated.revision}).`
                  );
                } catch (err) {
                  setEdgeErr(err instanceof Error ? err.message : 'Could not add connection.');
                } finally {
                  setEdgeBusy(false);
                }
              }}
            >
              {edgeErr && <p role="alert" className="note note-danger">{edgeErr}</p>}
              <label className="field">
                {language === 'hi' ? 'प्रारंभ बिंदु (From)' : 'From node'}
                <select value={edgeFrom} onChange={(ev) => setEdgeFrom(ev.target.value)} disabled={edgeBusy}>
                  {graph.nodes.map((n) => (
                    <option key={n.id} value={n.id}>{n.label[language]}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                {language === 'hi' ? 'अंतिम बिंदु (To)' : 'To node'}
                <select value={edgeTo} onChange={(ev) => setEdgeTo(ev.target.value)} disabled={edgeBusy}>
                  {graph.nodes.map((n) => (
                    <option key={n.id} value={n.id}>{n.label[language]}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                {language === 'hi' ? 'जुड़ाव प्रकार' : 'Edge type'}
                <select value={edgeType} onChange={(ev) => setEdgeType(ev.target.value as typeof edgeType)} disabled={edgeBusy}>
                  {(['current_flow', 'electrical_connection', 'measures_across', 'anatomical_flow', 'structural_boundary', 'optical_ray', 'contains'] as const).map((et) => (
                    <option key={et} value={et}>{edgeTypeLabel(et)}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                {language === 'hi' ? 'दिशा' : 'Direction'}
                <select value={edgeDir} onChange={(ev) => setEdgeDir(ev.target.value as typeof edgeDir)} disabled={edgeBusy}>
                  <option value="forward">{language === 'hi' ? 'एकदिशीय (आगे)' : 'Forward'}</option>
                  <option value="bidirectional">{language === 'hi' ? 'द्विदिशीय' : 'Bidirectional'}</option>
                </select>
              </label>
              <label className="field">
                {language === 'hi' ? 'समीक्षा स्थिति' : 'Review state'}
                <select value={edgeReviewState} onChange={(ev) => setEdgeReviewState(ev.target.value as typeof edgeReviewState)} disabled={edgeBusy}>
                  <option value="unchecked">{language === 'hi' ? 'अजाँचा' : 'Unchecked'}</option>
                  <option value="checked">{language === 'hi' ? 'जाँचा गया' : 'Checked'}</option>
                  <option value="unresolved">{language === 'hi' ? 'अस्पष्ट / समीक्षा लंबित' : 'Unresolved (awaiting review)'}</option>
                </select>
              </label>
              <label className="field">
                {language === 'hi' ? 'संबंध (English)' : 'Relation (English)'}
                <input type="text" value={edgeRelEn} placeholder="e.g., connects to" onChange={(ev) => setEdgeRelEn(ev.target.value)} disabled={edgeBusy} />
              </label>
              <label className="field">
                {language === 'hi' ? 'संबंध (Hindi)' : 'Relation (Hindi)'}
                <input type="text" value={edgeRelHi} placeholder="उदा., से जुड़ता है" onChange={(ev) => setEdgeRelHi(ev.target.value)} disabled={edgeBusy} />
              </label>
              <div className="row" style={{ flexWrap: 'wrap' }}>
                <button type="submit" className="btn btn-sm btn-primary" disabled={edgeBusy}>
                  {edgeBusy ? (language === 'hi' ? 'सहेजा जा रहा है…' : 'Saving…') : (language === 'hi' ? 'जुड़ाव जोड़ें' : 'Add connection')}
                </button>
                <button type="button" className="btn btn-sm" onClick={() => setAddingEdge(false)} disabled={edgeBusy}>
                  {language === 'hi' ? 'रद्द करें' : 'Cancel'}
                </button>
              </div>
            </form>
          )}
          <div className="links">
            {outgoing.length === 0 && <p className="meta">{t(language, 'endOfBranch')}</p>}
            {outgoing.map((e) => {
              const targetId = e.from === active.id ? e.to : e.from;
              const target = byId.get(targetId);
              const globalIdx = graph.edges.indexOf(e);
              const isEditingThis = editEdgeIdx === globalIdx;
              return target ? (
                <div key={`out-${e.from}-${e.to}-${globalIdx}`} className="stack" style={{ gap: '.35rem' }}>
                  <div className="row" style={{ gap: '.35rem', alignItems: 'stretch' }}>
                    <button type="button" style={{ flex: 1 }} onClick={() => go(target, outgoing.length > 1 ? active.id : undefined)}>
                      <span className="meta">
                        {edgeTypeLabel(e.edge_type)} · {e.relation[language]}
                        {e.review_state === 'unresolved' && (language === 'hi' ? ' · ⚠ समीक्षा लंबित' : ' · ⚠ Unresolved')}
                        {e.review_state === 'checked' && (language === 'hi' ? ' · ✓ जाँचा गया' : ' · ✓ Checked')}
                      </span><br /><strong>{target.label[language]}</strong>
                    </button>
                    {teacherMode && onUpdateEdge && globalIdx >= 0 && (
                      <button
                        type="button"
                        className="btn btn-sm btn-quiet"
                        aria-label={language === 'hi' ? `जुड़ाव संपादित करें: ${target.label.hi}` : `Edit connection to ${target.label.en}`}
                        onClick={() => {
                          if (isEditingThis) {
                            setEditEdgeIdx(null);
                          } else {
                            setAddingEdge(false);
                            setEditEdgeIdx(globalIdx);
                            setEditStartRev(graph.revision);
                            setEdgeFrom(e.from);
                            setEdgeTo(e.to);
                            setEdgeReviewState(e.review_state || 'checked');
                            setEdgeType((e.edge_type || 'electrical_connection') as typeof edgeType);
                            setEdgeDir(e.direction);
                            setEdgeRelEn(e.relation.en);
                            setEdgeRelHi(e.relation.hi);
                            setEdgeErr(null);
                          }
                        }}
                      >
                        {language === 'hi' ? 'बदलें' : 'Edit'}
                      </button>
                    )}
                  </div>
                  {isEditingThis && onUpdateEdge && (
                    <form
                      className="stack"
                      style={{ padding: '.6rem', border: '1px solid var(--line-strong)', borderRadius: '8px', background: 'var(--surface-2)', gap: '.4rem' }}
                      onSubmit={async (ev) => {
                        ev.preventDefault();
                        if (edgeBusy) return;
                        setEdgeBusy(true);
                          setEdgeErr(null);
                          setConflictDiff(null);
                          try {
                            const updated = await onUpdateEdge(globalIdx, {
                              from: edgeFrom || e.from,
                              to: edgeTo || e.to,
                              edge_type: edgeType,
                              direction: edgeDir,
                              relation_en: edgeRelEn.trim() || e.relation.en,
                              relation_hi: edgeRelHi.trim() || e.relation.hi,
                              review_state: edgeReviewState,
                              expected_revision: editStartRev ?? graph.revision,
                            });
                            setEditEdgeIdx(null);
                            onAnnounce(
                              language === 'hi'
                                ? `जुड़ाव सहेजा गया (संस्करण v${updated.revision})।`
                                : `Connection updated (v${updated.revision}).`
                            );
                          } catch (err) {
                            const msg = err instanceof Error ? err.message : 'Could not update connection.';
                            setEdgeErr(msg);
                            if (msg.includes('409') && onReloadGraph) {
                              const fresh = await onReloadGraph();
                              if (fresh) {
                                const srvEdge = e.id ? fresh.edges.find((fe) => fe.id === e.id) : fresh.edges[globalIdx];
                                if (srvEdge) {
                                  const diffs: string[] = [];
                                  if (srvEdge.from !== (edgeFrom || e.from)) diffs.push(`from=${srvEdge.from}`);
                                  if (srvEdge.to !== (edgeTo || e.to)) diffs.push(`to=${srvEdge.to}`);
                                  if (srvEdge.edge_type !== edgeType) diffs.push(`type=${srvEdge.edge_type}`);
                                  if (srvEdge.direction !== edgeDir) diffs.push(`dir=${srvEdge.direction}`);
                                  if ((srvEdge.review_state || 'unchecked') !== edgeReviewState) diffs.push(`review=${srvEdge.review_state || 'unchecked'}`);
                                  setEditStartRev(fresh.revision);
                                  setConflictDiff(
                                    diffs.length > 0
                                      ? `Server v${fresh.revision} changed: ${diffs.join(', ')}. Your draft is kept — review and save again.`
                                      : `Server is now at v${fresh.revision}. Your draft is kept — click Save again to apply.`
                                  );
                                } else {
                                  setConflictDiff(`Server v${fresh.revision} no longer has this connection.`);
                                }
                              }
                            }
                          } finally {
                            setEdgeBusy(false);
                          }
                      }}
                    >
                      {edgeErr && <p role="alert" className="note note-danger">{edgeErr}</p>}
                      {conflictDiff && <p role="status" className="note">{conflictDiff}</p>}
                      <label className="field">
                        {language === 'hi' ? 'प्रारंभ बिंदु (From)' : 'From node'}
                        <select value={edgeFrom} onChange={(ev) => setEdgeFrom(ev.target.value)}>
                          {graph.nodes.map((n) => (
                            <option key={n.id} value={n.id}>{n.label[language]}</option>
                          ))}
                        </select>
                      </label>
                      <label className="field">
                        {language === 'hi' ? 'अंतिम बिंदु (To)' : 'To node'}
                        <select value={edgeTo} onChange={(ev) => setEdgeTo(ev.target.value)}>
                          {graph.nodes.map((n) => (
                            <option key={n.id} value={n.id}>{n.label[language]}</option>
                          ))}
                        </select>
                      </label>
                      <label className="field">
                        {language === 'hi' ? 'समीक्षा स्थिति' : 'Review state'}
                        <select value={edgeReviewState} onChange={(ev) => setEdgeReviewState(ev.target.value as typeof edgeReviewState)}>
                          <option value="checked">{language === 'hi' ? 'जाँचा गया' : 'Checked'}</option>
                          <option value="unchecked">{language === 'hi' ? 'अजाँचा' : 'Unchecked'}</option>
                          <option value="unresolved">{language === 'hi' ? 'अस्पष्ट / समीक्षा लंबित' : 'Unresolved (awaiting review)'}</option>
                        </select>
                      </label>
                      <label className="field">
                        {language === 'hi' ? 'जुड़ाव प्रकार' : 'Edge type'}
                        <select value={edgeType} onChange={(ev) => setEdgeType(ev.target.value as typeof edgeType)}>
                          {(['current_flow', 'electrical_connection', 'measures_across', 'anatomical_flow', 'structural_boundary', 'optical_ray', 'contains'] as const).map((et) => (
                            <option key={et} value={et}>{edgeTypeLabel(et)}</option>
                          ))}
                        </select>
                      </label>
                      <label className="field">
                        {language === 'hi' ? 'दिशा' : 'Direction'}
                        <select value={edgeDir} onChange={(ev) => setEdgeDir(ev.target.value as typeof edgeDir)}>
                          <option value="forward">{language === 'hi' ? 'एकदिशीय (आगे)' : 'Forward'}</option>
                          <option value="bidirectional">{language === 'hi' ? 'द्विदिशीय' : 'Bidirectional'}</option>
                        </select>
                      </label>
                      <label className="field">
                        {language === 'hi' ? 'संबंध (English)' : 'Relation (English)'}
                        <input type="text" value={edgeRelEn} onChange={(ev) => setEdgeRelEn(ev.target.value)} />
                      </label>
                      <label className="field">
                        {language === 'hi' ? 'संबंध (Hindi)' : 'Relation (Hindi)'}
                        <input type="text" value={edgeRelHi} onChange={(ev) => setEdgeRelHi(ev.target.value)} />
                      </label>
                      <div className="row" style={{ flexWrap: 'wrap' }}>
                        <button type="submit" className="btn btn-sm btn-primary" disabled={edgeBusy}>
                          {edgeBusy ? (language === 'hi' ? 'सहेजा जा रहा है…' : 'Saving…') : (language === 'hi' ? 'सहेजें' : 'Save edge')}
                        </button>
                        {e.id && onReverseEdge && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={edgeBusy}
                            onClick={async () => {
                              if (edgeBusy) return;
                              setEdgeBusy(true);
                              setEdgeErr(null);
                              try {
                                const updated = await onReverseEdge(e.id!, editStartRev ?? graph.revision);
                                setEditEdgeIdx(null);
                                onAnnounce(
                                  language === 'hi'
                                    ? `जुड़ाव की दिशा पलटी गई (अजाँचा — संस्करण v${updated.revision})।`
                                    : `Connection reversed (reset to unchecked, v${updated.revision}).`
                                );
                              } catch (err) {
                                setEdgeErr(err instanceof Error ? err.message : 'Could not reverse connection.');
                              } finally {
                                setEdgeBusy(false);
                              }
                            }}
                          >
                            {language === 'hi' ? 'दिशा पलटें' : 'Reverse'}
                          </button>
                        )}
                        {e.id && onDeleteEdge && (
                          <button
                            type="button"
                            className="btn btn-sm btn-quiet"
                            disabled={edgeBusy}
                            onClick={async () => {
                              if (edgeBusy) return;
                              setEdgeBusy(true);
                              setEdgeErr(null);
                              try {
                                const backup = {
                                  from: e.from,
                                  to: e.to,
                                  edge_type: (e.edge_type || 'electrical_connection') as 'current_flow' | 'electrical_connection' | 'measures_across' | 'contains' | 'anatomical_flow' | 'structural_boundary' | 'optical_ray',
                                  direction: e.direction,
                                  relation_en: e.relation.en,
                                  relation_hi: e.relation.hi,
                                  review_state: (e.review_state || 'unchecked') as 'unchecked' | 'checked' | 'unresolved',
                                  label: `${target.label[language]} (${e.relation[language]})`,
                                };
                                const updated = await onDeleteEdge(e.id!, editStartRev ?? graph.revision);
                                setDeletedUndo(backup);
                                setEditEdgeIdx(null);
                                onAnnounce(
                                  language === 'hi'
                                    ? `जुड़ाव हटाया गया (संस्करण v${updated.revision})। पूर्ववत करने के लिए Undo दबाएँ।`
                                    : `Connection removed (v${updated.revision}). Press Undo delete to restore.`
                                );
                              } catch (err) {
                                setEdgeErr(err instanceof Error ? err.message : 'Could not delete connection.');
                              } finally {
                                setEdgeBusy(false);
                              }
                            }}
                          >
                            {language === 'hi' ? 'हटाएँ' : 'Delete'}
                          </button>
                        )}
                        <button type="button" className="btn btn-sm" disabled={edgeBusy} onClick={() => setEditEdgeIdx(null)}>{language === 'hi' ? 'रद्द करें' : 'Cancel'}</button>
                      </div>
                    </form>
                  )}
                </div>
              ) : null;
            })}
          </div>
          {lastJunctionId && lastJunctionId !== active.id && byId.get(lastJunctionId) && (
            <div style={{ marginTop: '.65rem' }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  const j = byId.get(lastJunctionId);
                  if (j) go(j);
                }}
              >
                ↩ {language === 'hi' ? `संधि पर लौटें: ${byId.get(lastJunctionId)!.label.hi}` : `Return to junction: ${byId.get(lastJunctionId)!.label.en}`}
              </button>
            </div>
          )}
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
            <button type="button" className="btn btn-sm btn-quiet" aria-keyshortcuts="R" onClick={() => speak(active, true)}>{language === 'hi' ? 'विवरण पढ़ें (R)' : 'Full details (R)'}</button>
          </div>
        </div>
      </div>
    </section>
  );
};
