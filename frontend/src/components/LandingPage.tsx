import React from 'react';
import type { ChapterPack, LanguageCode } from '../types/stem';
import { localizeCatalogue } from '../utils/format';

interface Props {
  language: LanguageCode;
  packs: ChapterPack[];
  onStartExploring: (packId?: string) => void;
  onGoCompile: () => void;
  onGoAudit: () => void;
}

export const LandingPage: React.FC<Props> = ({
  language,
  packs,
  onStartExploring,
  onGoCompile,
  onGoAudit,
}) => {
  const hi = language === 'hi';

  return (
    <div>
      {/* Hero */}
      <section className="hero" aria-labelledby="hero-h">
        <div className="hero-grid">
          <div>
            <p className="eyebrow">
              {hi
                ? 'अनीताबी.ऑर्ग इंडिया · GHCI 27 · सुगम शिक्षण'
                : 'AnitaB.org India · GHCI 27 · Accessible Learning'}
            </p>
            <h1 id="hero-h" style={{ marginTop: '.6rem' }}>
              {hi
                ? 'विज्ञान और गणित के चित्र, जिन्हें आप कानों से समझ सकते हैं।'
                : 'Science and maths diagrams you can walk through by ear.'}
            </h1>
            <p className="hero-lead">
              {hi
                ? 'जब स्क्रीन रीडर किसी परिपथ, ग्राफ या समीकरण पर रुककर केवल “इमेज” बोलता है, तो दृष्टिबाधित छात्र STEM से बाहर हो जाते हैं। EchoSTEM NCERT पाठ्यपुस्तक के हर चित्र को स्टीरियो ऑडियो, पिच सोनिफिकेशन और द्विभाषी ट्यूटर में बदलता है—बिना किसी महंगे हार्डवेयर के।'
                : 'When a screen reader hits a circuit, graph, or equation in an NCERT PDF, it says “Image.” EchoSTEM compiles textbook visuals into verified spatial-audio graphs, pitch-sonified curves, and navigable equation trees—on any browser with standard earphones.'}
            </p>
            <div className="hero-actions">
              <button
                type="button"
                className="btn btn-primary btn-lg"
                onClick={() => onStartExploring()}
              >
                {hi ? 'अन्वेषण शुरू करें →' : 'Open Spatial-Audio Explorer →'}
              </button>
              <button
                type="button"
                className="btn btn-lg"
                onClick={onGoCompile}
              >
                {hi ? 'अपना पृष्ठ संकलित करें' : 'Compile a Textbook Page'}
              </button>
              <button
                type="button"
                className="btn btn-quiet"
                onClick={onGoAudit}
              >
                {hi ? 'प्रमाण देखें' : 'View Before/After Evidence'}
              </button>
            </div>
          </div>

          {/* Crisp Before / After Contrast Card */}
          <aside className="card stack" aria-label={hi ? 'पहले और बाद की तुलना' : 'Before and after comparison'}>
            <div>
              <p className="eyebrow" style={{ color: 'var(--danger)' }}>
                {hi ? 'पहले · मानक स्क्रीन रीडर' : 'Before · Standard Screen Reader'}
              </p>
              <pre className="code" style={{ marginTop: '.4rem', maxHeight: '5.5rem' }}>
                {hi
                  ? 'चित्र 11.6 समांतर क्रम में प्रतिरोधक। [इमेज]\n1 R p = 1 R 1 + 1 R 2 + 1 R 3 [अस्पष्ट पाठ]'
                  : 'Figure 11.6 Resistors in parallel. [Image]\n1 R p = 1 R 1 + 1 R 2 + 1 R 3 [flat garbled math]'}
              </pre>
            </div>

            <div style={{ borderTop: '1px solid var(--line)', paddingTop: '.9rem' }}>
              <p className="eyebrow" style={{ color: 'var(--ok)' }}>
                {hi ? 'बाद में · EchoSTEM' : 'After · EchoSTEM Spatial Navigator'}
              </p>
              <p style={{ marginTop: '.4rem', fontSize: '.95rem' }}>
                <strong>{hi ? 'बायाँ कान:' : 'Left ear:'}</strong>{' '}
                {hi
                  ? '6V बैटरी → ऐमीटर (2.0 A) → संधि X → शीर्ष शाखा R1 (5 Ω, 1.2 A) · NetworkX व SymPy द्वारा सत्यापित'
                  : '6V Battery → Ammeter (2.0 A) → Junction X → Top Branch R1 (5 Ω, 1.2 A) · Verified via NetworkX & SymPy'}
              </p>
              <div className="panbar" aria-hidden="true" style={{ marginTop: '.7rem' }}>
                <i style={{ left: '55%' }} />
              </div>
              <p className="meta" style={{ fontSize: '.8rem' }}>
                {hi
                  ? 'तीर कुंजियों से चलें · Space दबाकर हिंदी/अंग्रेज़ी में पूछें · Ctrl+B से पर्दा मोड'
                  : 'Walk with Arrow keys · Press Space to ask in Hindi/English · Ctrl+B for Blindfold Curtain'}
              </p>
            </div>
          </aside>
        </div>
      </section>

      {/* Three Modalities */}
      <section className="landing-section" aria-labelledby="pillars-h">
        <p className="eyebrow">{hi ? 'यह कैसे काम करता है' : 'Three core modalities'}</p>
        <h2 id="pillars-h" style={{ marginTop: '.3rem' }}>
          {hi
            ? 'रटे हुए ऑल्ट-टेक्स्ट से आगे, सक्रिय स्थानिक अन्वेषण'
            : 'Beyond flat alt-text: active spatial exploration'}
        </h2>
        <div className="grid-3" style={{ marginTop: '1.25rem' }}>
          <article className="pillar-card">
            <span className="pillar-num">01 · DIAGRAM GRAPH</span>
            <h3>{hi ? 'स्टीरियो-पैन्ड आरेख' : 'Stereo-Panned Scene Graphs'}</h3>
            <p className="meta">
              {hi
                ? 'विद्युत परिपथ, मानव हृदय और नेफ्रॉन जैसे आरेख बाएँ-से-दाएँ स्टीरियो ध्वनि में खुलते हैं। NetworkX हर जुड़ाव की जाँच करता है।'
                : 'Circuits, heart chambers, and biology pathways map left-to-right across stereo earphones. NetworkX verifies every edge.'}
            </p>
          </article>

          <article className="pillar-card">
            <span className="pillar-num">02 · PITCH SONIFICATION</span>
            <h3>{hi ? 'पिच-ध्वनि वाले 2D ग्राफ' : 'Pitch-Sonified 2D Plots'}</h3>
            <p className="meta">
              {hi
                ? '220 Hz से 880 Hz तक बदलते स्वर से छात्र परवलय और V-I ग्राफ का उठना-गिरना सुनते हैं। शून्यक और शीर्ष पर विशेष घंटी बजती है।'
                : 'Hear curves rise and fall from 220 Hz to 880 Hz. Double chimes mark zero-crossings (roots); harmonic bells mark vertices.'}
            </p>
          </article>

          <article className="pillar-card">
            <span className="pillar-num">03 · EQUATION AST + TUTOR</span>
            <h3>{hi ? 'चरणबद्ध समीकरण व हिंदी ट्यूटर' : 'Equation Trees & Bilingual Tutor'}</h3>
            <p className="meta">
              {hi
                ? 'अंश, हर और विविक्तकर के भीतर जाएँ। SymPy बीजगणित जाँचता है, और Space दबाने पर हिंदी/अंग्रेज़ी ट्यूटर केवल सत्यापित तथ्यों से उत्तर देता है।'
                : 'Drill cleanly into numerators, denominators, and discriminants verified by SymPy. Press Space for a grounded Hindi/English Socratic tutor.'}
            </p>
          </article>
        </div>
      </section>

      {/* Bundled NCERT Chapters */}
      <section className="landing-section" aria-labelledby="chapters-h">
        <div className="row-between">
          <div>
            <p className="eyebrow">{hi ? 'वास्तविक भारतीय पाठ्यक्रम' : 'Ready-to-explore NCERT Class 10'}</p>
            <h2 id="chapters-h" style={{ marginTop: '.3rem' }}>
              {hi ? 'किसी भी अध्याय से शुरुआत करें' : 'Jump straight into a chapter'}
            </h2>
          </div>
          <button type="button" className="btn" onClick={() => onStartExploring()}>
            {hi ? 'सभी अध्याय खोलें' : 'Explore all chapters'}
          </button>
        </div>

        <div className="grid-3" style={{ marginTop: '1.25rem' }}>
          {packs.map((pack) => (
            <div key={pack.id} className="card stack" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div>
                <p className="eyebrow">
                  {pack.subject} · {localizeCatalogue(pack.chapter_number, language)}
                </p>
                <h3 style={{ marginTop: '.35rem', fontSize: '1.15rem' }}>
                  {pack.title[language].split(' — ')[0]}
                </h3>
                <p className="meta" style={{ marginTop: '.45rem' }}>
                  {pack.description[language]}
                </p>
              </div>
              <div style={{ marginTop: '1rem' }}>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => onStartExploring(pack.id)}
                >
                  {hi ? 'इस अध्याय को सुनें →' : 'Explore chapter →'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Responsible AI & Offline Scale */}
      <section className="landing-section">
        <div className="quote-band">
          <div>
            <p className="eyebrow">{hi ? 'ज़िम्मेदार AI और ऑफ़लाइन पहुँच' : 'Responsible AI & Zero-Bandwidth Scale'}</p>
            <h2 style={{ marginTop: '.3rem', fontSize: '1.45rem' }}>
              {hi
                ? 'अनिश्चित लेबल कभी चुपचाप छात्र तक नहीं पहुँचते'
                : 'Uncertain AI labels never reach a learner silently'}
            </h2>
            <p className="meta" style={{ marginTop: '.5rem' }}>
              {hi
                ? '80% से कम विश्वास वाले नोड स्वतः शिक्षक-सत्यापन के लिए चिह्नित होते हैं और सुनने वाले को चेतावनी मिलती है। संकलित अध्याय ऑफ़लाइन PWA के रूप में सस्ते Android फ़ोन पर भी चलते हैं।'
                : 'Nodes below 80% extraction confidence trigger an audible caution and 1-click educator verification. Compiled chapter packs are tiny JSON files cached in IndexedDB for zero-bandwidth revision.'}
            </p>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-primary" onClick={onGoCompile}>
              {hi ? 'नया PDF अपलोड करें' : 'Try Live PDF Compiler'}
            </button>
            <button type="button" className="btn" onClick={onGoAudit}>
              {hi ? 'PDF एक्सेस ऑडिट चलाएँ' : 'Run PDF Access Audit'}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
