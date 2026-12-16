import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Compass,
  EyeOff,
  Play,
  RotateCcw,
  ShieldCheck,
  Volume2,
} from 'lucide-react';
import type { DiagramGraph, DiagramNode, LanguageCode } from '../types/stem';
import { spatialAudio } from '../audio/spatialAudioEngine';
import { speechEngine } from '../audio/speechEngine';
import { shortLabel } from '../utils/format';

interface DiagramExplorerProps {
  graph: DiagramGraph;
  language: LanguageCode;
  curtainMode: boolean;
  focusedNodeId: string;
  onFocusNode: (nodeId: string) => void;
  onAnnounce: (msg: string) => void;
  onVerifyNode?: (nodeId: string, labelEn: string, labelHi: string) => Promise<void>;
}

export const DiagramExplorer: React.FC<DiagramExplorerProps> = ({
  graph,
  language,
  curtainMode,
  focusedNodeId,
  onFocusNode,
  onAnnounce,
  onVerifyNode,
}) => {
  const [tourRunning, setTourRunning] = useState(false);
  const [verifying, setVerifying] = useState(false);

  const activeNode: DiagramNode = useMemo(() => {
    return graph.nodes.find((n) => n.id === focusedNodeId) || graph.nodes[0];
  }, [graph.nodes, focusedNodeId]);

  const activeIndex = useMemo(
    () => Math.max(0, graph.nodes.findIndex((n) => n.id === activeNode.id)),
    [graph.nodes, activeNode.id]
  );

  const nodeById = useMemo(() => {
    const map = new Map<string, DiagramNode>();
    graph.nodes.forEach((n) => map.set(n.id, n));
    return map;
  }, [graph.nodes]);

  const outgoingEdges = useMemo(
    () => graph.edges.filter((e) => e.from === activeNode.id),
    [graph.edges, activeNode.id]
  );

  const incomingEdges = useMemo(
    () => graph.edges.filter((e) => e.to === activeNode.id),
    [graph.edges, activeNode.id]
  );

  const speakNode = (node: DiagramNode) => {
    const panPct = Math.round(spatialAudio.xToPan(node.x) * 100);
    const posLabel =
      panPct < -20
        ? language === 'hi'
          ? 'बाईं ओर'
          : 'on the left'
        : panPct > 20
        ? language === 'hi'
          ? 'दाईं ओर'
          : 'on the right'
        : language === 'hi'
        ? 'मध्य में'
        : 'in the center';

    const label = node.label[language];
    const desc = node.description[language];
    const reviewNote =
      node.needs_review && !node.teacher_verified
        ? language === 'hi'
          ? ' सावधानी: यह लेबल मध्यम विश्वास के कारण शिक्षक सत्यापन के लिए चिह्नित है।'
          : ' Caution: this label has moderate confidence and is flagged for teacher verification.'
        : '';

    const out = graph.edges.filter((e) => e.from === node.id);
    const nextHint =
      out.length > 0
        ? language === 'hi'
          ? ` आगे जुड़ता है: ${out.map((e) => nodeById.get(e.to)?.label.hi || e.to).join(', ')}।`
          : ` Connects onward to: ${out.map((e) => nodeById.get(e.to)?.label.en || e.to).join(', ')}.`
        : '';

    const spoken = `${label}, ${posLabel}. ${desc}${nextHint}${reviewNote}`;
    spatialAudio.playNodeEarcon(node.x, node.y, node.needs_review && !node.teacher_verified);
    onAnnounce(spoken);
    speechEngine.speak(spoken, language, node.x);
  };

  const selectNode = (node: DiagramNode) => {
    onFocusNode(node.id);
    speakNode(node);
  };

  const stepIndex = (delta: number) => {
    const nextIdx = activeIndex + delta;
    if (nextIdx < 0 || nextIdx >= graph.nodes.length) {
      spatialAudio.playBoundaryThud();
      onAnnounce(language === 'hi' ? 'आरेख की सीमा पर पहुँच गए।' : 'Reached diagram boundary.');
      return;
    }
    selectNode(graph.nodes[nextIdx]);
  };

  const followFlow = (dir: 'out' | 'in') => {
    if (dir === 'out') {
      if (outgoingEdges.length === 0) {
        spatialAudio.playBoundaryThud();
        onAnnounce(language === 'hi' ? 'आगे कोई जुड़ा भाग नहीं है।' : 'No outgoing connection from this node.');
        return;
      }
      const nextNode = nodeById.get(outgoingEdges[0].to);
      if (nextNode) selectNode(nextNode);
    } else {
      if (incomingEdges.length === 0) {
        spatialAudio.playBoundaryThud();
        onAnnounce(language === 'hi' ? 'पीछे कोई जुड़ा भाग नहीं है।' : 'No incoming connection to this node.');
        return;
      }
      const prevNode = nodeById.get(incomingEdges[0].from);
      if (prevNode) selectNode(prevNode);
    }
  };

  const playGuidedTour = async () => {
    setTourRunning(true);
    const intro = `${graph.title[language]}. ${graph.summary[language]}`;
    onAnnounce(intro);
    await speechEngine.speak(intro, language, 0.5);
    for (const node of graph.nodes) {
      onFocusNode(node.id);
      spatialAudio.playNodeEarcon(node.x, node.y, node.needs_review && !node.teacher_verified);
      await speechEngine.speak(`${node.label[language]}. ${node.value || ''}`, language, node.x);
    }
    setTourRunning(false);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepIndex(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepIndex(-1);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        followFlow('out');
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        followFlow('in');
      } else if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        speakNode(activeNode);
      } else if (e.key.toLowerCase() === 'p' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        playGuidedTour();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const panValue = spatialAudio.xToPan(activeNode.x);
  const panPercent = Math.round(panValue * 100);

  return (
    <section
      aria-label={graph.title[language]}
      className="hc-card rounded-2xl border border-slate-700 bg-slate-900/80 p-5 shadow-xl"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-cyan-500/20 px-2.5 py-0.5 text-xs font-semibold text-cyan-300 border border-cyan-500/40">
              Diagram Scene Graph
            </span>
            <span className="text-xs text-slate-400">{graph.figure_ref}</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-300 border border-emerald-500/30">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              NetworkX Verified ({graph.nodes.length} nodes, {graph.edges.length} edges)
            </span>
          </div>
          <h2 className="mt-2 text-xl font-bold text-white">{graph.title[language]}</h2>
          <p className="mt-1 text-sm text-slate-300">{graph.summary[language]}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => speakNode(activeNode)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3 py-2 text-sm font-medium text-slate-100 hover:bg-slate-700 border border-slate-600"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Repeat (R)
          </button>
          <button
            type="button"
            onClick={playGuidedTour}
            disabled={tourRunning}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-sm font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-60"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            {tourRunning ? 'Playing Spatial Tour...' : 'Guided Spatial Tour (P)'}
          </button>
        </div>
      </div>

      {/* Interactive Spatial Canvas OR Blindfold Curtain */}
      <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="relative lg:col-span-7 rounded-xl border border-slate-700 bg-slate-950 p-3">
          <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5 font-medium text-cyan-300">
              <Compass className="h-4 w-4" aria-hidden="true" />
              Stereo Pan: {panPercent < -15 ? `Left (${panPercent}%)` : panPercent > 15 ? `Right (+${panPercent}%)` : `Center (${panPercent}%)`}
            </span>
            <span>Use ← / → nodes, ↑ / ↓ follow flow</span>
          </div>

          <div className="relative h-80 w-full overflow-hidden rounded-lg bg-slate-950 border border-slate-800">
            {curtainMode ? (
              <div className="flex h-full flex-col items-center justify-center p-6 text-center bg-black">
                <EyeOff className="h-12 w-12 text-amber-400 mb-3" aria-hidden="true" />
                <p className="text-lg font-bold text-amber-300">
                  Blindfold / Screen Curtain Mode Active (Ctrl + B)
                </p>
                <p className="mt-2 max-w-md text-sm text-slate-300">
                  Visual diagram is hidden so you experience true non-visual spatial navigation. Put on earphones and press Arrow keys to trace nodes by stereo sound and voice.
                </p>
                <p className="mt-4 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-sm font-semibold text-amber-200">
                  Focused: {activeNode.label[language]} ({activeIndex + 1}/{graph.nodes.length})
                </p>
              </div>
            ) : (
              <svg
                viewBox="0 0 100 100"
                className="h-full w-full"
                role="img"
                aria-label={`${graph.title[language]} interactive semantic graph`}
              >
                <defs>
                  <marker
                    id="arrow-edge"
                    viewBox="0 0 10 10"
                    refX="8"
                    refY="5"
                    markerWidth="5"
                    markerHeight="5"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 0 L 10 5 L 0 10 z" fill="#38bdf8" />
                  </marker>
                </defs>

                {/* Stereo Grid Reference */}
                <line x1="50" y1="0" x2="50" y2="100" stroke="#1e293b" strokeDasharray="2 2" strokeWidth="0.4" />
                <text x="4" y="97" fontSize="3.2" fill="#64748b">LEFT EAR</text>
                <text x="43" y="97" fontSize="3.2" fill="#64748b">CENTER</text>
                <text x="78" y="97" fontSize="3.2" fill="#64748b">RIGHT EAR</text>

                {/* Edges */}
                {graph.edges.map((edge, idx) => {
                  const src = nodeById.get(edge.from);
                  const tgt = nodeById.get(edge.to);
                  if (!src || !tgt) return null;
                  const isConnected = edge.from === activeNode.id || edge.to === activeNode.id;
                  return (
                    <line
                      key={`${edge.from}-${edge.to}-${idx}`}
                      x1={src.x * 100}
                      y1={src.y * 100}
                      x2={tgt.x * 100}
                      y2={tgt.y * 100}
                      stroke={isConnected ? '#fbbf24' : '#334155'}
                      strokeWidth={isConnected ? '1.2' : '0.6'}
                      markerEnd="url(#arrow-edge)"
                    />
                  );
                })}

                {/* Nodes */}
                {graph.nodes.map((node) => {
                  const isActive = node.id === activeNode.id;
                  const flagged = node.needs_review && !node.teacher_verified;
                  return (
                    <g
                      key={node.id}
                      onClick={() => selectNode(node)}
                      className="cursor-pointer"
                    >
                      {isActive && (
                        <circle
                          cx={node.x * 100}
                          cy={node.y * 100}
                          r="7.2"
                          fill="none"
                          stroke="#fbbf24"
                          strokeWidth="0.9"
                          strokeDasharray="1.8 1.2"
                        />
                      )}
                      <circle
                        cx={node.x * 100}
                        cy={node.y * 100}
                        r={isActive ? '4.8' : '3.7'}
                        fill={flagged ? '#f97316' : isActive ? '#fbbf24' : '#0ea5e9'}
                        stroke="#020617"
                        strokeWidth="0.8"
                      />
                      <text
                        x={node.x * 100}
                        y={Math.max(6, node.y * 100 - 6)}
                        textAnchor="middle"
                        fontSize="2.8"
                        fontWeight={isActive ? '700' : '500'}
                        fill={isActive ? '#fef08a' : '#e2e8f0'}
                      >
                        {isActive ? node.label[language].slice(0, 30) : shortLabel(node.label[language])}
                      </text>
                    </g>
                  );
                })}
              </svg>
            )}
          </div>

          {/* Stereo Pan Visual Bar */}
          <div className="mt-3 flex items-center gap-2 text-xs text-slate-400">
            <span>L</span>
            <div className="relative h-2 flex-1 rounded-full bg-slate-800">
              <div
                className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-400 shadow"
                style={{ left: `${Math.round(activeNode.x * 100)}%` }}
              />
            </div>
            <span>R</span>
          </div>
        </div>

        {/* Active Node Inspector & Flow Navigation */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-4 rounded-xl border border-slate-700 bg-slate-950/90 p-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-amber-300">
                Active Node ({activeIndex + 1} of {graph.nodes.length})
              </span>
              <span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs font-mono text-slate-300">
                Conf: {Math.round(activeNode.confidence * 100)}%
              </span>
            </div>

            <h3 className="mt-1.5 text-lg font-bold text-white flex items-center gap-2">
              <Volume2 className="h-5 w-5 text-amber-400 shrink-0" aria-hidden="true" />
              {activeNode.label[language]}
            </h3>

            {activeNode.value && (
              <p className="mt-1 inline-block rounded-lg bg-cyan-500/15 px-2.5 py-1 text-xs font-semibold text-cyan-200 border border-cyan-500/30">
                Value: {activeNode.value}
              </p>
            )}

            <p className="mt-3 text-sm leading-relaxed text-slate-200">
              {activeNode.description[language]}
            </p>

            {/* Confidence Flag / Teacher Verification Badge */}
            {activeNode.needs_review && !activeNode.teacher_verified ? (
              <div className="mt-3 rounded-xl border border-orange-500/50 bg-orange-950/50 p-3">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 text-orange-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="text-xs text-orange-100">
                    <p className="font-bold">Flagged for Educator Verification (Responsible AI Gate)</p>
                    <p className="mt-0.5 text-orange-200/90">
                      Extraction confidence is {Math.round(activeNode.confidence * 100)}% (below 80%). Verify so blind learners never receive uncertain labels.
                    </p>
                    {onVerifyNode && (
                      <button
                        type="button"
                        disabled={verifying}
                        onClick={async () => {
                          setVerifying(true);
                          try {
                            await onVerifyNode(activeNode.id, activeNode.label.en, activeNode.label.hi);
                            onAnnounce(`Verified node ${activeNode.label[language]}`);
                          } finally {
                            setVerifying(false);
                          }
                        }}
                        className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-emerald-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-300"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {verifying ? 'Verifying...' : '1-Click Educator Verify'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-emerald-300">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                Verified high-confidence label
              </p>
            )}

            {/* Connections */}
            <div className="mt-4 space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                Connected Pathways (Press ↓ to Follow)
              </p>
              {outgoingEdges.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {outgoingEdges.map((e, i) => {
                    const targetNode = nodeById.get(e.to);
                    if (!targetNode) return null;
                    return (
                      <button
                        key={`${e.to}-${i}`}
                        type="button"
                        onClick={() => selectNode(targetNode)}
                        className="rounded-lg border border-cyan-500/40 bg-cyan-950/50 px-2.5 py-1.5 text-left text-xs text-cyan-100 hover:bg-cyan-900/60"
                      >
                        <span className="text-cyan-400">{e.relation[language]} → </span>
                        <strong>{targetNode.label[language]}</strong>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-slate-500">End of branch.</p>
              )}
            </div>
          </div>

          {/* Step Controls */}
          <div className="flex items-center justify-between gap-2 border-t border-slate-800 pt-3">
            <button
              type="button"
              onClick={() => stepIndex(-1)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-700"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Prev Node (←)
            </button>
            <button
              type="button"
              onClick={() => stepIndex(1)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-3.5 py-2 text-sm font-bold text-slate-950 hover:bg-cyan-400"
            >
              Next Node (→)
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
