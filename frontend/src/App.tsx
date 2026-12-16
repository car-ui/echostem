import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Contrast,
  Eye,
  EyeOff,
  FileUp,
  Headphones,
  Languages,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { fetchChapterPacks, fetchHealth, verifyNodeLabel } from './api/client';
import { speechEngine } from './audio/speechEngine';
import { spatialAudio } from './audio/spatialAudioEngine';
import { AuditBenchmarkLab } from './components/AuditBenchmarkLab';
import { CompilerStudio } from './components/CompilerStudio';
import { DiagramExplorer } from './components/DiagramExplorer';
import { EquationExplorer } from './components/EquationExplorer';
import { PlotExplorer } from './components/PlotExplorer';
import { SocraticTutorPanel } from './components/SocraticTutorPanel';
import type { ChapterPack, LanguageCode, StemElement } from './types/stem';

type TabId = 'explorer' | 'compiler' | 'audit';

export function App() {
  const [packs, setPacks] = useState<ChapterPack[]>([]);
  const [selectedPackId, setSelectedPackId] = useState<string>('');
  const [selectedElementId, setSelectedElementId] = useState<string>('');
  const [customElement, setCustomElement] = useState<StemElement | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('explorer');

  const [language, setLanguage] = useState<LanguageCode>('en');
  const [curtainMode, setCurtainMode] = useState(false);
  const [highContrast, setHighContrast] = useState(false);
  const [fontScale, setFontScale] = useState(1);
  const [fromOfflineCache, setFromOfflineCache] = useState(false);
  const [llmProvider, setLlmProvider] = useState<string>('loading...');
  const [ariaAnnouncement, setAriaAnnouncement] = useState('Welcome to EchoSTEM. Press Arrow keys to explore, L to switch Hindi or English, Ctrl+B for Blindfold Curtain mode.');

  // Focus state synced between Explorer and Context-Locked Tutor
  const [focusedNodeId, setFocusedNodeId] = useState<string>('');
  const [focusedPointIdx, setFocusedPointIdx] = useState<number>(0);

  useEffect(() => {
    document.documentElement.style.setProperty('--font-scale', String(fontScale));
  }, [fontScale]);

  useEffect(() => {
    let mounted = true;
    fetchChapterPacks().then(({ packs: loaded, fromOfflineCache: offline }) => {
      if (!mounted) return;
      setPacks(loaded);
      setFromOfflineCache(offline);
      if (loaded.length > 0) {
        setSelectedPackId(loaded[0].id);
        setSelectedElementId(loaded[0].elements[0].id);
      }
    });
    fetchHealth()
      .then((h) => {
        if (mounted) setLlmProvider(h.llm_provider);
      })
      .catch(() => {
        if (mounted) setLlmProvider('offline-cache');
      });
    return () => {
      mounted = false;
    };
  }, []);

  const activePack = useMemo(
    () => packs.find((p) => p.id === selectedPackId) || packs[0] || null,
    [packs, selectedPackId]
  );

  const activeElement: StemElement | null = useMemo(() => {
    if (customElement) return customElement;
    if (!activePack) return null;
    return activePack.elements.find((e) => e.id === selectedElementId) || activePack.elements[0] || null;
  }, [customElement, activePack, selectedElementId]);

  // Reset node focus when element changes
  useEffect(() => {
    if (!activeElement) return;
    if (activeElement.type === 'diagram_graph') {
      setFocusedNodeId(activeElement.nodes[0]?.id || '');
    } else if (activeElement.type === 'equation_tree') {
      setFocusedNodeId(activeElement.root.id);
    } else {
      setFocusedPointIdx(0);
      setFocusedNodeId('pt_0');
    }
  }, [activeElement?.id]);

  // Global accessibility shortcuts: L (language toggle), Ctrl+B (Screen Curtain Mode)
  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (e.ctrlKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setCurtainMode((prev) => {
          const next = !prev;
          const msg = next
            ? 'Blindfold Screen Curtain Mode enabled. Diagram hidden for pure audio exploration.'
            : 'Screen Curtain Mode disabled. Visual view restored.';
          setAriaAnnouncement(msg);
          speechEngine.speak(msg, language, 0.5);
          return next;
        });
        return;
      }
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key.toLowerCase() === 'l' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setLanguage((prev) => {
          const next = prev === 'en' ? 'hi' : 'en';
          const msg = next === 'hi' ? 'भाषा हिंदी में बदल गई है।' : 'Language switched to Indian English.';
          setAriaAnnouncement(msg);
          speechEngine.speak(msg, next, 0.5);
          return next;
        });
      }
    };
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, [language]);

  const focusedLabel = useMemo(() => {
    if (!activeElement) return '';
    if (activeElement.type === 'diagram_graph') {
      return activeElement.nodes.find((n) => n.id === focusedNodeId)?.label[language] || activeElement.title[language];
    }
    if (activeElement.type === 'plot_series') {
      const pt = activeElement.points[focusedPointIdx] || activeElement.points[0];
      return `Point (${pt.x}, ${pt.y})`;
    }
    return activeElement.title[language];
  }, [activeElement, focusedNodeId, focusedPointIdx, language]);

  const handleVerifyNode = async (nodeId: string, labelEn: string, labelHi: string) => {
    if (!activePack || !activeElement || activeElement.type !== 'diagram_graph') return;
    const updatedGraph = await verifyNodeLabel(activePack.id, activeElement.id, nodeId, {
      label_en: labelEn,
      label_hi: labelHi,
      teacher_verified: true,
    });
    setPacks((prev) =>
      prev.map((pack) =>
        pack.id !== activePack.id
          ? pack
          : {
              ...pack,
              elements: pack.elements.map((el) => (el.id === updatedGraph.id ? updatedGraph : el)),
            }
      )
    );
  };

  return (
    <div className={`min-h-screen bg-slate-950 text-slate-100 ${highContrast ? 'high-contrast-mode' : ''}`}>
      {/* WCAG Skip Link */}
      <a
        href="#main-workspace"
        className="sr-only-focusable fixed top-2 left-2 z-50 rounded-lg bg-amber-400 px-4 py-2 font-bold text-slate-950"
      >
        Skip to Main STEM Workspace
      </a>

      {/* ARIA Live Region for Screen Readers (NVDA / TalkBack / VoiceOver) */}
      <div role="status" aria-live="assertive" aria-atomic="true" className="sr-only">
        {ariaAnnouncement}
      </div>

      {/* Top Navigation & Accessibility Control Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-cyan-400 text-slate-950 shadow-lg">
              <Headphones className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-white">
                EchoSTEM <span className="text-xs font-medium text-amber-300">GHCI 27</span>
              </h1>
              <p className="text-xs text-slate-400">
                Spatial-Audio & Semantic Graph STEM Navigator
              </p>
            </div>
          </div>

          {/* Accessibility Quick Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const next = language === 'en' ? 'hi' : 'en';
                setLanguage(next);
                const msg = next === 'hi' ? 'भाषा हिंदी में बदल गई है।' : 'Language switched to Indian English.';
                setAriaAnnouncement(msg);
                speechEngine.speak(msg, next, 0.5);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-950/60 px-3 py-1.5 text-xs font-bold text-cyan-200 hover:bg-cyan-900"
            >
              <Languages className="h-4 w-4" aria-hidden="true" />
              {language === 'en' ? 'English (en-IN)' : 'हिंदी (hi-IN)'} [L]
            </button>

            <button
              type="button"
              onClick={() => setCurtainMode((c) => !c)}
              aria-pressed={curtainMode}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold ${
                curtainMode
                  ? 'border-amber-400 bg-amber-400 text-slate-950'
                  : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
              }`}
            >
              {curtainMode ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
              Curtain Mode [Ctrl+B]
            </button>

            <button
              type="button"
              onClick={() => setHighContrast((h) => !h)}
              aria-pressed={highContrast}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
              title="Toggle AAA High Contrast"
            >
              <Contrast className="h-4 w-4" aria-hidden="true" />
              AAA
            </button>

            <div className="inline-flex items-center rounded-xl border border-slate-700 bg-slate-900 text-xs">
              <button
                type="button"
                onClick={() => setFontScale((s) => Math.max(0.9, Number((s - 0.1).toFixed(1))))}
                className="px-2 py-1.5 font-bold hover:bg-slate-800 rounded-l-xl"
                aria-label="Decrease font size"
              >
                A-
              </button>
              <button
                type="button"
                onClick={() => setFontScale((s) => Math.min(1.5, Number((s + 0.1).toFixed(1))))}
                className="px-2 py-1.5 font-bold hover:bg-slate-800 rounded-r-xl border-l border-slate-700"
                aria-label="Increase font size"
              >
                A+
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                speechEngine.stop();
                spatialAudio.stopSweep();
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-rose-300 hover:bg-slate-800"
              aria-label="Mute all audio immediately"
            >
              <VolumeX className="h-4 w-4" aria-hidden="true" />
              Stop Audio
            </button>

            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                fromOfflineCache
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'bg-emerald-500/15 text-emerald-300'
              }`}
              title={`Active LLM provider: ${llmProvider}`}
            >
              {fromOfflineCache ? <WifiOff className="h-3.5 w-3.5" /> : <Wifi className="h-3.5 w-3.5" />}
              {fromOfflineCache ? 'Offline PWA' : `Online (${llmProvider})`}
            </span>
          </div>
        </div>

        {/* Primary Mode Tabs */}
        <nav aria-label="Main workspace tabs" className="mx-auto flex max-w-7xl gap-2 px-4 pb-3">
          {[
            { id: 'explorer' as TabId, label: '1. Spatial-Audio Explorer', icon: BookOpen },
            { id: 'compiler' as TabId, label: '2. Live PDF/Photo Compiler', icon: FileUp },
            { id: 'audit' as TabId, label: '3. Access Audit & Before/After Lab', icon: BarChart3 },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-current={active ? 'page' : undefined}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition ${
                  active
                    ? 'bg-amber-400 text-slate-950 shadow'
                    : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content */}
      <main id="main-workspace" className="mx-auto max-w-7xl px-4 py-6 space-y-6">
        {/* Live Spoken Status Ticker (visible for low-vision learners & judges) */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-2.5 text-xs text-slate-300 flex items-center justify-between gap-3">
          <span>
            <strong className="text-amber-300">Live Audio Status:</strong> {ariaAnnouncement}
          </span>
        </div>

        {activeTab === 'explorer' && (
          <div className="space-y-6">
            {/* NCERT Chapter & Element Selector */}
            <section className="hc-card rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  {packs.map((pack) => {
                    const isSelected = !customElement && pack.id === activePack?.id;
                    return (
                      <button
                        key={pack.id}
                        type="button"
                        onClick={() => {
                          setCustomElement(null);
                          setSelectedPackId(pack.id);
                          setSelectedElementId(pack.elements[0].id);
                          const msg = `${pack.chapter_number}: ${pack.title[language]}`;
                          setAriaAnnouncement(msg);
                        }}
                        className={`rounded-xl px-3.5 py-2 text-left text-xs font-bold border transition ${
                          isSelected
                            ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                            : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        <span className="block text-[10px] uppercase text-slate-400">
                          {pack.subject} • {pack.chapter_number}
                        </span>
                        {pack.title[language].slice(0, 42)}
                      </button>
                    );
                  })}
                  {customElement && (
                    <span className="inline-flex items-center gap-2 rounded-xl border border-emerald-400 bg-emerald-500/20 px-3.5 py-2 text-xs font-bold text-emerald-100">
                      Live Compiled Upload: {customElement.title[language]}
                    </span>
                  )}
                </div>

                {activePack && !customElement && (
                  <div className="flex flex-wrap gap-1.5">
                    {activePack.elements.map((el) => (
                      <button
                        key={el.id}
                        type="button"
                        onClick={() => setSelectedElementId(el.id)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold border ${
                          activeElement?.id === el.id
                            ? 'border-amber-400 bg-amber-400 text-slate-950 font-bold'
                            : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {el.type === 'diagram_graph' ? 'Diagram' : el.type === 'plot_series' ? '2D Graph' : 'Equation'}:{' '}
                        {el.title[language].slice(0, 28)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* Active STEM Explorer */}
            {activeElement?.type === 'diagram_graph' && (
              <DiagramExplorer
                graph={activeElement}
                language={language}
                curtainMode={curtainMode}
                focusedNodeId={focusedNodeId}
                onFocusNode={setFocusedNodeId}
                onAnnounce={setAriaAnnouncement}
                onVerifyNode={!customElement ? handleVerifyNode : undefined}
              />
            )}

            {activeElement?.type === 'plot_series' && (
              <PlotExplorer
                plot={activeElement}
                language={language}
                curtainMode={curtainMode}
                focusedPointIdx={focusedPointIdx}
                onFocusPoint={(idx) => {
                  setFocusedPointIdx(idx);
                  setFocusedNodeId(`pt_${idx}`);
                }}
                onAnnounce={setAriaAnnouncement}
              />
            )}

            {activeElement?.type === 'equation_tree' && (
              <EquationExplorer
                equation={activeElement}
                language={language}
                focusedNodeId={focusedNodeId}
                onFocusNode={setFocusedNodeId}
                onAnnounce={setAriaAnnouncement}
              />
            )}

            {/* Context-Locked Bilingual Socratic Tutor */}
            {activeElement && (
              <SocraticTutorPanel
                packId={activePack?.id}
                element={activeElement}
                focusedNodeId={focusedNodeId}
                focusedLabel={focusedLabel}
                language={language}
                onAnnounce={setAriaAnnouncement}
              />
            )}
          </div>
        )}

        {activeTab === 'compiler' && (
          <CompilerStudio
            language={language}
            onOpenCompiledElement={(el) => {
              setCustomElement(el);
              setActiveTab('explorer');
              setAriaAnnouncement(`Opened compiled STEM visual: ${el.title[language]}`);
            }}
            onAnnounce={setAriaAnnouncement}
          />
        )}

        {activeTab === 'audit' && (
          <AuditBenchmarkLab
            packs={packs}
            language={language}
            onAnnounce={setAriaAnnouncement}
          />
        )}
      </main>
    </div>
  );
}

export default App;
