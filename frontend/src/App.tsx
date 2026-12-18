import React, { useEffect, useMemo, useState } from 'react';
import { fetchChapterPacks, fetchHealth, verifyNodeLabel } from './api/client';
import { speechEngine } from './audio/speechEngine';
import { spatialAudio } from './audio/spatialAudioEngine';
import { saveSingleCachedPack } from './storage/offlineStore';
import { AuditBenchmarkLab } from './components/AuditBenchmarkLab';
import { CompilerStudio } from './components/CompilerStudio';
import { DiagramExplorer } from './components/DiagramExplorer';
import { EquationExplorer } from './components/EquationExplorer';
import { KeyboardHelp } from './components/KeyboardHelp';
import { LandingPage } from './components/LandingPage';
import { PlotExplorer } from './components/PlotExplorer';
import { SocraticTutorPanel } from './components/SocraticTutorPanel';
import { t } from './i18n';
import { localizeCatalogue } from './utils/format';
import type { ChapterPack, LanguageCode, StemElement } from './types/stem';

type TabId = 'home' | 'explorer' | 'compiler' | 'audit';
type Theme = 'system' | 'light' | 'dark' | 'contrast';

const WELCOME_KEY = 'echostem.welcome.dismissed';

export function App() {
  const [packs, setPacks] = useState<ChapterPack[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [selectedPackId, setSelectedPackId] = useState('');
  const [selectedElementId, setSelectedElementId] = useState('');
  const [customElement, setCustomElement] = useState<StemElement | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('home');

  const [language, setLanguage] = useState<LanguageCode>('en');
  const [curtainMode, setCurtainMode] = useState(false);
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem('echostem.theme') as Theme) || 'system');
  const [fontScale, setFontScale] = useState(1);
  const [speechRate, setSpeechRate] = useState(1.0);
  const [spatialMode, setSpatialMode] = useState(true);
  const [savedOfflineKb, setSavedOfflineKb] = useState<Record<string, number>>({});
  const [offline, setOffline] = useState(false);
  const [llmProvider, setLlmProvider] = useState('');
  const [caption, setCaption] = useState('');
  const [welcomeOpen, setWelcomeOpen] = useState(() => localStorage.getItem(WELCOME_KEY) !== '1');

  const [focusedNodeId, setFocusedNodeId] = useState('');
  const [focusedPointIdx, setFocusedPointIdx] = useState(0);

  useEffect(() => {
    document.documentElement.style.setProperty('--font-scale', String(fontScale));
  }, [fontScale]);

  useEffect(() => {
    speechEngine.playbackRate = speechRate;
  }, [speechRate]);

  useEffect(() => {
    spatialAudio.spatialEnabled = spatialMode;
  }, [spatialMode]);

  useEffect(() => {
    if (theme === 'system') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('echostem.theme', theme);
  }, [theme]);

  useEffect(() => {
    let mounted = true;
    fetchChapterPacks().then(({ packs: loaded, fromOfflineCache }) => {
      if (!mounted) return;
      setPacks(loaded);
      setOffline(fromOfflineCache);
      if (loaded.length === 0) {
        setStatus('failed');
        return;
      }
      setSelectedPackId(loaded[0].id);
      setSelectedElementId(loaded[0].elements[0].id);
      setStatus('ready');
    });
    fetchHealth().then((h) => mounted && setLlmProvider(h.llm_provider)).catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const activePack = useMemo(() => packs.find((p) => p.id === selectedPackId) || packs[0] || null, [packs, selectedPackId]);

  const activeElement: StemElement | null = useMemo(() => {
    if (customElement) return customElement;
    if (!activePack) return null;
    return activePack.elements.find((e) => e.id === selectedElementId) || activePack.elements[0] || null;
  }, [customElement, activePack, selectedElementId]);

  useEffect(() => {
    if (!activeElement) return;
    if (activeElement.type === 'diagram_graph') setFocusedNodeId(activeElement.nodes[0]?.id || '');
    else if (activeElement.type === 'equation_tree') setFocusedNodeId(activeElement.root.id);
    else {
      setFocusedPointIdx(0);
      setFocusedNodeId('pt_0');
    }
  }, [activeElement?.id]);

  const toggleLanguage = (next?: LanguageCode) => {
    setLanguage((prev) => {
      const target = next ?? (prev === 'en' ? 'hi' : 'en');
      const msg = target === 'hi' ? 'भाषा हिंदी में बदल गई है।' : 'Language switched to English.';
      setCaption(msg);
      speechEngine.speak(msg, target, 0.5);
      return target;
    });
  };

  const toggleCurtain = () => {
    setCurtainMode((prev) => {
      const next = !prev;
      const msg = next
        ? 'Curtain on. The picture is hidden; navigate by sound.'
        : 'Curtain off. The picture is visible again.';
      setCaption(msg);
      speechEngine.speak(msg, 'en', 0.5);
      return next;
    });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (e.ctrlKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleCurtain();
        return;
      }
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key.toLowerCase() === 'l' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        toggleLanguage();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const focusedLabel = useMemo(() => {
    if (!activeElement) return '';
    if (activeElement.type === 'diagram_graph')
      return activeElement.nodes.find((n) => n.id === focusedNodeId)?.label[language] || activeElement.title[language];
    if (activeElement.type === 'plot_series') {
      const pt = activeElement.points[focusedPointIdx] || activeElement.points[0];
      return `(${pt.x}, ${pt.y})`;
    }
    return activeElement.title[language];
  }, [activeElement, focusedNodeId, focusedPointIdx, language]);

  const handleVerifyNode = async (
    nodeId: string,
    labelEn: string,
    labelHi: string,
    descEn?: string,
    descHi?: string
  ) => {
    if (!activePack || !activeElement || activeElement.type !== 'diagram_graph') return;
    const updated = await verifyNodeLabel(activePack.id, activeElement.id, nodeId, {
      label_en: labelEn,
      label_hi: labelHi,
      description_en: descEn,
      description_hi: descHi,
      teacher_verified: true,
    });
    setPacks((prev) =>
      prev.map((p) =>
        p.id !== activePack.id ? p : { ...p, elements: p.elements.map((el) => (el.id === updated.id ? updated : el)) }
      )
    );
  };

  const kindWord = (el: StemElement) =>
    el.type === 'diagram_graph' ? (language === 'hi' ? 'आरेख' : 'Diagram') : el.type === 'plot_series' ? (language === 'hi' ? 'ग्राफ' : 'Graph') : language === 'hi' ? 'समीकरण' : 'Equation';

  return (
    <>
      <a href="#main" className="skip-link">{t(language, 'skip')}</a>
      <div role="status" aria-live="assertive" aria-atomic="true" className="sr-only">{caption}</div>

      <header className="topbar">
        <div className="topbar-in">
          <div className="brand">
            EchoSTEM
            <small>{language === 'hi' ? 'सुनकर सीखें: विज्ञान और गणित' : 'Hear your science and maths textbook'}</small>
          </div>

          <nav className="nav" aria-label="Main">
            {([
              ['home', t(language, 'home')],
              ['explorer', t(language, 'explore')],
              ['compiler', t(language, 'compile')],
              ['audit', t(language, 'audit')],
            ] as [TabId, string][]).map(([id, label]) => (
              <button key={id} type="button" aria-current={activeTab === id ? 'page' : undefined} onClick={() => setActiveTab(id)}>
                {label}
              </button>
            ))}
          </nav>

          <div className="tools">
            <div className="seg" role="group" aria-label={t(language, 'language')}>
              <button type="button" aria-pressed={language === 'en'} onClick={() => language !== 'en' && toggleLanguage('en')} lang="en">English</button>
              <button type="button" aria-pressed={language === 'hi'} onClick={() => language !== 'hi' && toggleLanguage('hi')} lang="hi">हिंदी</button>
            </div>
            <label className="sr-only" htmlFor="theme">{t(language, 'theme')}</label>
            <select id="theme" aria-label={t(language, 'theme')} value={theme} onChange={(e) => setTheme(e.target.value as Theme)}>
              <option value="system">{t(language, 'themeSystem')}</option>
              <option value="light">{t(language, 'themeLight')}</option>
              <option value="dark">{t(language, 'themeDark')}</option>
              <option value="contrast">{t(language, 'themeContrast')}</option>
            </select>
            <div className="seg" role="group" aria-label={t(language, 'textSize')}>
              <button type="button" aria-label={language === 'hi' ? 'छोटा टेक्स्ट' : 'Smaller text'} onClick={() => setFontScale((s) => Math.max(0.9, +(s - 0.1).toFixed(1)))}>A−</button>
              <button type="button" aria-label={language === 'hi' ? 'बड़ा टेक्स्ट' : 'Larger text'} onClick={() => setFontScale((s) => Math.min(1.5, +(s + 0.1).toFixed(1)))}>A+</button>
            </div>
            <label className="sr-only" htmlFor="speech-rate">{language === 'hi' ? 'बोलने की गति' : 'Speech speed'}</label>
            <select
              id="speech-rate"
              aria-label={language === 'hi' ? 'बोलने की गति' : 'Speech speed'}
              value={speechRate}
              onChange={(e) => setSpeechRate(Number(e.target.value))}
              title={language === 'hi' ? 'बोलने की गति' : 'Speech speed'}
            >
              <option value={0.8}>0.8×</option>
              <option value={1}>1.0×</option>
              <option value={1.25}>1.25×</option>
              <option value={1.5}>1.5×</option>
            </select>
            <button
              type="button"
              className="btn btn-sm"
              aria-pressed={!spatialMode}
              onClick={() => setSpatialMode((s) => !s)}
              title={language === 'hi' ? 'मोनो या स्टीरियो ऑडियो बदलें' : 'Toggle Stereo Spatial vs Mono Center audio'}
            >
              {spatialMode ? (language === 'hi' ? 'स्टीरियो' : 'Stereo') : (language === 'hi' ? 'मोनो' : 'Mono')}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                speechEngine.stop();
                spatialAudio.stopSweep();
              }}
            >
              {t(language, 'stopAudio')}
            </button>
          </div>
        </div>
      </header>

      <main id="main" className="page">
        {status === 'loading' && (
          <div className="stack" aria-busy="true">
            <p className="meta">{t(language, 'loading')}</p>
            <div className="skeleton" style={{ height: 36, width: '40%' }} />
            <div className="skeleton" style={{ height: 320 }} />
          </div>
        )}

        {status === 'failed' && activeTab === 'explorer' && (
          <div className="note note-danger" role="alert">{t(language, 'loadFailed')}</div>
        )}

        {status === 'ready' && activeTab === 'home' && (
          <LandingPage
            language={language}
            packs={packs}
            onStartExploring={(packId) => {
              if (packId) {
                const chosen = packs.find((p) => p.id === packId);
                if (chosen) {
                  setCustomElement(null);
                  setSelectedPackId(chosen.id);
                  setSelectedElementId(chosen.elements[0].id);
                }
              }
              setActiveTab('explorer');
            }}
            onGoCompile={() => setActiveTab('compiler')}
            onGoAudit={() => setActiveTab('audit')}
          />
        )}

        {status === 'ready' && activeTab === 'explorer' && activePack && (
          <div className="explore">
            <aside className="toc" aria-label={t(language, 'contents')}>
              <h2>{t(language, 'contents')}</h2>
              <ol>
                {packs.map((pack) => {
                  const current = !customElement && pack.id === activePack.id;
                  return (
                    <li key={pack.id}>
                      <button
                        type="button"
                        className="chapter-btn"
                        onClick={() => {
                          setCustomElement(null);
                          setSelectedPackId(pack.id);
                          setSelectedElementId(pack.elements[0].id);
                        }}
                      >
                        <small>{localizeCatalogue(`${pack.grade} · ${pack.chapter_number}`, language)}</small>
                        {pack.title[language].split(' — ')[0]}
                      </button>
                      {current && (
                        <ul>
                          {pack.elements.map((el) => (
                            <li key={el.id}>
                              <button type="button" aria-current={activeElement?.id === el.id ? 'true' : undefined} onClick={() => setSelectedElementId(el.id)}>
                                {el.title[language]}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ol>
              {offline && <p className="meta" style={{ marginTop: '1.25rem' }}>{t(language, 'offlineNote')}</p>}
              <div style={{ marginTop: '1.1rem' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={async () => {
                    await saveSingleCachedPack(activePack);
                    const kb = Math.max(1, Math.round(new Blob([JSON.stringify(activePack)]).size / 1024));
                    setSavedOfflineKb((prev) => ({ ...prev, [activePack.id]: kb }));
                    setCaption(
                      language === 'hi'
                        ? `अध्याय ऑफ़लाइन सहेजा गया (${kb} KB)।`
                        : `Chapter saved offline (${kb} KB).`
                    );
                  }}
                >
                  {savedOfflineKb[activePack.id]
                    ? language === 'hi'
                      ? `✓ ऑफ़लाइन सहेजा (${savedOfflineKb[activePack.id]} KB)`
                      : `✓ Saved offline (${savedOfflineKb[activePack.id]} KB)`
                    : language === 'hi'
                    ? 'अध्याय ऑफ़लाइन सहेजें'
                    : 'Save chapter offline'}
                </button>
              </div>
            </aside>

            <div className="stack" style={{ minWidth: 0 }}>
              {welcomeOpen && (
                <section className="card" aria-labelledby="welcome-h">
                  <h2 id="welcome-h" style={{ fontSize: '1.35rem' }}>{t(language, 'welcomeTitle')}</h2>
                  <p style={{ marginTop: '.5rem', maxWidth: '44rem' }}>{t(language, 'welcomeBody')}</p>
                  <p className="meta" style={{ marginTop: '.5rem' }}>{t(language, 'welcomeTry')}</p>
                  <div className="row" style={{ marginTop: '.9rem' }}>
                    <button type="button" className="btn btn-primary" onClick={toggleCurtain}>{t(language, 'curtain')}: {curtainMode ? t(language, 'on') : t(language, 'off')}</button>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        localStorage.setItem(WELCOME_KEY, '1');
                        setWelcomeOpen(false);
                      }}
                    >
                      {t(language, 'dismiss')}
                    </button>
                  </div>
                </section>
              )}

              {activeElement?.type === 'diagram_graph' && (
                <DiagramExplorer
                  graph={activeElement}
                  language={language}
                  curtainMode={curtainMode}
                  onToggleCurtain={toggleCurtain}
                  focusedNodeId={focusedNodeId}
                  onFocusNode={setFocusedNodeId}
                  onAnnounce={setCaption}
                  onVerifyNode={!customElement ? handleVerifyNode : undefined}
                />
              )}
              {activeElement?.type === 'plot_series' && (
                <PlotExplorer
                  plot={activeElement}
                  language={language}
                  curtainMode={curtainMode}
                  onToggleCurtain={toggleCurtain}
                  focusedPointIdx={focusedPointIdx}
                  onFocusPoint={(i) => {
                    setFocusedPointIdx(i);
                    setFocusedNodeId(`pt_${i}`);
                  }}
                  onAnnounce={setCaption}
                />
              )}
              {activeElement?.type === 'equation_tree' && (
                <EquationExplorer
                  equation={activeElement}
                  language={language}
                  curtainMode={curtainMode}
                  onToggleCurtain={toggleCurtain}
                  focusedNodeId={focusedNodeId}
                  onFocusNode={setFocusedNodeId}
                  onAnnounce={setCaption}
                />
              )}

              <KeyboardHelp language={language} />

              {activeElement && (
                <SocraticTutorPanel
                  packId={activePack.id}
                  element={activeElement}
                  focusedNodeId={focusedNodeId}
                  focusedLabel={focusedLabel}
                  language={language}
                  onAnnounce={setCaption}
                />
              )}
            </div>
          </div>
        )}

        {activeTab === 'compiler' && (
          <CompilerStudio
            language={language}
            onOpenCompiledElement={(el, savedPack) => {
              if (savedPack) {
                setPacks((prev) => {
                  const exists = prev.some((p) => p.id === savedPack.id);
                  return exists ? prev.map((p) => (p.id === savedPack.id ? savedPack : p)) : [...prev, savedPack];
                });
                setCustomElement(null);
                setSelectedPackId(savedPack.id);
                setSelectedElementId(el.id);
              } else {
                setCustomElement(el);
              }
              setActiveTab('explorer');
              setCaption(`Opened ${el.title[language]}`);
            }}
            onAnnounce={setCaption}
          />
        )}

        {activeTab === 'audit' && <AuditBenchmarkLab packs={packs} language={language} onAnnounce={setCaption} />}
      </main>

      {activeTab === 'explorer' && (
        <div className="captions" aria-hidden="true">
          <b>{t(language, 'captions')}</b>
          {caption || '—'}
          <span style={{ float: 'right', opacity: 0.7, fontSize: '.8rem' }}>
            {offline ? t(language, 'offline') : `${t(language, 'online')}${llmProvider ? ` · ${llmProvider}` : ''}`}
          </span>
        </div>
      )}
    </>
  );
}

export default App;
