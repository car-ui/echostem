import React, { useEffect, useMemo, useRef, useState } from 'react';
import { SlidersHorizontal, VolumeX } from 'lucide-react';
import { createDiagramEdge, deleteDiagramEdgeById, fetchChapterPacks, fetchHealth, reverseDiagramEdgeById, updateDiagramEdge, verifyNodeLabel, verifyStemElement } from './api/client';
import { cacheOfflineVoiceClipWithSize, deleteOfflineVoiceClipsForPack, normalizeMathForSpeech, speechEngine } from './audio/speechEngine';
import { spatialAudio } from './audio/spatialAudioEngine';
import { deleteCachedPack, saveSingleCachedPack } from './storage/offlineStore';
import { AuditBenchmarkLab } from './components/AuditBenchmarkLab';
import { CompilerStudio } from './components/CompilerStudio';
import { DiagramExplorer } from './components/DiagramExplorer';
import { EquationExplorer } from './components/EquationExplorer';
import { KeyboardHelp } from './components/KeyboardHelp';
import { LandingPage } from './components/LandingPage';
import { PlotExplorer } from './components/PlotExplorer';
import { SocraticTutorPanel } from './components/SocraticTutorPanel';
import { PracticeQuizCard } from './components/PracticeQuizCard';
import { t } from './i18n';
import { localizeCatalogue } from './utils/format';
import type { ChapterPack, CircuitState, LanguageCode, StemElement } from './types/stem';

type TabId = 'home' | 'explorer' | 'compiler' | 'audit';
type Theme = 'system' | 'light' | 'dark' | 'contrast';
type VoiceMode = 'self_voicing' | 'screen_reader';

function parseHash(): { tab: TabId; packId?: string; elementId?: string } {
  const raw = window.location.hash.replace(/^#\/?/, '');
  const parts = raw.split('/').filter(Boolean);
  if (parts[0] === 'explore') {
    return { tab: 'explorer', packId: parts[1], elementId: parts[2] };
  }
  if (parts[0] === 'compile') return { tab: 'compiler' };
  if (parts[0] === 'audit') return { tab: 'audit' };
  return { tab: 'home' };
}

export function App() {
  const [packs, setPacks] = useState<ChapterPack[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [selectedPackId, setSelectedPackId] = useState(() => parseHash().packId || '');
  const [selectedElementId, setSelectedElementId] = useState(() => parseHash().elementId || '');
  const [customElement, setCustomElement] = useState<StemElement | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>(() => parseHash().tab);

  const [language, setLanguage] = useState<LanguageCode>(() => {
    const saved = localStorage.getItem('echostem.language');
    return saved === 'hi' ? 'hi' : 'en';
  });
  const [curtainMode, setCurtainMode] = useState(false);
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem('echostem.theme');
    return saved === 'system' || saved === 'light' || saved === 'dark' || saved === 'contrast' ? saved : 'system';
  });
  const [fontScale, setFontScale] = useState(() => {
    const saved = Number(localStorage.getItem('echostem.fontScale'));
    return Number.isFinite(saved) && saved >= 0.9 && saved <= 1.5 ? saved : 1;
  });
  const [speechRate, setSpeechRate] = useState(() => {
    const saved = Number(localStorage.getItem('echostem.speechRate'));
    return Number.isFinite(saved) && saved >= 0.5 && saved <= 2.0 ? saved : 1.0;
  });
  const [spatialMode, setSpatialMode] = useState(true);
  const [voiceMode, setVoiceMode] = useState<VoiceMode>(() => {
    const saved = localStorage.getItem('echostem.voiceMode');
    return saved === 'screen_reader' ? 'screen_reader' : 'self_voicing';
  });
  const [voicePromptDismissed, setVoicePromptDismissed] = useState<boolean>(
    () => localStorage.getItem('echostem.voicePromptDone') === '1'
  );
  const [shortcutsEnabled, setShortcutsEnabled] = useState<boolean>(
    () => localStorage.getItem('echostem.shortcuts') !== 'off'
  );
  const [adminToken, setAdminToken] = useState<string>('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [savedOfflineKb, setSavedOfflineKb] = useState<Record<string, number>>({});
  const [offlineMode, setOfflineMode] = useState<'text' | 'hi' | 'bilingual'>('bilingual');
  const [offlineProgress, setOfflineProgress] = useState<{ done: number; total: number; saved: number } | null>(null);
  const offlineCancelRef = useRef(false);
  const [offline, setOffline] = useState(false);
  const [llmProvider, setLlmProvider] = useState('');
  const [caption, setCaption] = useState('');

  const [focusedNodeId, setFocusedNodeId] = useState('');
  const [focusedPointIdx, setFocusedPointIdx] = useState(0);
  const [circuitState, setCircuitState] = useState<CircuitState>({
    switch_closed: true,
    r1_on: true,
    r2_on: true,
    r3_on: true,
    v: 12,
    r1: 5,
    r2: 10,
    r3: 30,
  });
  const popoverRef = useRef<HTMLDivElement>(null);
  const settingsBtnRef = useRef<HTMLButtonElement>(null);
  const themeSelectRef = useRef<HTMLSelectElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const isPopNavRef = useRef(false);
  const didMountTabRef = useRef(false);

  useEffect(() => {
    document.documentElement.style.setProperty('--font-scale', String(fontScale));
    localStorage.setItem('echostem.fontScale', String(fontScale));
  }, [fontScale]);

  useEffect(() => {
    speechEngine.playbackRate = speechRate;
    localStorage.setItem('echostem.speechRate', String(speechRate));
  }, [speechRate]);

  useEffect(() => {
    spatialAudio.spatialEnabled = spatialMode;
  }, [spatialMode]);

  useEffect(() => {
    document.documentElement.lang = language;
    localStorage.setItem('echostem.language', language);
    speechEngine.stop();
  }, [language]);

  useEffect(() => {
    speechEngine.enabled = voiceMode === 'self_voicing';
    if (voiceMode === 'screen_reader') {
      speechEngine.stop();
    }
    localStorage.setItem('echostem.voiceMode', voiceMode);
  }, [voiceMode]);

  useEffect(() => {
    document.documentElement.dataset.shortcuts = shortcutsEnabled ? 'on' : 'off';
    localStorage.setItem('echostem.shortcuts', shortcutsEnabled ? 'on' : 'off');
  }, [shortcutsEnabled]);

  useEffect(() => {
    let nextHash = '#/';
    let pageTitle = language === 'hi' ? 'EchoSTEM — परिचय' : 'EchoSTEM — Overview';
    if (activeTab === 'explorer' && selectedPackId) {
      nextHash = selectedElementId
        ? `#/explore/${encodeURIComponent(selectedPackId)}/${encodeURIComponent(selectedElementId)}`
        : `#/explore/${encodeURIComponent(selectedPackId)}`;
      const packForTitle = packs.find((p) => p.id === selectedPackId);
      const elForTitle = packForTitle?.elements.find((e) => e.id === selectedElementId);
      const figLabel = elForTitle ? elForTitle.title[language] : (language === 'hi' ? 'अन्वेषण' : 'Explore');
      pageTitle = `EchoSTEM — ${figLabel}`;
    } else if (activeTab === 'compiler') {
      nextHash = '#/compile';
      pageTitle = language === 'hi' ? 'EchoSTEM — पृष्ठ संकलित करें' : 'EchoSTEM — Compile a page';
    } else if (activeTab === 'audit') {
      nextHash = '#/audit';
      pageTitle = language === 'hi' ? 'EchoSTEM — प्रमाण' : 'EchoSTEM — Evidence';
    }
    document.title = pageTitle;
    if (window.location.hash !== nextHash) {
      if (isPopNavRef.current) {
        isPopNavRef.current = false;
      } else {
        window.history.pushState(null, '', nextHash);
      }
    }
  }, [activeTab, selectedPackId, selectedElementId, language, packs]);

  useEffect(() => {
    if (!didMountTabRef.current) {
      didMountTabRef.current = true;
      return;
    }
    mainRef.current?.focus({ preventScroll: true });
  }, [activeTab]);

  useEffect(() => {
    const onHash = () => {
      isPopNavRef.current = true;
      const parsed = parseHash();
      setActiveTab(parsed.tab);
      if (parsed.packId) setSelectedPackId(parsed.packId);
      if (parsed.elementId) setSelectedElementId(parsed.elementId);
    };
    window.addEventListener('hashchange', onHash);
    window.addEventListener('popstate', onHash);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('popstate', onHash);
    };
  }, []);

  useEffect(() => {
    if (theme === 'system') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('echostem.theme', theme);
  }, [theme]);

  useEffect(() => {
    if (settingsOpen) {
      themeSelectRef.current?.focus();
    }
  }, [settingsOpen]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (settingsOpen && popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
        settingsBtnRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [settingsOpen]);

  useEffect(() => {
    let mounted = true;
    fetchChapterPacks()
      .then(({ packs: loaded, fromOfflineCache }) => {
        if (!mounted) return;
        setPacks(loaded);
        setOffline(fromOfflineCache);
        if (loaded.length === 0) {
          setStatus('failed');
          return;
        }
        const initial = parseHash();
        const chosenPack = loaded.find((p) => p.id === initial.packId) || loaded[0];
        const chosenEl = chosenPack.elements.find((e) => e.id === initial.elementId) || chosenPack.elements[0];
        setSelectedPackId(chosenPack.id);
        setSelectedElementId(chosenEl.id);
        setStatus('ready');
      })
      .catch(() => {
        if (mounted) setStatus('failed');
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
    const target = next ?? (language === 'en' ? 'hi' : 'en');
    const msg = t(target, 'langSwitched');
    setLanguage(target);
    setCaption(msg);
    speechEngine.speak(msg, target, 0.5);
  };

  const toggleCurtain = () => {
    const next = !curtainMode;
    const msg = t(language, next ? 'curtainOn' : 'curtainOff');
    setCurtainMode(next);
    setCaption(msg);
    speechEngine.speak(msg, language, 0.5);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && settingsOpen) {
        e.preventDefault();
        setSettingsOpen(false);
        settingsBtnRef.current?.focus();
        return;
      }
      if (e.key === 'Tab' && settingsOpen && popoverRef.current) {
        const focusables = Array.from(
          popoverRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), select:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length > 0) {
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }
        return;
      }
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.ctrlKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleCurtain();
        return;
      }
      if (shortcutsEnabled && e.key.toLowerCase() === 'l' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        toggleLanguage();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [settingsOpen, language, curtainMode, shortcutsEnabled]);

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
    descHi?: string,
    role?: string,
    value?: string
  ) => {
    if (!activePack || !activeElement || activeElement.type !== 'diagram_graph') return;
    try {
      const updated = await verifyNodeLabel(activePack.id, activeElement.id, nodeId, {
        label_en: labelEn,
        label_hi: labelHi,
        description_en: descEn,
        description_hi: descHi,
        role,
        value,
        teacher_verified: true,
      }, adminToken);
      setPacks((prev) =>
        prev.map((p) =>
          p.id !== activePack.id ? p : { ...p, elements: p.elements.map((el) => (el.id === updated.id ? updated : el)) }
        )
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save verification.';
      setCaption(msg);
      throw err;
    }
  };

  return (
    <>
      <a
        href="#main"
        className="skip-link"
        onClick={(e) => {
          e.preventDefault();
          mainRef.current?.focus({ preventScroll: true });
          mainRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }}
      >
        {t(language, 'skip')}
      </a>
      {activeTab === 'explorer' && (
        <a
          href="#diagram-stage"
          className="skip-link"
          style={{ left: '12.5rem' }}
          onClick={(e) => {
            e.preventDefault();
            const stage = document.querySelector<HTMLElement>('.stage');
            if (stage) {
              stage.focus({ preventScroll: true });
              stage.scrollIntoView({ behavior: 'smooth', block: 'center' });
            } else {
              mainRef.current?.focus({ preventScroll: true });
            }
          }}
        >
          {language === 'hi' ? 'चित्र पर जाएँ' : 'Skip to diagram'}
        </a>
      )}
      <div role="status" aria-live={voiceMode === 'screen_reader' ? 'polite' : 'off'} aria-atomic="true" className="sr-only">
        {normalizeMathForSpeech(caption, language)}
      </div>

      <header className="topbar">
        <div className="topbar-in">
          <button type="button" className="brand-btn" onClick={() => setActiveTab('home')}>
            <span className="brand-mark" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <circle cx="4" cy="8" r="2" fill="currentColor" />
                <path d="M8 4.5C9.5 6 9.5 10 8 11.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                <path d="M11 2.5C13.6 5 13.6 11 11 13.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </span>
            EchoSTEM
          </button>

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

          <div className="tools" ref={popoverRef}>
            <div className="seg" role="group" aria-label={t(language, 'language')}>
              <button type="button" aria-pressed={language === 'en'} onClick={() => language !== 'en' && toggleLanguage('en')} lang="en">EN</button>
              <button type="button" aria-pressed={language === 'hi'} onClick={() => language !== 'hi' && toggleLanguage('hi')} lang="hi">हिं</button>
            </div>

            <button
              ref={settingsBtnRef}
              type="button"
              className="btn btn-sm"
              aria-expanded={settingsOpen}
              aria-haspopup="dialog"
              onClick={() => setSettingsOpen((o) => !o)}
            >
              <SlidersHorizontal size={14} aria-hidden="true" />
              {language === 'hi' ? 'सेटिंग्स' : 'Display & Audio'}
            </button>

            {settingsOpen && (
              <div className="popover" role="dialog" aria-label={language === 'hi' ? 'डिस्प्ले और ऑडियो सेटिंग्स' : 'Display and audio settings'}>
                <div className="popover-row">
                  <label htmlFor="theme">{t(language, 'theme')}</label>
                  <select ref={themeSelectRef} id="theme" aria-label={t(language, 'theme')} value={theme} onChange={(e) => setTheme(e.target.value as Theme)}>
                    <option value="system">{t(language, 'themeSystem')}</option>
                    <option value="light">{t(language, 'themeLight')}</option>
                    <option value="dark">{t(language, 'themeDark')}</option>
                    <option value="contrast">{t(language, 'themeContrast')}</option>
                  </select>
                </div>

                <div className="popover-row">
                  <span className="lbl">{t(language, 'textSize')}</span>
                  <div className="seg" role="group" aria-label={t(language, 'textSize')}>
                    <button type="button" aria-label={language === 'hi' ? 'छोटा टेक्स्ट' : 'Smaller text'} onClick={() => setFontScale((s) => Math.max(0.9, +(s - 0.1).toFixed(1)))}>A−</button>
                    <button type="button" aria-label={language === 'hi' ? 'बड़ा टेक्स्ट' : 'Larger text'} onClick={() => setFontScale((s) => Math.min(1.5, +(s + 0.1).toFixed(1)))}>A+</button>
                  </div>
                </div>

                <div className="popover-row">
                  <label htmlFor="speech-rate">{language === 'hi' ? 'बोलने की गति' : 'Speech speed'}</label>
                  <select
                    id="speech-rate"
                    aria-label={language === 'hi' ? 'बोलने की गति' : 'Speech speed'}
                    value={speechRate}
                    onChange={(e) => setSpeechRate(Number(e.target.value))}
                  >
                    <option value={0.8}>0.8×</option>
                    <option value={1}>1.0×</option>
                    <option value={1.25}>1.25×</option>
                    <option value={1.5}>1.5×</option>
                  </select>
                </div>

                <div className="popover-row">
                  <span className="lbl">{language === 'hi' ? 'ऑडियो मोड' : 'Audio mode'}</span>
                  <div className="seg" role="group" aria-label={language === 'hi' ? 'ऑडियो मोड' : 'Audio mode'}>
                    <button type="button" aria-pressed={spatialMode} onClick={() => setSpatialMode(true)}>
                      {language === 'hi' ? 'स्टीरियो' : 'Stereo'}
                    </button>
                    <button type="button" aria-pressed={!spatialMode} onClick={() => setSpatialMode(false)}>
                      {language === 'hi' ? 'मोनो' : 'Mono'}
                    </button>
                  </div>
                </div>

                <div className="popover-row">
                  <span className="lbl">{t(language, 'voiceMode')}</span>
                  <div className="seg" role="group" aria-label={t(language, 'voiceMode')}>
                    <button type="button" aria-pressed={voiceMode === 'self_voicing'} onClick={() => setVoiceMode('self_voicing')}>
                      {t(language, 'selfVoicing')}
                    </button>
                    <button type="button" aria-pressed={voiceMode === 'screen_reader'} onClick={() => setVoiceMode('screen_reader')}>
                      {t(language, 'screenReaderOnly')}
                    </button>
                  </div>
                </div>

                <div className="popover-row">
                  <span className="lbl">{language === 'hi' ? 'स्टीरियो जाँच' : 'Calibration'}</span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      spatialAudio.playStereoCalibration();
                      setCaption(
                        language === 'hi'
                          ? 'बाएँ, मध्य और दाएँ ऑडियो की जाँच।'
                          : 'Testing left, center, and right audio cues.'
                      );
                    }}
                  >
                    {language === 'hi' ? 'L · C · R सुनें' : 'Test L · C · R'}
                  </button>
                </div>

                <div className="popover-row">
                  <span className="lbl">{language === 'hi' ? 'एकल-कुंजी शॉर्टकट' : 'Single-key shortcuts'}</span>
                  <div className="seg" role="group" aria-label={language === 'hi' ? 'एकल-कुंजी शॉर्टकट' : 'Single-key shortcuts'}>
                    <button type="button" aria-pressed={shortcutsEnabled} onClick={() => setShortcutsEnabled(true)}>
                      {t(language, 'on')}
                    </button>
                    <button type="button" aria-pressed={!shortcutsEnabled} onClick={() => setShortcutsEnabled(false)}>
                      {t(language, 'off')}
                    </button>
                  </div>
                </div>

                <div className="popover-row">
                  <label htmlFor="admin-token">{language === 'hi' ? 'शिक्षक साइन-इन' : 'Teacher sign-in'}</label>
                  <input
                    id="admin-token"
                    type="password"
                    autoComplete="off"
                    placeholder={language === 'hi' ? 'साइन-इन कोड' : 'Sign-in code'}
                    title={language === 'hi' ? 'सर्वर के ADMIN_TOKEN के बराबर' : 'Matches server ADMIN_TOKEN'}
                    value={adminToken}
                    onChange={(e) => setAdminToken(e.target.value)}
                    style={{ width: '9.5rem', padding: '.25rem .45rem', fontSize: '.82rem' }}
                  />
                </div>

                <div className="popover-row" style={{ borderTop: '1px solid var(--line)', paddingTop: '.75rem' }}>
                  <span className="meta" style={{ fontSize: '.78rem' }}>
                    {offline ? t(language, 'offline') : `${t(language, 'online')}${llmProvider ? ` · ${llmProvider}` : ''}`}
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      speechEngine.stop();
                      spatialAudio.stopSweep();
                    }}
                  >
                    <VolumeX size={13} aria-hidden="true" />
                    {t(language, 'stopAudio')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      <main id="main" ref={mainRef} tabIndex={-1} className="page" lang={language === 'hi' ? 'hi' : 'en'} style={{ outline: 'none' }}>
        {!voicePromptDismissed && (
          <div className="note" role="region" aria-label={t(language, 'voiceMode')} style={{ marginBottom: '1.25rem', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '.75rem' }}>
            <span>
              {language === 'hi'
                ? 'क्या आप स्क्रीन रीडर (NVDA/TalkBack) का उपयोग कर रहे हैं? दोहरी आवाज़ से बचने के लिए वॉइस मोड चुनें:'
                : 'Using a screen reader (NVDA/TalkBack)? Choose your voice mode to avoid double speech:'}
            </span>
            <div className="row" style={{ gap: '.4rem' }}>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => {
                  setVoiceMode('self_voicing');
                  localStorage.setItem('echostem.voicePromptDone', '1');
                  setVoicePromptDismissed(true);
                }}
              >
                {t(language, 'selfVoicing')}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setVoiceMode('screen_reader');
                  localStorage.setItem('echostem.voicePromptDone', '1');
                  setVoicePromptDismissed(true);
                }}
              >
                {t(language, 'screenReaderOnly')}
              </button>
            </div>
          </div>
        )}
        {status === 'loading' && activeTab === 'explorer' && (
          <div className="stack" aria-busy="true">
            <p className="meta">{t(language, 'loading')}</p>
            <div className="skeleton" style={{ height: 40, width: '45%' }} />
            <div className="skeleton" style={{ height: 320 }} />
          </div>
        )}

        {status === 'failed' && activeTab === 'explorer' && (
          <div className="note note-danger" role="alert">{t(language, 'loadFailed')}</div>
        )}

        {activeTab === 'home' && (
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
          <>
            {(() => {
              try {
                const raw = window.sessionStorage.getItem('echostem_active_trial');
                if (raw && JSON.parse(raw)?.active) {
                  return (
                    <div className="note" role="region" aria-label={language === 'hi' ? 'सक्रिय अध्ययन परीक्षण' : 'Active study trial'} style={{ marginBottom: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.75rem', flexWrap: 'wrap' }}>
                      <span>{language === 'hi' ? 'समयबद्ध अध्ययन परीक्षण चालू है — उत्तर देने के लिए वापस जाएँ:' : 'Timed study trial in progress — return when ready to answer:'}</span>
                      <button type="button" className="btn btn-sm btn-primary" onClick={() => setActiveTab('audit')}>
                        {language === 'hi' ? '← प्रश्नों पर वापस जाएँ' : '← Back to questions'}
                      </button>
                    </div>
                  );
                }
              } catch {
                // ignore
              }
              return null;
            })()}
          <div className="explore">
            <aside className="toc" aria-label={t(language, 'contents')}>
              <details open={typeof window === 'undefined' ? true : window.innerWidth > 920}>
                <summary style={{ listStyle: 'none', marginBottom: '.5rem' }}>
                  <h2 style={{ display: 'inline' }}>{t(language, 'contents')}</h2>
                  <span className="meta" style={{ fontSize: '.75rem', marginLeft: '.4rem' }}>▾</span>
                </summary>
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
              </details>
              {offline && <p className="meta" style={{ marginTop: '1.1rem' }}>{t(language, 'offlineNote')}</p>}
              <div className="stack" style={{ marginTop: '1.15rem', gap: '.45rem' }}>
                <label className="field" style={{ fontSize: '.82rem', marginBottom: 0 }}>
                  {language === 'hi' ? 'ऑफ़लाइन डाउनलोड प्रकार' : 'Offline download'}
                  <select
                    value={offlineMode}
                    disabled={Boolean(offlineProgress)}
                    onChange={(ev) => setOfflineMode(ev.target.value as 'text' | 'hi' | 'bilingual')}
                  >
                    <option value="text">{language === 'hi' ? 'केवल पाठ (सबसे तेज़)' : 'Text only (fastest)'}</option>
                    <option value="hi">{language === 'hi' ? 'पाठ + हिंदी आवाज़' : 'Text + Hindi audio'}</option>
                    <option value="bilingual">{language === 'hi' ? 'पाठ + द्विभाषी आवाज़ (EN/HI)' : 'Text + Bilingual audio (EN/HI)'}</option>
                  </select>
                </label>
                <div className="row" style={{ gap: '.4rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={Boolean(offlineProgress)}
                    onClick={async () => {
                      offlineCancelRef.current = false;
                      try {
                        await saveSingleCachedPack(activePack);
                        const langs: LanguageCode[] = offlineMode === 'text' ? [] : offlineMode === 'hi' ? ['hi'] : ['en', 'hi'];
                        let savedClips = 0;
                        let savedAudioBytes = 0;
                        let doneClips = 0;
                        let totalClips = 0;
                        if (langs.length > 0) {
                          try {
                            const jobs: Array<{ lang: LanguageCode; txt: string }> = [];
                            for (const langCode of langs) {
                              for (const el of activePack.elements) {
                                if (el.type === 'diagram_graph') {
                                  for (const n of el.nodes) {
                                    const xSide = n.x < 0.4 ? (langCode === 'hi' ? 'बाएँ' : 'left') : n.x > 0.6 ? (langCode === 'hi' ? 'दाएँ' : 'right') : langCode === 'hi' ? 'मध्य' : 'center';
                                    const ySide = n.y < 0.33 ? (langCode === 'hi' ? 'ऊपर' : 'top') : n.y > 0.66 ? (langCode === 'hi' ? 'नीचे' : 'bottom') : langCode === 'hi' ? 'बीच' : 'middle';
                                    const val = n.value ? `, ${n.value}` : '';
                                    const caution = n.needs_review && !(n.teacher_verified && n.verified_at) ? ` ${t(langCode, 'needsReview')}.` : '';
                                    jobs.push({ lang: langCode, txt: `${n.label[langCode]}${val}, ${ySide} ${xSide}.${caution}` });
                                  }
                                }
                              }
                            }
                            totalClips = jobs.length;
                            setOfflineProgress({ done: 0, total: totalClips, saved: 0 });
                            let cursor = 0;
                            const worker = async () => {
                              while (cursor < jobs.length && !offlineCancelRef.current) {
                                const job = jobs[cursor++];
                                try {
                                  const r = await fetch('/api/tts', {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ text: normalizeMathForSpeech(job.txt, job.lang).slice(0, 400), language: job.lang, rate: '+0%' }),
                                  });
                                  if (r.ok) {
                                    const d = await r.json();
                                    if (d?.audio_url) {
                                      const resClip = await cacheOfflineVoiceClipWithSize(job.txt, job.lang, d.audio_url, activePack.id);
                                      if (resClip.ok) {
                                        savedClips++;
                                        savedAudioBytes += resClip.bytes;
                                      }
                                    }
                                  }
                                } catch {
                                  // continue remaining clips
                                } finally {
                                  doneClips++;
                                  setOfflineProgress({ done: doneClips, total: totalClips, saved: savedClips });
                                }
                              }
                            };
                            await Promise.all([worker(), worker(), worker()]);
                          } catch {
                            // offline or TTS unavailable
                          }
                        }
                        setOfflineProgress(null);
                        const kb = Math.max(1, Math.round(new Blob([JSON.stringify(activePack)]).size / 1024));
                        const audioKb = Math.round(savedAudioBytes / 1024);
                        setSavedOfflineKb((prev) => ({ ...prev, [activePack.id]: kb }));
                        try {
                          localStorage.setItem(
                            `echostem.offlineReadiness.${activePack.id}`,
                            JSON.stringify({ savedAt: new Date().toISOString(), text: true, navigation: true, voiceSaved: savedClips, voiceTotal: totalClips, kb, audioBytes: savedAudioBytes, audioKb, mode: offlineMode })
                          );
                        } catch {
                          // ignore storage quota errors
                        }
                        const cancelledNote = offlineCancelRef.current
                          ? (language === 'hi' ? ' (डाउनलोड रोका गया — सहेजा गया पाठ सुरक्षित है)।' : ' (Download cancelled — saved text kept.)')
                          : '';
                        const voiceNote = offlineMode === 'text'
                          ? (language === 'hi' ? ' केवल पाठ सहेजा गया।' : ' Text only.')
                          : totalClips > 0
                          ? (language === 'hi' ? ` वॉइस: ${savedClips}/${totalClips} क्लिप (${audioKb} KB ऑडियो)।` : ` Voice: ${savedClips}/${totalClips} clips (${audioKb} KB audio).`)
                          : (language === 'hi' ? ' इस अध्याय में कोई आरेख वॉइस क्लिप नहीं है।' : ' No diagram stepping voice clips in this chapter.');
                        setCaption(
                          language === 'hi'
                            ? `अध्याय ऑफ़लाइन सहेजा गया (${kb} KB पाठ)।${voiceNote}${cancelledNote}`
                            : `Chapter saved offline (${kb} KB text).${voiceNote}${cancelledNote}`
                        );
                      } catch {
                        setOfflineProgress(null);
                        setCaption(
                          language === 'hi'
                            ? 'ऑफ़लाइन सहेजने में त्रुटि आई।'
                            : 'Could not save chapter offline in this browser.'
                        );
                      }
                    }}
                  >
                    {offlineProgress
                      ? (language === 'hi' ? `सहेजा जा रहा है (${offlineProgress.done}/${offlineProgress.total})…` : `Saving (${offlineProgress.done}/${offlineProgress.total})…`)
                      : savedOfflineKb[activePack.id]
                      ? (language === 'hi' ? `✓ ऑफ़लाइन सहेजा (${savedOfflineKb[activePack.id]} KB)` : `✓ Saved offline (${savedOfflineKb[activePack.id]} KB)`)
                      : (language === 'hi' ? 'अध्याय ऑफ़लाइन सहेजें' : 'Save chapter offline')}
                  </button>
                  {offlineProgress && (
                    <button
                      type="button"
                      className="btn btn-sm btn-quiet"
                      onClick={() => {
                        offlineCancelRef.current = true;
                        setCaption(language === 'hi' ? 'डाउनलोड रोका जा रहा है…' : 'Cancelling offline download…');
                      }}
                    >
                      {language === 'hi' ? 'रोकें' : 'Cancel'}
                    </button>
                  )}
                </div>
                {savedOfflineKb[activePack.id] && (
                  <button
                    type="button"
                    className="btn btn-sm btn-quiet"
                    style={{ marginTop: '.35rem' }}
                    onClick={async () => {
                      await deleteCachedPack(activePack.id).catch(() => {});
                      const removedClips = await deleteOfflineVoiceClipsForPack(activePack.id).catch(() => 0);
                      setSavedOfflineKb((prev) => {
                        const next = { ...prev };
                        delete next[activePack.id];
                        return next;
                      });
                      try {
                        localStorage.removeItem(`echostem.offlineReadiness.${activePack.id}`);
                      } catch {
                        // ignore
                      }
                      setCaption(
                        language === 'hi'
                          ? `ऑफ़लाइन कॉपी और ${removedClips} ऑडियो क्लिप हटाए गए।`
                          : `Removed offline lesson and ${removedClips} unshared voice clips.`
                      );
                    }}
                  >
                    {language === 'hi' ? 'ऑफ़लाइन कॉपी हटाएँ' : 'Remove offline copy'}
                  </button>
                )}
              </div>
            </aside>

            <div className="stack" style={{ minWidth: 0 }}>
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
                  onCreateEdge={!customElement ? async (payload) => {
                    try {
                      const updated = await createDiagramEdge(activePack.id, activeElement.id, payload, adminToken);
                      setPacks((prev) => {
                        const next = prev.map((p) => {
                          if (p.id !== activePack.id) return p;
                          const updatedPack = {
                            ...p,
                            elements: p.elements.map((el) => {
                              if (el.id !== updated.id) return el;
                              const curRev = 'revision' in el && typeof el.revision === 'number' ? el.revision : 0;
                              return (updated.revision ?? 0) >= curRev ? updated : el;
                            }),
                          };
                          saveSingleCachedPack(updatedPack).catch(() => {});
                          return updatedPack;
                        });
                        return next;
                      });
                      return updated;
                    } catch (err) {
                      setCaption(err instanceof Error ? err.message : 'Failed to add connection.');
                      throw err;
                    }
                  } : undefined}
                  onUpdateEdge={!customElement ? async (edgeIdx, payload) => {
                    try {
                      const updated = await updateDiagramEdge(activePack.id, activeElement.id, edgeIdx, payload, adminToken);
                      setPacks((prev) =>
                        prev.map((p) => {
                          if (p.id !== activePack.id) return p;
                          const updatedPack = {
                            ...p,
                            elements: p.elements.map((el) => {
                              if (el.id !== updated.id) return el;
                              const curRev = 'revision' in el && typeof el.revision === 'number' ? el.revision : 0;
                              return (updated.revision ?? 0) >= curRev ? updated : el;
                            }),
                          };
                          saveSingleCachedPack(updatedPack).catch(() => {});
                          return updatedPack;
                        })
                      );
                      return updated;
                    } catch (err) {
                      setCaption(err instanceof Error ? err.message : 'Failed to update edge.');
                      throw err;
                    }
                  } : undefined}
                  onReverseEdge={!customElement ? async (edgeId, expectedRevision) => {
                    try {
                      const updated = await reverseDiagramEdgeById(
                        activePack.id,
                        activeElement.id,
                        edgeId,
                        expectedRevision ?? activeElement.revision,
                        adminToken
                      );
                      setPacks((prev) =>
                        prev.map((p) => {
                          if (p.id !== activePack.id) return p;
                          const updatedPack = {
                            ...p,
                            elements: p.elements.map((el) => {
                              if (el.id !== updated.id) return el;
                              const curRev = 'revision' in el && typeof el.revision === 'number' ? el.revision : 0;
                              return (updated.revision ?? 0) >= curRev ? updated : el;
                            }),
                          };
                          saveSingleCachedPack(updatedPack).catch(() => {});
                          return updatedPack;
                        })
                      );
                      return updated;
                    } catch (err) {
                      setCaption(err instanceof Error ? err.message : 'Failed to reverse connection.');
                      throw err;
                    }
                  } : undefined}
                  onDeleteEdge={!customElement ? async (edgeId, expectedRevision) => {
                    try {
                      const updated = await deleteDiagramEdgeById(
                        activePack.id,
                        activeElement.id,
                        edgeId,
                        expectedRevision ?? activeElement.revision,
                        adminToken
                      );
                      setPacks((prev) =>
                        prev.map((p) => {
                          if (p.id !== activePack.id) return p;
                          const updatedPack = {
                            ...p,
                            elements: p.elements.map((el) => {
                              if (el.id !== updated.id) return el;
                              const curRev = 'revision' in el && typeof el.revision === 'number' ? el.revision : 0;
                              return (updated.revision ?? 0) >= curRev ? updated : el;
                            }),
                          };
                          saveSingleCachedPack(updatedPack).catch(() => {});
                          return updatedPack;
                        })
                      );
                      return updated;
                    } catch (err) {
                      setCaption(err instanceof Error ? err.message : 'Failed to delete connection.');
                      throw err;
                    }
                  } : undefined}
                  onReloadGraph={!customElement ? async () => {
                    try {
                      const data = await fetchChapterPacks();
                      setPacks(data.packs);
                      const freshPack = data.packs.find((p) => p.id === activePack.id);
                      const freshEl = freshPack?.elements.find((el) => el.id === activeElement.id);
                      if (freshPack) saveSingleCachedPack(freshPack).catch(() => {});
                      return freshEl && freshEl.type === 'diagram_graph' ? freshEl : null;
                    } catch {
                      return null;
                    }
                  } : undefined}
                  onCircuitStateChange={activeElement.id === 'elec-parallel-circuit' ? setCircuitState : undefined}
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
                  onVerifyElement={!customElement ? async (payload) => {
                    try {
                      const updated = await verifyStemElement(activePack.id, activeElement.id, payload, adminToken);
                      setPacks((prev) =>
                        prev.map((p) =>
                          p.id !== activePack.id ? p : { ...p, elements: p.elements.map((el) => (el.id === updated.id ? updated : el)) }
                        )
                      );
                    } catch (err) {
                      setCaption(err instanceof Error ? err.message : 'Failed to save verification.');
                      throw err;
                    }
                  } : undefined}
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
                  onVerifyElement={!customElement ? async (payload) => {
                    try {
                      const updated = await verifyStemElement(activePack.id, activeElement.id, payload, adminToken);
                      setPacks((prev) =>
                        prev.map((p) =>
                          p.id !== activePack.id ? p : { ...p, elements: p.elements.map((el) => (el.id === updated.id ? updated : el)) }
                        )
                      );
                    } catch (err) {
                      setCaption(err instanceof Error ? err.message : 'Failed to save verification.');
                      throw err;
                    }
                  } : undefined}
                />
              )}

              <KeyboardHelp language={language} />

              <div className="explore-lower">
                {activeElement && (
                  <SocraticTutorPanel
                    packId={customElement ? '__temp__' : activePack.id}
                    element={activeElement}
                    focusedNodeId={focusedNodeId}
                    focusedLabel={focusedLabel}
                    language={language}
                    circuitState={activeElement.id === 'elec-parallel-circuit' ? circuitState : undefined}
                    onAnnounce={setCaption}
                  />
                )}

                {activeElement && !customElement && (() => {
                  try {
                    const raw = window.sessionStorage.getItem('echostem_active_trial');
                    if (raw && JSON.parse(raw)?.active) return null;
                  } catch {
                    // ignore
                  }
                  return (
                    <PracticeQuizCard
                      questions={activePack.quiz_questions.filter((q) => q.element_id === activeElement.id)}
                      language={language}
                      onAnnounce={setCaption}
                    />
                  );
                })()}
              </div>
            </div>
          </div>
          </>
        )}

        {activeTab === 'compiler' && (
          <CompilerStudio
            language={language}
            adminToken={adminToken}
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
              setCaption(language === 'hi' ? `खोला गया: ${el.title.hi}` : `Opened ${el.title.en}`);
            }}
            onAnnounce={setCaption}
          />
        )}

        {activeTab === 'audit' && (
          <AuditBenchmarkLab
            packs={packs}
            language={language}
            adminToken={adminToken}
            onOpenExplorer={(pid) => {
              setSelectedPackId(pid);
              const p = packs.find((x) => x.id === pid);
              if (p?.elements[0]) setSelectedElementId(p.elements[0].id);
              setCustomElement(null);
              setActiveTab('explorer');
            }}
            onAnnounce={setCaption}
          />
        )}
      </main>

      {activeTab === 'explorer' && caption && (
        <div className="captions" aria-hidden="true">
          <span className="captions-dot" />
          <b>{t(language, 'captions')}</b>
          <span className="captions-text">{caption}</span>
        </div>
      )}
    </>
  );
}

export default App;
