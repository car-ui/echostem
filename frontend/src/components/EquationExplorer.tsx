import React, { useEffect, useMemo } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  GitBranch,
  Play,
  RotateCcw,
} from 'lucide-react';
import type { EquationNode, EquationTree, LanguageCode } from '../types/stem';
import { spatialAudio } from '../audio/spatialAudioEngine';
import { speechEngine } from '../audio/speechEngine';
import { prettyLatex } from '../utils/format';

interface EquationExplorerProps {
  equation: EquationTree;
  language: LanguageCode;
  focusedNodeId: string;
  onFocusNode: (nodeId: string) => void;
  onAnnounce: (msg: string) => void;
}

interface IndexedEqNode {
  node: EquationNode;
  parentId: string | null;
  depth: number;
  siblingIndex: number;
  siblings: string[];
}

function indexTree(root: EquationNode): Map<string, IndexedEqNode> {
  const map = new Map<string, IndexedEqNode>();
  const walk = (node: EquationNode, parentId: string | null, depth: number, siblingIndex: number, siblings: string[]) => {
    map.set(node.id, { node, parentId, depth, siblingIndex, siblings });
    const childIds = node.children.map((c) => c.id);
    node.children.forEach((child, idx) => walk(child, node.id, depth + 1, idx, childIds));
  };
  walk(root, null, 0, 0, [root.id]);
  return map;
}

export const EquationExplorer: React.FC<EquationExplorerProps> = ({
  equation,
  language,
  focusedNodeId,
  onFocusNode,
  onAnnounce,
}) => {
  const treeIndex = useMemo(() => indexTree(equation.root), [equation.root]);
  const activeMeta = treeIndex.get(focusedNodeId) || treeIndex.get(equation.root.id)!;
  const activeNode = activeMeta.node;

  const breadcrumbs = useMemo(() => {
    const trail: EquationNode[] = [];
    let cur: IndexedEqNode | undefined = activeMeta;
    while (cur) {
      trail.unshift(cur.node);
      cur = cur.parentId ? treeIndex.get(cur.parentId) : undefined;
    }
    return trail;
  }, [activeMeta, treeIndex]);

  const focusAndSpeak = (nodeId: string) => {
    const meta = treeIndex.get(nodeId);
    if (!meta) return;
    onFocusNode(nodeId);
    spatialAudio.playTreeStep(meta.depth);
    const childHint =
      meta.node.children.length > 0
        ? language === 'hi'
          ? ` इसके ${meta.node.children.length} उप-भाग हैं; अंदर जाने के लिए नीचे का तीर दबाएँ।`
          : ` Contains ${meta.node.children.length} sub-terms; press Down Arrow to drill inside.`
        : '';
    const spoken = `${meta.node.label[language]}. ${meta.node.spoken[language]}.${childHint}`;
    onAnnounce(spoken);
    speechEngine.speak(spoken, language, 0.5);
  };

  const drillDown = () => {
    if (activeNode.children.length === 0) {
      spatialAudio.playBoundaryThud();
      onAnnounce(language === 'hi' ? 'यह सबसे छोटा पद है।' : 'Leaf term — cannot drill deeper.');
      return;
    }
    focusAndSpeak(activeNode.children[0].id);
  };

  const climbUp = () => {
    if (!activeMeta.parentId) {
      spatialAudio.playBoundaryThud();
      onAnnounce(language === 'hi' ? 'आप मुख्य समीकरण पर हैं।' : 'Already at full equation root.');
      return;
    }
    focusAndSpeak(activeMeta.parentId);
  };

  const moveSibling = (delta: number) => {
    const nextIdx = activeMeta.siblingIndex + delta;
    if (nextIdx < 0 || nextIdx >= activeMeta.siblings.length) {
      spatialAudio.playBoundaryThud();
      onAnnounce(language === 'hi' ? 'समान स्तर पर कोई अन्य पद नहीं।' : 'No sibling term in that direction.');
      return;
    }
    focusAndSpeak(activeMeta.siblings[nextIdx]);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        drillDown();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        climbUp();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        moveSibling(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        moveSibling(-1);
      } else if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        focusAndSpeak(activeNode.id);
      } else if (e.key.toLowerCase() === 'p' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        focusAndSpeak(equation.root.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const renderTree = (node: EquationNode, depth = 0) => {
    const isActive = node.id === activeNode.id;
    return (
      <div key={node.id} style={{ marginLeft: `${depth * 16}px` }} className="mt-1.5">
        <button
          type="button"
          onClick={() => focusAndSpeak(node.id)}
          className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-sm transition ${
            isActive
              ? 'border-amber-400 bg-amber-400/15 text-amber-100 font-bold'
              : 'border-slate-700 bg-slate-950/70 text-slate-200 hover:bg-slate-800'
          }`}
        >
          <span className="flex items-center gap-2">
            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-emerald-300">
              {node.kind}
            </span>
            {node.label[language]}
          </span>
          {node.latex_fragment && (
            <span className="font-mono text-xs text-slate-400">{prettyLatex(node.latex_fragment)}</span>
          )}
        </button>
        {node.children.map((child) => renderTree(child, depth + 1))}
      </div>
    );
  };

  return (
    <section
      aria-label={equation.title[language]}
      className="hc-card rounded-2xl border border-slate-700 bg-slate-900/80 p-5 shadow-xl"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-xs font-semibold text-emerald-300 border border-emerald-500/40">
              Hierarchical Equation AST
            </span>
            <span className="text-xs text-slate-400">{equation.figure_ref}</span>
            {equation.validation.sympy_verified && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-300 border border-emerald-500/30">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                SymPy Verified: {equation.validation.sympy_expression}
              </span>
            )}
          </div>
          <h2 className="mt-2 text-xl font-bold text-white">{equation.title[language]}</h2>
          <p className="mt-1 text-sm text-slate-300">{equation.summary[language]}</p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => focusAndSpeak(activeNode.id)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3 py-2 text-sm font-medium text-slate-100 hover:bg-slate-700 border border-slate-600"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Repeat (R)
          </button>
          <button
            type="button"
            onClick={() => focusAndSpeak(equation.root.id)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-sm font-bold text-slate-950 hover:bg-amber-300"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            Read Full Equation (P)
          </button>
        </div>
      </div>

      {/* Breadcrumb Path */}
      <nav aria-label="Equation hierarchy breadcrumb" className="mt-4 flex flex-wrap items-center gap-1.5 text-xs">
        <GitBranch className="h-4 w-4 text-emerald-400 mr-1" aria-hidden="true" />
        {breadcrumbs.map((b, idx) => (
          <React.Fragment key={b.id}>
            <button
              type="button"
              onClick={() => focusAndSpeak(b.id)}
              className={`rounded-md px-2 py-1 ${
                b.id === activeNode.id
                  ? 'bg-amber-400 text-slate-950 font-bold'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {b.label[language]}
            </button>
            {idx < breadcrumbs.length - 1 && <span className="text-slate-500">›</span>}
          </React.Fragment>
        ))}
      </nav>

      <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-xl border border-slate-700 bg-slate-950 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-2">
            Interactive Expression Tree (↑ Parent • ↓ Drill Down • ←/→ Siblings)
          </p>
          {renderTree(equation.root)}
        </div>

        <div className="lg:col-span-5 flex flex-col justify-between gap-4 rounded-xl border border-slate-700 bg-slate-950/90 p-4">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wide text-emerald-300">
              Focused Sub-Expression (Depth {activeMeta.depth})
            </span>
            <h3 className="mt-1 text-lg font-bold text-white">{activeNode.label[language]}</h3>
            {activeNode.latex_fragment && (
              <div className="mt-2 rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 font-mono text-sm text-amber-300">
                {prettyLatex(activeNode.latex_fragment)}
              </div>
            )}
            <p className="mt-3 text-sm leading-relaxed text-slate-200">{activeNode.spoken[language]}</p>
          </div>

          <div className="grid grid-cols-2 gap-2 border-t border-slate-800 pt-3">
            <button
              type="button"
              onClick={climbUp}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700"
            >
              <ArrowUp className="h-4 w-4" aria-hidden="true" />
              Parent (↑)
            </button>
            <button
              type="button"
              onClick={drillDown}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-400 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-300"
            >
              <ArrowDown className="h-4 w-4" aria-hidden="true" />
              Drill In (↓)
            </button>
            <button
              type="button"
              onClick={() => moveSibling(-1)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Prev Term (←)
            </button>
            <button
              type="button"
              onClick={() => moveSibling(1)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700"
            >
              Next Term (→)
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
