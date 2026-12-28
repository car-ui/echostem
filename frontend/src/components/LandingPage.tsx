import React, { useState } from 'react';
import { Activity, ArrowRight, GitBranch, Headphones, ShieldCheck, SlidersHorizontal, Volume2 } from 'lucide-react';
import { spatialAudio } from '../audio/spatialAudioEngine';
import { speechEngine } from '../audio/speechEngine';
import type { ChapterPack, LanguageCode } from '../types/stem';
import { localizeCatalogue } from '../utils/format';

interface Props {
  language: LanguageCode;
  packs: ChapterPack[];
  onStartExploring: (packId?: string) => void;
  onGoCompile: () => void;
  onGoAudit: () => void;
}

const DEMO_NODES = [
  { id: 'bat', x: 0.14, y: 0.72, label: { en: '12V Battery', hi: '12V बैटरी' }, detail: { en: 'Left ear · supplies 12V (Example 11.8)', hi: 'बायाँ कान · 12V स्रोत (उदाहरण 11.8)' }, flagged: false },
  { id: 'jx', x: 0.36, y: 0.45, label: { en: 'Junction X', hi: 'संधि X' }, detail: { en: 'Current splits into 3 branches', hi: 'धारा 3 शाखाओं में बँटती है' }, flagged: false },
  { id: 'r1', x: 0.62, y: 0.18, label: { en: 'R1 · 5 Ω', hi: 'R1 · 5 Ω' }, detail: { en: 'Upper branch · 2.4 A (largest)', hi: 'ऊपरी शाखा · 2.4 A (सबसे अधिक धारा)' }, flagged: false },
  { id: 'r2', x: 0.62, y: 0.45, label: { en: 'R2 · 10 Ω', hi: 'R2 · 10 Ω' }, detail: { en: 'Middle branch · 1.2 A', hi: 'मध्य शाखा · 1.2 A' }, flagged: false },
  { id: 'r3', x: 0.62, y: 0.72, label: { en: 'R3 · 30 Ω', hi: 'R3 · 30 Ω' }, detail: { en: 'Lower branch · 0.4 A (review demo)', hi: 'निचली शाखा · 0.4 A (समीक्षा नमूना)' }, flagged: true },
  { id: 'jy', x: 0.86, y: 0.45, label: { en: 'Junction Y', hi: 'संधि Y' }, detail: { en: 'Right ear · recombines to 4.0 A', hi: 'दायाँ कान · कुल 4.0 A' }, flagged: false },
];

export const LandingPage: React.FC<Props> = ({
  language,
  packs,
  onStartExploring,
  onGoCompile,
  onGoAudit,
}) => {
  const hi = language === 'hi';
  const [activeId, setActiveId] = useState('jx');
  const active = DEMO_NODES.find((n) => n.id === activeId) || DEMO_NODES[1];

  const playDemoNode = (node: (typeof DEMO_NODES)[number]) => {
    setActiveId(node.id);
    spatialAudio.playNodeEarcon(node.x, node.y, node.flagged);
    speechEngine.speak(`${node.label[language]}. ${node.detail[language]}`, language, node.x);
  };

  return (
    <div>
      {/* Calm, Editorial Hero + Playable Stereo Artifact */}
      <section className="hero" aria-labelledby="hero-h">
        <div>
          <p className="hero-kicker">
            <span className="dot" aria-hidden="true" />
            {hi ? 'GHCI 27 · सुगम शिक्षण' : 'AnitaB.org India · GHCI 27 · Accessible Learning'}
          </p>
          <h1 id="hero-h">
            {hi ? (
              <>
                पाठ्यपुस्तक के चित्र, जिन्हें आप <em>कानों से</em> समझ सकें।
              </>
            ) : (
              <>
                STEM diagrams you can <em>hear</em> and walk through.
              </>
            )}
          </h1>
          <p className="hero-lead">
            {hi
              ? 'EchoSTEM भारतीय डिजिटल पाठ्यपुस्तकों के चयनित आरेखों, ग्राफ और समीकरणों को संरचित, सुनने योग्य ऑडियो अनुभवों में बदलता है—और अनिश्चित लेबल को शिक्षक की समीक्षा के लिए स्पष्ट दिखाता है।'
              : 'EchoSTEM turns selected STEM diagrams, graphs and equations from Indian digital textbooks into structured, navigable audio experiences—with uncertainty surfaced for educator review.'}
          </p>
          <div className="hero-actions">
            <button type="button" className="btn btn-primary btn-lg" onClick={() => onStartExploring()}>
              {hi ? 'अन्वेषण खोलें' : 'Open Explorer'}
              <ArrowRight size={17} aria-hidden="true" />
            </button>
            <button type="button" className="btn btn-lg" onClick={onGoCompile}>
              {hi ? 'पृष्ठ संकलित करें' : 'Compile a page'}
            </button>
          </div>
          <div className="hero-proof" aria-label={hi ? 'मुख्य तकनीकी आँकड़े' : 'Key engineering facts'}>
            <div className="hero-proof-item">
              <strong>56 + 6</strong>
              <span>{hi ? 'स्वचालित परीक्षण पास' : 'Automated tests passing'}</span>
            </div>
            <div className="hero-proof-item">
              <strong>~183 kB</strong>
              <span>{hi ? 'कुल प्रारंभिक डाउनलोड (gz)' : 'Total initial load (gz)'}</span>
            </div>
            <div className="hero-proof-item">
              <strong>EN · हिं</strong>
              <span>{hi ? 'MathML + नेमेथ ब्रेल' : 'MathML + Nemeth Braille'}</span>
            </div>
          </div>
        </div>

        {/* Interactive Stereo Sound Sample */}
        <aside className="demo-stage" aria-label={hi ? 'इंटरैक्टिव स्टीरियो नमूना' : 'Interactive stereo audio preview'}>
          <div className="demo-stage-top">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '.4rem', fontWeight: 500, color: 'var(--ink)' }}>
              <Headphones size={14} aria-hidden="true" />
              {hi ? 'क्लिक करके सुनें · NCERT चित्र 11.7' : 'Select a node to hear · NCERT Fig 11.7'}
            </span>
            <span style={{ fontFamily: 'var(--mono)', fontSize: '.72rem' }}>
              {hi ? 'ईयरफ़ोन बेहतर · L ← → R' : 'Best with headphones · L ← → R'}
            </span>
          </div>

          <div className="demo-stage-body">
            <svg viewBox="0 0 100 84" style={{ width: '100%', height: 'auto', display: 'block' }} role="group" aria-label="Interactive parallel circuit preview">
              <line x1="14" y1="60.5" x2="36" y2="37.8" stroke="var(--line-strong)" strokeWidth="0.7" />
              <line x1="36" y1="37.8" x2="62" y2="15.1" stroke="var(--line-strong)" strokeWidth="0.7" />
              <line x1="36" y1="37.8" x2="62" y2="37.8" stroke="var(--line-strong)" strokeWidth="0.7" />
              <line x1="36" y1="37.8" x2="62" y2="60.5" stroke="var(--line-strong)" strokeWidth="0.7" />
              <line x1="62" y1="15.1" x2="86" y2="37.8" stroke="var(--line-strong)" strokeWidth="0.7" />
              <line x1="62" y1="37.8" x2="86" y2="37.8" stroke="var(--line-strong)" strokeWidth="0.7" />
              <line x1="62" y1="60.5" x2="86" y2="37.8" stroke="var(--line-strong)" strokeWidth="0.7" />
              <line x1="86" y1="37.8" x2="14" y2="60.5" stroke="var(--line)" strokeWidth="0.55" strokeDasharray="1.8 1.5" />

              {DEMO_NODES.map((n) => {
                const isOn = n.id === active.id;
                const cy = n.y * 84;
                return (
                  <g
                    key={n.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`${n.label[language]}: ${n.detail[language]}`}
                    aria-pressed={isOn}
                    onClick={() => playDemoNode(n)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        playDemoNode(n);
                      }
                    }}
                    style={{ cursor: 'pointer', outline: 'none' }}
                  >
                    {isOn && <circle className="pulse-ring" cx={n.x * 100} cy={cy} r="7.8" fill="none" stroke="var(--accent)" strokeWidth="0.65" opacity="0.55" />}
                    <circle
                      cx={n.x * 100}
                      cy={cy}
                      r={isOn ? 4.4 : 3.4}
                      fill={n.flagged ? 'var(--warn-soft)' : isOn ? 'var(--accent)' : 'var(--surface)'}
                      stroke={n.flagged ? 'var(--warn)' : isOn ? 'var(--accent)' : 'var(--ink)'}
                      strokeWidth="0.85"
                    />
                    <text
                      x={n.x * 100}
                      y={cy - 6.8}
                      textAnchor="middle"
                      fontSize="3.3"
                      fontWeight={isOn ? 600 : 500}
                      fill={isOn ? 'var(--ink)' : 'var(--muted)'}
                      style={{ fontFamily: 'var(--sans)' }}
                    >
                      {n.label[language]}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="demo-stage-foot">
            <div>
              <strong style={{ color: 'var(--ink)' }}>{active.label[language]}</strong>
              <span className="meta" style={{ marginLeft: '.5rem' }}>{active.detail[language]}</span>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => playDemoNode(active)}
              aria-label={hi ? 'चयनित नोड की ध्वनि सुनें' : 'Play sound for active node'}
            >
              <Volume2 size={14} aria-hidden="true" />
              {hi ? 'सुनें' : 'Hear'}
            </button>
          </div>
        </aside>
      </section>

      {/* Three Modalities — Open Editorial Columns */}
      <section className="landing-band" aria-labelledby="mod-h">
        <h2 id="mod-h">{hi ? 'फ्लैट ऑल्ट-टेक्स्ट से आगे' : 'Structure you can navigate, not just longer alt text'}</h2>
        <div className="modality-grid">
          <div className="modality-item">
            <div className="modality-top">
              <div className="modality-icon"><GitBranch size={18} aria-hidden="true" /></div>
              <span className="modality-num">01</span>
            </div>
            <h3>{hi ? 'आरेख सीन ग्राफ' : 'Diagram scene graphs'}</h3>
            <p className="meta">
              {hi
                ? 'विद्युत परिपथ, हृदय कक्ष और नेफ्रॉन अवलोकन बाएँ-से-दाएँ स्टीरियो या मोनो मौखिक दिशा के साथ खुलते हैं।'
                : 'Step node by node through circuits and biology pathways with stereo panning, live what-if circuit lab, and typed relations.'}
            </p>
          </div>
          <div className="modality-item">
            <div className="modality-top">
              <div className="modality-icon"><Activity size={18} aria-hidden="true" /></div>
              <span className="modality-num">02</span>
            </div>
            <h3>{hi ? 'पिच-ध्वनि वाले ग्राफ' : 'Pitch-sonified plots'}</h3>
            <p className="meta">
              {hi
                ? '220 Hz से 880 Hz तक बदलते स्वर से वक्र का आकार सुनें। शून्यक और शीर्ष अलग ध्वनि चिह्न देते हैं।'
                : 'Hear 2D curves across two octaves (220–880 Hz), with negative-y hush noise, [ / ] min-max jumps, and Unicode Braille.'}
            </p>
          </div>
          <div className="modality-item">
            <div className="modality-top">
              <div className="modality-icon"><SlidersHorizontal size={18} aria-hidden="true" /></div>
              <span className="modality-num">03</span>
            </div>
            <h3>{hi ? 'समीकरण ट्री और ट्यूटर' : 'Equation trees & bilingual tutor'}</h3>
            <p className="meta">
              {hi
                ? 'अंश, हर और विविक्तकर के भीतर जाएँ। Space दबाकर चुने हुए पद पर हिंदी या अंग्रेज़ी में प्रश्न पूछें।'
                : 'Native MathML, auto-generated Nemeth Braille & ClearSpeak, drillable AST trees, and a focused Hindi / English tutor.'}
            </p>
          </div>
        </div>
      </section>

      {/* Bundled NCERT Chapters — Clean Textbook Index Rows */}
      <section className="landing-band" aria-labelledby="chap-h">
        <div className="row-between" style={{ alignItems: 'baseline' }}>
          <h2 id="chap-h">{hi ? 'तैयार NCERT कक्षा 10 अध्याय' : 'Ready-to-explore chapters'}</h2>
          <button type="button" className="btn btn-quiet" onClick={() => onStartExploring()}>
            {hi ? 'सभी खोलें' : 'View all'} <ArrowRight size={15} aria-hidden="true" />
          </button>
        </div>
        <div className="chapter-list">
          {packs.map((pack) => (
            <div key={pack.id} className="chapter-row">
              <div className="chapter-meta">
                {localizeCatalogue(pack.chapter_number, language)}
                <div>{pack.subject}</div>
              </div>
              <div>
                <h3>{pack.title[language].split(' — ')[0]}</h3>
                <p className="meta">{pack.description[language]}</p>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => onStartExploring(pack.id)}>
                {hi ? 'खोलें' : 'Open'} <ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Trust & Limitations Band */}
      <section className="landing-band">
        <div className="trust-card trust-split">
          <div>
            <p className="eyebrow" style={{ display: 'inline-flex', alignItems: 'center', gap: '.4rem', marginBottom: '.6rem' }}>
              <ShieldCheck size={14} aria-hidden="true" />
              {hi ? 'ज़िम्मेदार डिज़ाइन' : 'Uncertainty first, not hype'}
            </p>
            <h2>{hi ? 'अनिश्चित लेबल कभी चुपचाप नहीं दिखाए जाते' : 'Uncertain labels are flagged for educator review'}</h2>
            <p className="meta" style={{ marginTop: '.65rem', maxWidth: '38rem' }}>
              {hi
                ? 'संरचनात्मक जाँच (Pydantic, NetworkX, SymPy पार्सिंग) आकार और वाक्य-विन्यास की पुष्टि करती है—दृश्य सटीकता की नहीं। इसलिए कम विश्वास वाले नोड पर चेतावनी आती है और शिक्षक उन्हें सीधे संपादित कर सकते हैं।'
                : 'Structural checks (Pydantic, NetworkX, SymPy parsing) catch broken shapes and syntax, not visual misreads. Low-confidence labels trigger an audible caution and inline educator editing.'}
            </p>
          </div>
          <div className="row trust-actions">
            <button type="button" className="btn" onClick={onGoAudit}>
              {hi ? 'प्रमाण व ट्राइएज देखें' : 'PDF triage & evaluation'}
            </button>
            <button type="button" className="btn btn-primary" onClick={onGoCompile}>
              {hi ? 'नया पृष्ठ संकलित करें' : 'Try live compiler'}
            </button>
          </div>
        </div>
      </section>

      <footer className="site-footer">
        <span>EchoSTEM · AnitaB.org India GHCI 27 · Problem Statement 2</span>
        <span>
          <a href="https://github.com/car-ui/echostem" target="_blank" rel="noreferrer">GitHub Repository</a>
          {' · '}
          {hi ? 'ऑफ़लाइन सहेजे गए अध्याय + ऑनलाइन AI संकलन' : 'Offline saved-pack navigation · Online AI compilation'}
        </span>
      </footer>
    </div>
  );
};
